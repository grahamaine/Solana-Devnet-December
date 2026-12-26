// Pays lists of people, and tries to cheat it, against a running app on localnet. Runs its own stand-in for MTN.
// Usage: yarn local-setup, `npm run dev`, then: npm run test:pay-workers
import {
  type Address, type KeyPairSigner, address, generateKeyPairSigner, getBase64EncodedWireTransaction, getTransactionDecoder,
  partiallySignTransaction, signature,
} from "@solana/kit";
import { loadShop, loadTokenAmount, makeRpc, usdcAccount, waitForConfirmation } from "../src/lib/chain";
import { type Payee, cost, nextNote, readPasted, readUgx, rowProblems } from "../src/lib/pay-list";
import { payments, startMtn } from "./fake-mtn";

const APP = process.env.APP_URL ?? "http://localhost:3000";
const rpc = makeRpc("http://127.0.0.1:8899");
let bad = 0;
const check = (name: string, ok: boolean, detail: unknown = "") => { if (!ok) bad++; console.log(ok ? "  ok  " : " FAIL ", name, ok ? "" : detail); };
const post = async (path: string, body: unknown) => {
  const r = await fetch(APP + path, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
  return { status: r.status, body: await r.json().catch(() => null) };
};
const landed = (sig: string) => waitForConfirmation(rpc, signature(sig));
const [FAILS, WAITS] = ["46733123450", "46733123454"]; // MTN's test numbers
const phone = (n: number) => `2567721234${String(n).padStart(2, "0")}`;
const DAY = "2026-12-26";

function reading() {
  console.log("Reading a list");
  const rows = readPasted("1. Okello 0772 123 456 - 15,000/=\nNakato +256782555010 12000\n\nMary Achieng, 772123457, UGX 9,500\nPeter 0772 12 345 10000\nJane 0772123458 2 5000");
  check("names, phones and amounts", JSON.stringify(rows.slice(0, 3)) === JSON.stringify([
    { name: "Okello", to: "0772 123 456", amount: "15,000" }, { name: "Nakato", to: "+256782555010", amount: "12000" },
    { name: "Mary Achieng", to: "772123457", amount: "9,500" },
  ]), rows);
  check("a phone with a digit missing is left empty, not guessed", rows[3].to === "", rows[3]);
  check("two possible amounts are left empty, not guessed", rows[4].amount === "", rows[4]);
  check("shillings", readUgx("15,000") === 15000 && readUgx("15000/=") === 15000 && readUgx("1,50") === null && readUgx("15.5") === null && readUgx("-5") === null);
  const p = rowProblems([
    { name: "", to: "0772 123 456", amount: "5000" }, { name: "", to: "+256772123456", amount: "5000" },
    { name: "", to: "0701 234 567", amount: "5000" }, { name: "", to: "0772 123", amount: "5000" }, { name: "", to: "0772 123 457", amount: "50" },
  ], "me");
  check("same phone typed two ways, Airtel, too short, too little", p[0] === null && /line 1/.test(p[1]!) && /MTN/.test(p[2]!) && /Check/.test(p[3]!) && /between/.test(p[4]!), p);
  check("notes for a second try", nextNote("") === "(try 2)" && nextNote("Weeding (try 2)") === "Weeding (try 3)" && nextNote("x".repeat(40)).length <= 40);
}

(async () => {
  reading();
  await startMtn();
  const shop = (await loadShop(rpc))!;
  const sponsor = address((await (await fetch(APP + "/api/config")).json()).sponsor);
  const usdc = async (a: Address) => loadTokenAmount(rpc, await usdcAccount(a, shop.usdcMint));
  const newcomer = async () => {
    const user = await generateKeyPairSigner();
    await landed((await post("/api/test-money", { address: user.address })).body.signature); // $2
    return user;
  };
  const start = (user: Address, people: unknown, extra: object = {}) => post("/api/pay-list", { address: user, list: { day: DAY, note: "", people, ...extra } });
  const signAs = async (user: KeyPairSigner, transaction: string) =>
    getBase64EncodedWireTransaction(await partiallySignTransaction([user.keyPair], getTransactionDecoder().decode(Buffer.from(transaction, "base64"))));
  const pay = async (user: KeyPairSigner, s: { transaction: string; order: string }) => post("/api/pay-list/pay", { order: s.order, transaction: await signAs(user, s.transaction) });
  const status = (order: unknown) => post("/api/pay-list/status", { order });
  const where = (r: { body: any }) => (r.body.people ?? []).map((p: any) => p.status).join();
  const settled = async (order: string, want: string) => {
    let r = await status(order);
    for (let i = 0; i < 12 && where(r) !== want; i++) { await new Promise((ok) => setTimeout(ok, 400)); r = await status(order); }
    return r;
  };
  const sentTo = (to: string) => [...payments.values()].filter((p) => p.phone === to);
  const [boss, worker, worker2] = await Promise.all([newcomer(), newcomer(), newcomer()]);

  console.log("Paying a mixed list");
  const list: Payee[] = [{ to: phone(1), ugx: 1500 }, { to: worker.address, ugx: 1000 }, { to: phone(2), ugx: 2000 }];
  const each = list.map((p) => cost(p.ugx, 6));
  const pot = await usdc(sponsor);
  const one = (await start(boss.address, list)).body;
  check("nobody is paid before the boss approves", (await status(one.order)).body.status === "unpaid" && !sentTo(phone(1)).length);
  const paid = await pay(boss, one);
  check("one approval accepted", paid.status === 200, paid);
  await landed(paid.body.signature);
  const done = await settled(one.order, "paid,paid,paid");
  check("everyone paid", where(done) === "paid,paid,paid", done.body);
  check("each phone got its exact shillings, once", sentTo(phone(1)).map((p) => p.amount).join() === "1500" && sentTo(phone(2)).map((p) => p.amount).join() === "2000");
  check("the account got its dollars", (await usdc(worker.address)) === 2_000_000n + each[1]);
  check("the boss paid exactly the total, and the phones' share covers the shillings",
    (await usdc(boss.address)) === 2_000_000n - each[0] - each[1] - each[2] && (await usdc(sponsor)) - pot === each[0] + each[2]);
  check("the boss never held any SOL", (await rpc.getBalance(boss.address).send()).value === 0n);

  console.log("The same list twice");
  const left = await usdc(boss.address);
  const count = payments.size;
  const twice = await start(boss.address, [...list].reverse());
  check("same people in another order: already paid, nothing to sign", twice.body.already === true && !twice.body.transaction, twice.body);
  check("and it shows how it went", where(await status(twice.body.order)) === "paid,paid,paid");
  await pay(boss, one).then((r) => r.body.signature && landed(r.body.signature).catch(() => {}));
  check("nothing more left the boss or MTN", (await usdc(boss.address)) === left && payments.size === count);
  const racer = await newcomer();
  const small = [{ to: phone(3), ugx: 1000 }];
  const [a, b] = [(await start(racer.address, small)).body, (await start(racer.address, small)).body];
  const first = await pay(racer, a);
  await landed(first.body.signature);
  const second = await pay(racer, b);
  check("two copies approved on two devices: only one goes through", first.status === 200 && second.status !== 200, second);
  await Promise.all([a, b, a, b].map((o) => status(o.order)));
  check("and the phone is paid once", sentTo(phone(3)).length === 1 && (await usdc(racer.address)) === 2_000_000n - cost(1000, 6));
  const other = await start(racer.address, small, { day: "2026-12-27" });
  check("another day is another wage", other.status === 200 && !!other.body.transaction, other);

  console.log("When MTN can't pay someone");
  const unlucky = await newcomer();
  const mixed: Payee[] = [{ to: phone(4), ugx: 1200 }, { to: FAILS, ugx: 1300 }, { to: WAITS, ugx: 700 }];
  const m = (await start(unlucky.address, mixed)).body;
  await landed((await pay(unlucky, m)).body.signature);
  const after = await settled(m.order, "paid,returned,waiting");
  check("the others are still paid, and each is reported separately", where(after) === "paid,returned,waiting", after.body);
  await new Promise((ok) => setTimeout(ok, 1500));
  await Promise.all(Array.from({ length: 5 }, () => status(m.order)));
  await new Promise((ok) => setTimeout(ok, 1500));
  const back = 2_000_000n - cost(1200, 6) - cost(700, 6);
  check("only the failed share came back, exactly once", (await usdc(unlucky.address)) === back, await usdc(unlucky.address));

  console.log("Wrong people");
  const stranger = (await generateKeyPairSigner()).address;
  const lost = await start(worker2.address, [{ to: phone(5), ugx: 1000 }, { to: stranger, ugx: 1000 }]);
  check("an account nobody opened stops the whole list and is named", lost.status === 400 && lost.body.unknown.join() === stranger, lost);
  const refuse = async (name: string, people: unknown, extra: object = {}) => {
    const r = await start(worker2.address, people, extra);
    check(`refuses ${name}`, r.status === 400 && !r.body.transaction, r);
  };
  await refuse("an Airtel number", [{ to: "0701234567", ugx: 1000 }]);
  await refuse("the same phone written two ways", [{ to: "0772 123 456", ugx: 1000 }, { to: "+256772123456", ugx: 1000 }]);
  await refuse("paying yourself", [{ to: worker2.address, ugx: 1000 }]);
  await refuse("paying the sponsor", [{ to: sponsor, ugx: 1000 }]);
  await refuse("an empty list", []);
  await refuse("21 people", Array.from({ length: 21 }, (_, i) => ({ to: phone(i), ugx: 500 })));
  await refuse("half a shilling", [{ to: phone(1), ugx: 1000.5 }]);
  await refuse("a negative amount", [{ to: phone(1), ugx: 1000 }, { to: phone(2), ugx: -900 }]);
  await refuse("text as an amount", [{ to: phone(1), ugx: "1000" }]);
  await refuse("a day that doesn't exist", [{ to: phone(1), ugx: 1000 }], { day: "2026-02-31" });
  const broke = await start(worker2.address, [{ to: phone(1), ugx: 5000 }, { to: phone(2), ugx: 5000 }]);
  check("not enough for everyone: nobody is paid, top-up action", broke.status === 400 && broke.body.problem.action === "top-up", broke);

  console.log("Cheating");
  const cheap = (await start(worker2.address, [{ to: phone(6), ugx: 500 }])).body;
  const dear = (await start(worker2.address, [{ to: phone(7), ugx: 8000 }])).body;
  const refused = async (name: string, order: string, transaction: string, code = 403) => {
    const r = await post("/api/pay-list/pay", { order, transaction });
    check(name, r.status === code, r);
  };
  await refused("not signed", cheap.order, cheap.transaction);
  await refused("a small payment for a big list", dear.order, await signAs(worker2, cheap.transaction));
  const bent = Buffer.from(await signAs(worker2, cheap.transaction), "base64");
  bent[bent.length - 9] ^= 1;
  await refused("changed after signing", cheap.order, bent.toString("base64"));
  const [text, mac] = cheap.order.split(".");
  const o = JSON.parse(Buffer.from(text, "base64url").toString());
  o.people[0].ugx = 900_000;
  check("an edited order", (await status(`${Buffer.from(JSON.stringify(o)).toString("base64url")}.${mac}`)).status === 400);
  const single = await post("/api/send", { address: worker2.address, phone: "0788 123 456", dollars: 1, country: "RW" });
  check("a send order used as a list, and the other way round", single.status === 200 && (await status(single.body.order)).status === 400
    && (await post("/api/send/status", { order: cheap.order })).status === 400);
  check("nothing was taken or sent", (await usdc(worker2.address)) === 2_000_000n && !sentTo(phone(6)).length && !sentTo(phone(7)).length);

  console.log("The biggest list");
  const crew = await Promise.all(Array.from({ length: 10 }, newcomer));
  const big = await newcomer();
  const float = (await start(worker2.address, [{ to: big.address, ugx: 3000 }])).body; // $2 isn't enough for 20 people
  await landed((await pay(worker2, float)).body.signature);
  const twenty = [...crew.map((c) => ({ to: c.address as string, ugx: 500 })), ...Array.from({ length: 10 }, (_, i) => ({ to: phone(20 + i), ugx: 500 }))];
  const full = (await start(big.address, twenty)).body;
  const bytes = Buffer.from(full.transaction, "base64").length;
  check(`10 accounts and 10 phones fit in one payment (${bytes} of 1232 bytes)`, bytes <= 1232);
  const all = await pay(big, full);
  check("accepted", all.status === 200, all);
  await landed(all.body.signature);
  const end = await settled(full.order, Array(20).fill("paid").join());
  check("all 20 paid", where(end) === Array(20).fill("paid").join(), end.body);
  check("each phone once", Array.from({ length: 10 }, (_, i) => sentTo(phone(20 + i)).length).join("") === "1".repeat(10));

  console.log(bad ? `\n${bad} FAILED` : "\nAll good");
  process.exit(bad ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
