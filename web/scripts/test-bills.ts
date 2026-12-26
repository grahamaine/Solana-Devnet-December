// Pays supplier bills, and tries to cheat them, against a running app on localnet.
// Usage: yarn local-setup, `npm run dev`, then: npm run test:bills
import {
  type Address, type KeyPairSigner, address, generateKeyPairSigner, getBase64EncodedWireTransaction, getTransactionDecoder, partiallySignTransaction, signature,
} from "@solana/kit";
import { type Bill, billFromHash, billLink, billUsdc, checkSupplier, readBill } from "../src/lib/bills";
import { loadShop, loadTokenAmount, makeRpc, usdcAccount, waitForConfirmation } from "../src/lib/chain";

const APP = process.env.APP_URL ?? "http://localhost:3000";
const rpc = makeRpc("http://127.0.0.1:8899");
let bad = 0;
const check = (name: string, ok: boolean, detail: unknown = "") => { if (!ok) bad++; console.log(ok ? "  ok  " : " FAIL ", name, ok ? "" : detail); };
const post = async (path: string, body: unknown) => {
  const r = await fetch(APP + path, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
  return { status: r.status, body: await r.json().catch(() => null) };
};
const landed = (sig: string) => waitForConfirmation(rpc, signature(sig));

(async () => {
  const shop = (await loadShop(rpc))!;
  const usdc = async (a: Address) => loadTokenAmount(rpc, await usdcAccount(a, shop.usdcMint));
  const newcomer = async () => {
    const user = await generateKeyPairSigner();
    await landed((await post("/api/test-money", { address: user.address })).body.signature); // $2
    return user;
  };
  const signAs = async (user: KeyPairSigner, transaction: string) =>
    getBase64EncodedWireTransaction(await partiallySignTransaction([user.keyPair], getTransactionDecoder().decode(Buffer.from(transaction, "base64"))));
  const ask = (owner: Address, bill: unknown) => post("/api/bills", { owner, bill });
  const pay = async (owner: KeyPairSigner, r: { body: any }) => post("/api/bills/pay", { order: r.body.order, transaction: await signAs(owner, r.body.transaction) });
  const paidBefore = async (owner: Address, bill: Bill) => (await post("/api/bills/check", { owner, bill })).body;

  const [owner, supplier, crook] = [await newcomer(), await newcomer(), await newcomer()];
  const bill: Bill = { from: "Mama Aisha", to: supplier.address, number: "INV-001", ugx: 2_000, note: "Vegetables 🥬" };

  console.log("The link and the approved list");
  const link = billLink("https://example.com", bill);
  check("a bill survives the trip through a link", JSON.stringify(billFromHash(new URL(link).hash)) === JSON.stringify(bill), link);
  check("a damaged link says so", "problem" in (billFromHash("#bill=%%%") ?? {}) && "problem" in (billFromHash("#bill=e30") ?? {}));
  const list = [{ name: "Mama Aisha", account: supplier.address }];
  check("known account: approved", checkSupplier(bill, list).is === "approved");
  check("known name, other account: warned", checkSupplier({ ...bill, from: "MAMA  AISHA.", to: crook.address }, list).is === "changed");
  check("known account under another name is still the account", checkSupplier({ ...bill, from: "Someone" }, list).is === "approved");
  check("stranger: new", checkSupplier({ ...bill, from: "Someone", to: crook.address }, list).is === "new");
  for (const [name, change] of [["zero", { ugx: 0 }], ["negative", { ugx: -500 }], ["a fraction", { ugx: 500.5 }], ["too much", { ugx: 1e12 }], ["text", { ugx: "2000" }], ["no number", { number: " - " }], ["a bad account", { to: "abc" }]] as const)
    check(`refuses ${name}`, "problem" in readBill({ ...bill, ...change }) && (await ask(owner.address, { ...bill, ...change })).status === 400);

  console.log("Paying");
  const cost = billUsdc(2_000, shop.usdcDecimals);
  const r = await ask(owner.address, bill);
  check("approval returns a payment to sign", r.status === 200, r);
  check("nothing moved yet", (await usdc(supplier.address)) === 2_000_000n && (await paidBefore(owner.address, bill)).paid === null);
  const spare = await ask(owner.address, bill); // a second copy, made before the first is paid
  const p = await pay(owner, r);
  check("paid", p.status === 200, p);
  await landed(p.body.signature);
  check("2,000 shillings is 0.462215 USDC, and exactly that moved", cost === 462_215n && (await usdc(supplier.address)) === 2_000_000n + cost && (await usdc(owner.address)) === 2_000_000n - cost);
  check("the bill now shows its receipt", (await paidBefore(owner.address, bill)).paid === p.body.signature);
  check("owner never held any SOL", (await rpc.getBalance(owner.address).send()).value === 0n);

  console.log("Cheating");
  const before = await usdc(owner.address);
  check("the same bill again", (await ask(owner.address, bill)).status === 409);
  check("same number, written differently", (await ask(owner.address, { ...bill, number: "inv 001" })).status === 409);
  check("same number, higher amount", (await ask(owner.address, { ...bill, ugx: 3_000 })).status === 409);
  const twin = await pay(owner, spare);
  check("a copy signed before the first was paid", twin.status === 400, twin);
  const next = await ask(owner.address, { ...bill, number: "INV-002" });
  check("the next bill is fine", next.status === 200, next);
  const refused = async (name: string, order: string, transaction: string, code = 403) => {
    const x = await post("/api/bills/pay", { order, transaction });
    check(name, x.status === code, x);
  };
  await refused("not signed", next.body.order, next.body.transaction);
  await refused("signed by someone else", next.body.order, await signAs(crook, next.body.transaction).catch(() => next.body.transaction));
  const other = await ask(owner.address, { ...bill, to: crook.address, number: "X-1" });
  await refused("another bill's payment swapped in", next.body.order, await signAs(owner, other.body.transaction));
  const bent = Buffer.from(await signAs(owner, next.body.transaction), "base64");
  bent[bent.length - 9] ^= 1;
  await refused("changed after signing", next.body.order, bent.toString("base64"));
  await refused("a made-up order", "abc.def", next.body.transaction, 400);
  check("a bill order used as a send order", (await post("/api/send/status", { order: next.body.order })).status === 400);
  check("nobody else's payment marks my bill paid", (await paidBefore(crook.address, bill)).paid === null);
  check("nothing more was paid", (await usdc(owner.address)) === before && (await usdc(crook.address)) === 2_000_000n);

  console.log("Can't be paid");
  check("a bill to myself", (await ask(owner.address, { ...bill, to: owner.address })).status === 400);
  const empty = (await generateKeyPairSigner()).address;
  check("a supplier with no dollar account, so we never pay a deposit for a stranger", (await ask(owner.address, { ...bill, to: empty })).status === 400 && (await paidBefore(owner.address, { ...bill, to: empty })).canReceive === false);
  const big = await ask(owner.address, { ...bill, number: "BIG", ugx: 1_000_000 });
  check("more than the owner has: plain words, top-up action", big.status === 400 && big.body.problem.action === "top-up", big);
  const cfg = await (await fetch(APP + "/api/config")).json();
  check("the sponsor as the owner", (await ask(address(cfg.sponsor), bill)).status === 400);

  console.log(bad ? `\n${bad} FAILED` : "\nAll good");
  process.exit(bad ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
