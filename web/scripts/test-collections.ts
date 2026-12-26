// Collects money through a link, and tries to cheat it, against a running app on localnet. Runs its own stand-in for MTN.
// Usage: yarn local-setup, `npm run dev`, then: npm run test:collections
import {
  type Address, type Instruction, type KeyPairSigner, AccountRole, address, appendTransactionMessageInstructions, createTransactionMessage,
  generateKeyPairSigner, getBase64EncodedWireTransaction, getTransactionDecoder, lamports, partiallySignTransaction, pipe,
  setTransactionMessageFeePayerSigner, setTransactionMessageLifetimeUsingBlockhash, signBytes, signTransactionMessageWithSigners, signature,
} from "@solana/kit";
import { getTransferSolInstruction } from "@solana-program/system";
import { getTransferCheckedInstruction } from "@solana-program/token";
import { loadShop, loadTokenAmount, makeRpc, usdcAccount, waitForConfirmation } from "../src/lib/chain";
import { collectionLabel, loadGifts, readCollection, readGift, readShillings } from "../src/lib/collections";
import { ugxToUsdc } from "../src/lib/mobile-money";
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
const open = (sealed: string) => JSON.parse(Buffer.from(sealed.split(".")[0], "base64url").toString());
/** The same seal on other contents. */
const edit = (sealed: string, change: object) =>
  `${Buffer.from(JSON.stringify({ ...open(sealed), ...change })).toString("base64url")}.${sealed.split(".")[1]}`;

