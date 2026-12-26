// Tries to make the sponsor pay for things it shouldn't, against a running app on localnet.
// Usage: yarn local-setup, `npm run dev`, then: npm run attack
import {
  type Address, type Instruction, type KeyPairSigner, type TransactionSigner, AccountRole, address, appendTransactionMessageInstructions,
  createNoopSigner, createTransactionMessage, generateKeyPairSigner, getBase64EncodedWireTransaction,
  partiallySignTransactionMessageWithSigners, pipe, setTransactionMessageFeePayerSigner, setTransactionMessageLifetimeUsingBlockhash, signature,
} from "@solana/kit";
import { getSetComputeUnitLimitInstruction, getSetComputeUnitPriceInstruction } from "@solana-program/compute-budget";
import { getTransferSolInstruction } from "@solana-program/system";
import { loadActivity, loadBalances, loadShop, makeRpc, spendInstruction, topUpInstruction, waitForConfirmation } from "../src/lib/chain";
import { splitFingerprint } from "../src/lib/split";

const APP = process.env.APP_URL ?? "http://localhost:3000";
const rpc = makeRpc("http://127.0.0.1:8899");
let bad = 0;
const check = (name: string, ok: boolean, detail: unknown = "") => { if (!ok) bad++; console.log(ok ? "  ok  " : " FAIL ", name, ok ? "" : detail); };
const post = async (path: string, body: unknown) => {
  const r = await fetch(APP + path, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
  return { status: r.status, body: await r.json().catch(() => null) };
};
async function wire(feePayer: TransactionSigner, ixs: Instruction[]) {
  const { value } = await rpc.getLatestBlockhash({ commitment: "confirmed" }).send();
  return getBase64EncodedWireTransaction(await partiallySignTransactionMessageWithSigners(pipe(
    createTransactionMessage({ version: 0 }),
    (m) => setTransactionMessageFeePayerSigner(feePayer, m),
    (m) => setTransactionMessageLifetimeUsingBlockhash(value, m),
    (m) => appendTransactionMessageInstructions(ixs, m),
  )));
}
const sponsorIt = async (payer: TransactionSigner, ixs: Instruction[]) => post("/api/sponsor", { transaction: await wire(payer, ixs) });

(async () => {
  const shop = (await loadShop(rpc))!;
  const cfg = await (await fetch(APP + "/api/config")).json();
  const sponsorAddress: Address = address(cfg.sponsor);
  const sponsor = createNoopSigner(sponsorAddress);
  const sol = async (a: Address) => (await rpc.getBalance(a, { commitment: "confirmed" }).send()).value;
  const user: KeyPairSigner = await generateKeyPairSigner();
  const thief: KeyPairSigner = await generateKeyPairSigner();
  check("config leaks no secrets", !JSON.stringify(cfg).includes("[") && Object.keys(cfg).length === 4, cfg);

  console.log("A newcomer with nothing at all");
  const gift = await post("/api/test-money", { address: user.address });
  check("gets test money", gift.status === 200, gift);
  await waitForConfirmation(rpc, signature(gift.body.signature));
  check("but only once", (await post("/api/test-money", { address: user.address })).status === 409);

  const buy = (n: bigint, min = 1n) => topUpInstruction(shop, sponsor, user, n, min);
  const memo = await splitFingerprint({ totalCents: 1000, tipPercent: 0, people: ["A", "B", "C"] });
  const spend = (n = 1n, m = memo) => spendInstruction(shop, user, n, m);
  const drain = getTransferSolInstruction({ source: sponsor, destination: thief.address, amount: 1_000_000n });

  console.log("Attacks on the sponsor");
  const before = await sol(sponsorAddress);
  const refused = async (name: string, payer: TransactionSigner, ixs: Instruction[]) => {
    const r = await sponsorIt(payer, ixs);
    check(name, r.status === 403, r);
  };
  await refused("plain SOL transfer out of the sponsor", sponsor, [drain]);
  await refused("SOL transfer hidden behind a real top-up", sponsor, [await buy(1_000_000n), drain]);
  await refused("someone else's program", sponsor, [{ programAddress: address("MemoSq4gqABAXKb96qnH8TysNcWxMyWCqXgDLGmfcHr"), accounts: [{ address: user.address, role: AccountRole.READONLY_SIGNER, signer: user } as any], data: new Uint8Array([1]) }]);
  await refused("huge priority fee", sponsor, [getSetComputeUnitPriceInstruction({ microLamports: 10_000_000n }), await buy(1_000_000n)]);
  await refused("huge compute limit", sponsor, [getSetComputeUnitLimitInstruction({ units: 1_400_000 }), await buy(1_000_000n)]);
  await refused("two actions in one", sponsor, [await buy(1_000_000n), await buy(1_000_000n)]);
  await refused("tiny top-up to farm the account deposit", sponsor, [await buy(10_000n)]);
  await refused("sponsor as the spender of credits", sponsor, [await spendInstruction(shop, sponsor, 1n, memo)]);
  await refused("sponsor as the buyer", sponsor, [await topUpInstruction(shop, sponsor, sponsor, 1_000_000n, 1n)]);
  await refused("missing user signature", sponsor, [await topUpInstruction(shop, sponsor, createNoopSigner(user.address), 1_000_000n, 1n)]);
  await refused("someone else as fee payer", user, [await topUpInstruction(shop, user, user, 1_000_000n, 1n)]);
  const tampered = Buffer.from(await wire(sponsor, [await buy(1_000_000n)]), "base64");
  tampered[tampered.length - 9] ^= 1; // flip a bit in the instruction data after signing
  check("changed after signing", (await post("/api/sponsor", { transaction: tampered.toString("base64") })).status === 403);
  check("garbage", (await post("/api/sponsor", { transaction: "AAAA" })).status === 403);
  const poor = await sponsorIt(sponsor, [await buy(500_000_000n)]);
  check("more money than the user has: plain words, top-up action", poor.status === 400 && poor.body.problem.action === "top-up", poor);
  const slip = await sponsorIt(sponsor, [await buy(1_000_000n, 101n)]);
  check("price moved: plain words", /price/.test(slip.body.problem?.message), slip);
  check("sponsor lost nothing", (await sol(sponsorAddress)) === before);

  console.log("The real thing");
  const top = await sponsorIt(sponsor, [getSetComputeUnitLimitInstruction({ units: 300_000 }), await buy(1_000_000n, 100n)]);
  check("top-up accepted (with a wallet-added compute limit)", top.status === 200, top);
  await waitForConfirmation(rpc, signature(top.body.signature));
  const b = await loadBalances(rpc, shop, user.address);
  check("100 credits, $1 left", b.credits === 100n && b.usdc === 1_000_000n, b);
  const use = await sponsorIt(sponsor, [await spend()]);
  check("use accepted", use.status === 200, use);
  await waitForConfirmation(rpc, signature(use.body.signature));
  check("user never held any SOL", (await sol(user.address)) === 0n);

  console.log("Attacks on the paid feature");
  const request = { totalCents: 1000, tipPercent: 0, people: ["A", "B", "C"] };
  const good = await post("/api/use", { signature: use.body.signature, request });
  check("paid request answered, cents add up", good.status === 200 && good.body.result.shares.map((s: any) => s.cents).join() === "334,333,333", good);
  check("same payment, different bill", (await post("/api/use", { signature: use.body.signature, request: { ...request, totalCents: 2000 } })).status === 402);
  check("a top-up is not a payment for a split", (await post("/api/use", { signature: top.body.signature, request })).status === 402);
  check("made-up signature", (await post("/api/use", { signature: "x".repeat(88), request })).status === 400);
  const act = await loadActivity(rpc, shop, user.address);
  check("history shows both", act.map((a) => a.credits).join() === "-1,100" && act[1].usdc === -1_000_000n, act);

  console.log("RPC proxy");
  check("blocks methods the page doesn't need", (await post("/api/rpc", { id: 1, method: "getProgramAccounts", params: [] })).status === 403);
  console.log(bad ? `\n${bad} FAILED` : "\nAll good");
  process.exit(bad ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
