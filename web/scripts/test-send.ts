// Sends to phones, and tries to cheat it, against a running app on localnet. Runs its own stand-in for MTN.
// Usage: yarn local-setup, `npm run dev`, then: npm run test:send
import {
  type Address, type Instruction, type KeyPairSigner, AccountRole, address, appendTransactionMessageInstructions, createAddressWithSeed,
  createTransactionMessage, generateKeyPairSigner, getBase64EncodedWireTransaction, getTransactionDecoder, lamports, partiallySignTransaction,
  pipe, setTransactionMessageFeePayerSigner, setTransactionMessageLifetimeUsingBlockhash, signTransactionMessageWithSigners, signature,
} from "@solana/kit";
import { SYSTEM_PROGRAM_ADDRESS, getTransferSolInstruction } from "@solana-program/system";
import { loadShop, loadTokenAmount, makeRpc, usdcAccount, waitForConfirmation } from "../src/lib/chain";
import { payments, startMtn } from "./fake-mtn";

const APP = process.env.APP_URL ?? "http://localhost:3000";
const rpc = makeRpc("http://127.0.0.1:8899");
let bad = 0;
const check = (name: string, ok: boolean, detail: unknown = "") => { if (!ok) bad++; console.log(ok ? "  ok  " : " FAIL ", name, ok ? "" : detail); };
const post = async (path: string, body: unknown) => {
  const r = await fetch(APP + path, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
  return { status: r.status, body: await r.json().catch(() => null) };
};
const refOf = (order: string) => JSON.parse(Buffer.from(order.split(".")[0], "base64url").toString()).ref as string;
const landed = (sig: string) => waitForConfirmation(rpc, signature(sig));

(async () => {
  await startMtn();
  const shop = (await loadShop(rpc))!;
  const cfg = await (await fetch(APP + "/api/config")).json();
  const sponsor = address(cfg.sponsor);
  const usdc = async (a: Address) => loadTokenAmount(rpc, await usdcAccount(a, shop.usdcMint));
  const newcomer = async () => {
    const user = await generateKeyPairSigner();
    await landed((await post("/api/test-money", { address: user.address })).body.signature); // $2
    return user;
  };
  const start = (user: Address, phone = "0788 123 456", dollars: unknown = 1, country = "RW") => post("/api/send", { address: user, phone, dollars, country });
  const signAs = async (user: KeyPairSigner, transaction: string) =>
    getBase64EncodedWireTransaction(await partiallySignTransaction([user.keyPair], getTransactionDecoder().decode(Buffer.from(transaction, "base64"))));
  const pay = async (user: KeyPairSigner, s: { transaction: string; order: string }) => post("/api/send/pay", { order: s.order, transaction: await signAs(user, s.transaction) });
  const status = (order: unknown) => post("/api/send/status", { order });
  const settled = async (order: string) => {
    for (let i = 0; i < 10; i++) {
      const r = await status(order);
      if (r.body.status !== "pending" && r.body.status !== "unpaid") return r;
      await new Promise((ok) => setTimeout(ok, 400));
    }
    return status(order);
  };
  check("switched on", cfg.sendToPhone === true, cfg);

  console.log("Sending $1 to Rwanda");
  const user = await newcomer();
  const pot = await usdc(sponsor);
  const one = (await start(user.address)).body;
  check("MTN is not asked before the dollars arrive", (await status(one.order)).body.status === "unpaid" && !payments.has(refOf(one.order)));
  const paid = await pay(user, one);
  check("payment accepted", paid.status === 200, paid);
  await landed(paid.body.signature);
  const done = await settled(one.order);
  const sent = payments.get(refOf(one.order));
  check("delivered: 1479 to 250788123456", done.body.status === "delivered" && sent?.amount === "1479" && sent.phone === "250788123456" && sent.product === "disbursement", { done, sent });
  check("the user paid exactly $1 and we got exactly $1", (await usdc(user.address)) === 1_000_000n && (await usdc(sponsor)) - pot === 1_000_000n);
  check("user never held any SOL", (await rpc.getBalance(user.address).send()).value === 0n);

  console.log("When MTN can't deliver");
  const unlucky = await newcomer();
  const failing = (await start(unlucky.address, "46733123450")).body;
  await landed((await pay(unlucky, failing)).body.signature);
  check("the dollars left", (await usdc(unlucky.address)) === 1_000_000n);
  const back = await settled(failing.order);
  check("refunded", back.body.status === "refunded", back);
  await landed(back.body.signature);
  const more = await Promise.all(Array.from({ length: 5 }, () => status(failing.order)));
  check("asking five more times gives the same refund", more.every((r) => r.body.signature === back.body.signature), more);
  check("refunded exactly once", (await usdc(unlucky.address)) === 2_000_000n, await usdc(unlucky.address));
  const slow = (await start(unlucky.address, "46733123454")).body;
  await landed((await pay(unlucky, slow)).body.signature);
  await status(slow.order);
  check("a waiting payout is neither delivered nor refunded", (await status(slow.order)).body.status === "pending" && (await usdc(unlucky.address)) === 1_000_000n);

  console.log("Cheating");
  const before = payments.size;
  const again = await status(one.order);
  await pay(user, one).then((r) => r.body.signature && landed(r.body.signature).catch(() => {}));
  check("asking or paying again sends nothing more", again.body.status === "delivered" && payments.size === before && (await usdc(user.address)) === 1_000_000n);

  const thief = await newcomer();
  await landed(await rpc.requestAirdrop(thief.address, lamports(1_000_000_000n)).send());
  const free = (await start(thief.address, "46733123450")).body; // would be "refunded" if it counted as paid
  const marker = await createAddressWithSeed({ baseAddress: sponsor, programAddress: SYSTEM_PROGRAM_ADDRESS, seed: refOf(free.order).replaceAll("-", "") });
  const byThief = async (ixs: Instruction[]) => {
    const { value } = await rpc.getLatestBlockhash({ commitment: "confirmed" }).send();
    const tx = await signTransactionMessageWithSigners(pipe(
      createTransactionMessage({ version: 0 }), (m) => setTransactionMessageFeePayerSigner(thief, m),
      (m) => setTransactionMessageLifetimeUsingBlockhash(value, m), (m) => appendTransactionMessageInstructions(ixs, m)));
    await landed(await rpc.sendTransaction(getBase64EncodedWireTransaction(tx), { encoding: "base64", preflightCommitment: "confirmed" }).send());
  };
  const mention = getTransferSolInstruction({ source: thief, destination: thief.address, amount: 1n });
  await byThief([{ ...mention, accounts: [...mention.accounts, { address: marker, role: AccountRole.READONLY }] } as Instruction]);
  check("mentioning the marker isn't paying", (await status(free.order)).body.status === "unpaid");
  await byThief([getTransferSolInstruction({ source: thief, destination: marker, amount: 2_000_000n })]);
  check("sending SOL to the marker isn't paying", (await status(free.order)).body.status === "unpaid" && !payments.has(refOf(free.order)));

  const real = (await start(thief.address)).body;
  const other = (await start(thief.address, "0788 999 999", 2)).body;
  const refused = async (name: string, order: string, transaction: string, code = 403) => {
    const r = await post("/api/send/pay", { order, transaction });
    check(name, r.status === code, r);
  };
  await refused("not signed", real.order, real.transaction);
  await refused("a cheaper order's payment", other.order, await signAs(thief, real.transaction));
  const bent = Buffer.from(await signAs(thief, real.transaction), "base64");
  bent[bent.length - 9] ^= 1;
  await refused("changed after signing", real.order, bent.toString("base64"));
  await refused("garbage", real.order, "AAAA");
  const edit = (f: (o: any) => void) => {
    const [text, mac] = real.order.split(".");
    const o = JSON.parse(Buffer.from(text, "base64url").toString());
    f(o);
    return `${Buffer.from(JSON.stringify(o)).toString("base64url")}.${mac}`;
  };
  check("an edited order", (await status(edit((o) => { o.dollars = 2; }))).status === 400);
  const topUp = await post("/api/mobile-money", { address: thief.address, phone: "0772 123 456", ugx: 5_000 });
  check("a top-up order used as a send order", topUp.status === 200 && (await status(topUp.body.order)).status === 400);
  check("a send order used as a top-up order", (await post("/api/mobile-money/status", { order: real.order })).status === 400);
  check("nothing was taken or sent", (await usdc(thief.address)) === 2_000_000n && !payments.has(refOf(real.order)));

  console.log("Bad requests");
  for (const [name, phone, dollars, country] of [
    ["a Ugandan number for Rwanda", "+256 772 123 456", 1, "RW"], ["$1,000", undefined, 1000, "RW"], ["-$1", undefined, -1, "RW"],
    ["text as an amount", undefined, "1", "RW"], ["a country we don't cover", undefined, 1, "KE"], ["a trick country", undefined, 1, "toString"],
  ] as const) check(`refuses ${name}`, (await start(thief.address, phone, dollars, country)).status === 400);
  const broke = await generateKeyPairSigner();
  const none = await start(broke.address);
  check("no money: plain words, top-up action", none.status === 400 && none.body.problem.action === "top-up", none);
  check("Uganda works too", (await start(thief.address, "0772 123 456", 1, "UG")).status === 200);

  console.log(bad ? `\n${bad} FAILED` : "\nAll good");
  process.exit(bad ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