(async () => {
  await startMtn();
  const shop = (await loadShop(rpc))!;
  const sponsor = address((await (await fetch(APP + "/api/config")).json()).sponsor);
  const usdc = async (a: Address) => loadTokenAmount(rpc, await usdcAccount(a, shop.usdcMint));
  const newcomer = async () => {
    const user = await generateKeyPairSigner();
    await landed((await post("/api/test-money", { address: user.address })).body.signature); // $2
    return user;
  };
  const signAs = async (user: KeyPairSigner, transaction: string) =>
    getBase64EncodedWireTransaction(await partiallySignTransaction([user.keyPair], getTransactionDecoder().decode(Buffer.from(transaction, "base64"))));
  /** Puts one person's signature in another's place. */
  const forge = async (as: Address, by: KeyPairSigner, r: { body: any }) => {
    const tx = getTransactionDecoder().decode(Buffer.from(r.body.transaction, "base64"));
    const forged = { ...tx, signatures: { ...tx.signatures, [as]: await signBytes(by.keyPair.privateKey, tx.messageBytes) } };
    return post("/api/collect/submit", { order: r.body.order, transaction: getBase64EncodedWireTransaction(forged) });
  };
  const cause = { kind: "funeral", title: "Burial costs for Mzee Okello 🕊", by: "Aunt Sarah", note: "", target: 50_000 };
  const start = (to: Address, change: object = {}) => post("/api/collect", { ...cause, to, ...change });
  const progress = async (code: string) => (await post("/api/collect/progress", { code })).body;
  const ask = (code: unknown, user: Address, ugx: unknown) => post("/api/collect/give", { code, address: user, ugx });
  const submit = async (user: KeyPairSigner, r: { body: any }) => post("/api/collect/submit", { order: r.body.order, transaction: await signAs(user, r.body.transaction) });
  const give = async (code: string, user: KeyPairSigner, ugx: number) => {
    const r = await submit(user, await ask(code, user.address, ugx));
    if (r.status === 200) await landed(r.body.signature);
    return r;
  };
  const byPhone = (code: unknown, ugx: unknown = 5_000, phone = "0772 123 456") => post("/api/collect/phone", { code, ugx, phone });
  const claim = (order: unknown) => post("/api/collect/phone/status", { order });

  const [organiser, giver, thief] = [await newcomer(), await newcomer(), await newcomer()];
  const money = await usdc(organiser.address);

  console.log("Making a link");
  const made = await start(organiser.address);
  const code: string = made.body.code;
  check("made", made.status === 200 && !!code, made);
  check("starts at nothing", JSON.stringify(await progress(code)) === JSON.stringify({ raised: 0, count: 0, more: false, stopped: false }), await progress(code));
  const page = await (await fetch(`${APP}/c/${code}`)).text();
  check("the page opens without an account, with a preview for WhatsApp", page.includes("Aunt Sarah") && /og:title" content="Burial costs for Mzee Okello/.test(page));
  check("kept out of search", /name="robots" content="noindex/.test(page));
  check("half a link says so", (await (await fetch(`${APP}/c/${code.slice(0, -9)}`)).text()).includes("open this link"));
  check("shillings are read as typed", readShillings("50,000") === 50_000 && readShillings("50 000") === 50_000 && Number.isNaN(readShillings("50k")) && Number.isNaN(readShillings("")));
  for (const [name, change] of [["no title", { title: " \n " }], ["no name", { by: "" }], ["a very long title", { title: "x".repeat(61) }], ["a negative target", { target: -1 }], ["a made-up kind", { kind: "toString" }], ["a bad account", { to: "abc" }]] as const)
    check(`refuses ${name}`, "problem" in readCollection({ ...cause, to: organiser.address, ...change }) && (await start(organiser.address, change)).status === 400);
  const stranger = await generateKeyPairSigner();
  const cannot = await start(stranger.address);
  check("an account that can't receive is told what to do", cannot.status === 400 && cannot.body.problem.action === "test-money", cannot);

  console.log("Giving from a balance");
  const one = await give(code, giver, 2_000);
  check("accepted", one.status === 200, one);
  check("the organiser got exactly 2,000 shillings of dollars", (await usdc(organiser.address)) - money === ugxToUsdc(2_000, shop.usdcDecimals));
  check("the giver paid the same and never held SOL", 2_000_000n - (await usdc(giver.address)) === ugxToUsdc(2_000, shop.usdcDecimals) && (await rpc.getBalance(giver.address).send()).value === 0n);
  check("the total says 2,000, once", ((p) => p.raised === 2_000 && p.count === 1)(await progress(code)), await progress(code));

  console.log("Giving by phone, with no account");
  const asked = await byPhone(code);
  const ref = open(asked.body.order).ref;
  check("MTN is asked for 5000, and not told the cause", asked.status === 200 && payments.get(ref)?.amount === "5000" && !JSON.stringify(payments.get(ref)).includes("Okello"), asked);
  check("nothing counts before it is paid", (await progress(code)).raised === 2_000);
  const all = await Promise.all(Array.from({ length: 5 }, () => claim(asked.body.order)));
  await Promise.all(all.filter((r) => r.body.signature).map((r) => landed(r.body.signature).catch(() => {})));
  const again = await claim(asked.body.order);
  check("paid", again.body.status === "paid", again);
  check("claimed six times, counted once", ((p) => p.raised === 7_000 && p.count === 2)(await progress(code)), await progress(code));
  const no = await claim((await byPhone(code, 1_000, "46733123450")).body.order);
  const wait = await claim((await byPhone(code, 1_000, "46733123454")).body.order);
  check("a refused or waiting payment adds nothing", no.body.status === "failed" && wait.body.status === "pending" && (await progress(code)).raised === 7_000);
  const label = await collectionLabel(sponsor, open(code).ref);
  const list = await loadGifts(rpc, label, (s) => readGift(rpc, s, sponsor, organiser.address, shop.usdcMint, shop.usdcDecimals));
  check("the organiser's own list agrees", list.gifts.map((g) => g.ugx).join() === "5000,2000", list);

  console.log("Cheating");
  const before = await usdc(organiser.address);
  const mine = edit(code, { to: thief.address });
  check("a link changed to pay someone else", (await ask(mine, giver.address, 1_000)).status === 400 && (await byPhone(mine)).status === 400 && (await post("/api/collect/progress", { code: mine })).status === 400);
  check("its page doesn't open either", (await (await fetch(`${APP}/c/${mine}`)).text()).includes("open this link"));
  const cheap = (await byPhone(code, 1_000)).body.order;
  check("a phone payment edited upwards", (await claim(edit(cheap, { ugx: 10_000 }))).status === 400);
  check("a phone payment sent to someone else", (await claim(edit(cheap, { user: thief.address }))).status === 400);
  check("a phone payment used as a top-up", (await post("/api/mobile-money/status", { order: cheap })).status === 400);
  check("a link used as a payment", (await claim(code)).status === 400 && (await post("/api/collect/submit", { order: code, transaction: "AAAA" })).status === 400);
  const big = await ask(code, thief.address, 5_000);
  const small = await ask(code, thief.address, 1_000);
  check("a smaller payment under a bigger order", (await submit(thief, { body: { order: big.body.order, transaction: small.body.transaction } })).status === 403);
  check("not signed", (await post("/api/collect/submit", { order: big.body.order, transaction: big.body.transaction })).status === 403);
  check("signed by someone else", (await forge(thief.address, giver, big)).status === 403);
  check("more than you have: plain words, top-up action", (await ask(code, thief.address, 500_000)).body.problem?.action === "top-up");
  check("your own collection", (await ask(code, organiser.address, 1_000)).status === 400);
  for (const ugx of [0, -5_000, 999, 1_000.5, "5000", 1e12]) check(`refuses ${JSON.stringify(ugx)} shillings`, (await ask(code, giver.address, ugx)).status === 400 && (await byPhone(code, ugx)).status === 400);
  check("nothing moved", (await usdc(organiser.address)) === before && (await usdc(thief.address)) === 2_000_000n);

  // The thief sends their own transactions, naming the collection, to push the total up.
  await landed(await rpc.requestAirdrop(thief.address, lamports(1_000_000_000n)).send());
  const naming = (ix: Instruction): Instruction => ({ ...ix, accounts: [...ix.accounts!, { address: label, role: AccountRole.READONLY }] });
  const byThief = async (ixs: Instruction[]) => {
    const { value } = await rpc.getLatestBlockhash({ commitment: "confirmed" }).send();
    const tx = await signTransactionMessageWithSigners(pipe(
      createTransactionMessage({ version: 0 }), (m) => setTransactionMessageFeePayerSigner(thief, m),
      (m) => setTransactionMessageLifetimeUsingBlockhash(value, m), (m) => appendTransactionMessageInstructions(ixs, m)));
    await landed(await rpc.sendTransaction(getBase64EncodedWireTransaction(tx), { encoding: "base64", preflightCommitment: "confirmed" }).send());
  };
  await byThief([naming(getTransferSolInstruction({ source: thief, destination: thief.address, amount: 1n }))]);
  await byThief([naming(getTransferCheckedInstruction({
    source: await usdcAccount(thief.address, shop.usdcMint), mint: shop.usdcMint, destination: await usdcAccount(organiser.address, shop.usdcMint),
    authority: thief, amount: 1_000_000n, decimals: shop.usdcDecimals,
  }))]);
  check("naming the collection in other payments doesn't move the total", ((p) => p.raised === 7_000 && p.count === 2)(await progress(code)), await progress(code));

  console.log("The daily limit on test phone money");
  const orders = [cheap, ...(await Promise.all([1, 2, 3, 4, 5].map((i) => byPhone(code, 1_000, `077212345${i}`)))).map((r) => r.body.order)];
  const results = [];
  for (const order of orders) {
    const r = await claim(order);
    if (r.body.signature) await landed(r.body.signature);
    results.push(r.status);
  }
  check("five a day for one organiser, even when asked for early", results.join() === "200,200,200,200,429,429", results);
  const other = (await start(organiser.address, { title: "Another one" })).body.code;
  check("a second collection doesn't reset it", (await byPhone(other)).status === 429);
  check("giving from a balance still works", (await give(code, giver, 1_000)).status === 200);

  console.log("Stopping");
  const late = await byPhone((await start(thief.address)).body.code, 1_000);
  const stop = await post("/api/collect/stop", { code });
  check("asking alone changes nothing", stop.status === 200 && !(await progress(code)).stopped);
  check("nobody else can stop it", (await forge(organiser.address, thief, stop)).status === 403 && !(await progress(code)).stopped);
  const stopped = await submit(organiser, stop);
  check("the organiser can", stopped.status === 200, stopped);
  await landed(stopped.body.signature);
  const end = await progress(code);
  check("stopped, and the total stays: 12,000 from 7", end.stopped && end.raised === 12_000 && end.count === 7, end);
  check("no more giving", (await ask(code, giver.address, 1_000)).status === 409 && (await byPhone(code)).status === 409);
  check("stopping twice", (await post("/api/collect/stop", { code })).status === 409);
  check("other collections stay open", late.status === 200 && !(await progress(other)).stopped);

  console.log(bad ? `\n${bad} FAILED` : "\nAll good");
  process.exit(bad ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
