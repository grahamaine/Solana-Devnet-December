// Runs a savings group with people who hold no SOL, and tries to misuse the sponsor, against a running app on localnet.
// Usage: yarn local-setup, `npm run dev`, then: npm run test:savings
import {
  type Address, type Instruction, type KeyPairSigner, type TransactionSigner, address, appendTransactionMessageInstructions, createNoopSigner,
  createTransactionMessage, generateKeyPairSigner, getBase64EncodedWireTransaction, partiallySignTransactionMessageWithSigners, pipe,
  setTransactionMessageFeePayerSigner, setTransactionMessageLifetimeUsingBlockhash, signature,
} from "@solana/kit";
import { getTransferSolInstruction } from "@solana-program/system";
import { loadShop, loadTokenAmount, makeRpc, usdcAccount, waitForConfirmation } from "../src/lib/chain";
import {
  type Group, Status, agree, closeGroup, contribute, contributionFromUgx, createGroup, inUgx, joinGroup, loadGroup, owes, payLate, payOut, pot,
  readGroup, receiver, savingsOpen, setOrder, stuck, takeBack,
} from "../src/lib/savings";

const APP = process.env.APP_URL ?? "http://localhost:3000";
const rpc = makeRpc("http://127.0.0.1:8899");
let bad = 0;
const check = (name: string, ok: boolean, detail: unknown = "") => { if (!ok) bad++; console.log(ok ? "  ok  " : " FAIL ", name, ok ? "" : detail); };
const post = async (path: string, body: unknown) => {
  const r = await fetch(APP + path, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
  return { status: r.status, body: await r.json().catch(() => null) };
};

(async () => {
  const shop = (await loadShop(rpc))!;
  const cfg = await (await fetch(APP + "/api/config")).json();
  const sponsorAddress = address(cfg.sponsor);
  const sponsor = createNoopSigner(sponsorAddress);
  const usdc = async (a: Address) => loadTokenAmount(rpc, await usdcAccount(a, shop.usdcMint));
  const sol = async (a: Address) => (await rpc.getBalance(a, { commitment: "confirmed" }).send()).value;
  const send = async (feePayer: TransactionSigner, ixs: Instruction[]) => {
    const { value } = await rpc.getLatestBlockhash({ commitment: "confirmed" }).send();
    const transaction = getBase64EncodedWireTransaction(await partiallySignTransactionMessageWithSigners(pipe(
      createTransactionMessage({ version: 0 }),
      (m) => setTransactionMessageFeePayerSigner(feePayer, m),
      (m) => setTransactionMessageLifetimeUsingBlockhash(value, m),
      (m) => appendTransactionMessageInstructions(ixs, m),
    )));
    return post("/api/sponsor", { transaction });
  };
  const does = async (name: string, ix: Instruction) => {
    const r = await send(sponsor, [ix]);
    if (r.status === 200) await waitForConfirmation(rpc, signature(r.body.signature));
    check(name, r.status === 200, r);
  };
  const person = async () => {
    const user = await generateKeyPairSigner();
    await waitForConfirmation(rpc, signature((await post("/api/test-money", { address: user.address })).body.signature)); // $2
    return user;
  };
  const groupsOf = async (member: string) => (await fetch(`${APP}/api/groups?member=${member}`)).json();
  const get = async (at: Address) => (await loadGroup(rpc, at))!;
  /** Waits on the validator's clock, which is what the program reads. */
  const until = async (time: number) => {
    for (;;) {
      if (Number(await rpc.getBlockTime(await rpc.getSlot({ commitment: "confirmed" }).send()).send()) > time) return;
      await new Promise((r) => setTimeout(r, 400));
    }
  };
  const start = async (creator: KeyPairSigner, period: number) => {
    const made = await createGroup(sponsor, creator, shop.usdcMint, { name: "Kalerwe traders", memberName: "Amina", contribution: contributionFromUgx(2_000), period });
    await does("a group is started for free", made.instruction);
    return made.address;
  };

  check("the program is there", await savingsOpen(rpc));
  check("shillings come back as typed", [1_000, 2_000, 12_345, 4_999_999].every((n) => inUgx(contributionFromUgx(n)) === `UGX ${n.toLocaleString("en-US")}`));

  console.log("A whole group");
  const [amina, ben, thief] = [await person(), await person(), await person()];
  const at = await start(amina, 6);
  await does("Ben joins", joinGroup(await get(at), ben, "Ben"));
  await does("Amina puts Ben first", setOrder(await get(at), amina, [ben.address, amina.address]));
  let g: Group = await get(at);
  check("names and order read back", g.name === "Kalerwe traders" && g.members.map((m) => m.name).join() === "Ben,Amina" && g.status === Status.Agreeing, g);
  await does("Amina agrees", agree(g, amina));
  await does("Ben agrees", agree(g, ben));
  g = await get(at);
  check("round 1 is running", g.status === Status.Running && !receiver(g, 0));
  await does("Amina pays", await contribute(g, amina));
  await until(Number(g.dueAt));
  g = await get(at);
  check("Ben missed the date, so Amina goes first", receiver(g, Number(g.dueAt))?.name === "Amina" && pot(g) === g.contribution);
  await does("the pot goes to Amina", await payOut(g, sponsor, ben, amina.address));
  g = await get(at);
  check("Ben is behind and next", g.members.map((m) => m.name).join() === "Amina,Ben" && owes(g, g.members[1]).join() === "0", g);
  await does("Ben settles straight with Amina", await payLate(g, sponsor, ben, 0));
  await does("Ben pays round 2", await contribute(await get(at), ben));
  await does("Amina pays round 2", await contribute(await get(at), amina));
  g = await get(at);
  check("everyone paid, so it's Ben's turn at once", receiver(g, 0)?.name === "Ben");
  const mine = await groupsOf(ben.address);
  check("Ben finds the group on any device", mine.groups.length === 1 && readGroup(mine.groups[0].address, Buffer.from(mine.groups[0].data, "base64")).name === "Kalerwe traders", mine);
  check("strangers have no groups", (await groupsOf(thief.address)).groups.length === 0);
  check("a bad address is refused", !!(await groupsOf("nope")).problem);

  console.log("Attacks on the pot and the sponsor");
  const before = await sol(sponsorAddress);
  const refused = async (name: string, ixs: Instruction[], status = 403) => { const r = await send(sponsor, ixs); check(name, r.status === status, r); };
  await refused("the pot to someone else", [await payOut(g, sponsor, amina, amina.address)], 400);
  await refused("the pot by an outsider", [await payOut(g, sponsor, thief, ben.address)], 400);
  await refused("SOL transfer hidden behind a payout", [await payOut(g, sponsor, ben, ben.address), getTransferSolInstruction({ source: sponsor, destination: thief.address, amount: 1_000_000n })]);
  await refused("two group actions in one", [await payOut(g, sponsor, ben, ben.address), await payOut(g, sponsor, ben, ben.address)]);
  await refused("a group with fake dollars", [(await createGroup(sponsor, thief, shop.creditMint, { name: "Fake", memberName: "T", contribution: 1n, period: 60 })).instruction]);
  await refused("a payout of fake dollars", [await payOut({ ...g, usdcMint: shop.creditMint }, sponsor, ben, ben.address)]);
  await refused("the sponsor as a member", [joinGroup(g, sponsor, "Sponsor")]);
  await refused("the sponsor starting a group", [(await createGroup(sponsor, sponsor, shop.usdcMint, { name: "S", memberName: "S", contribution: 1n, period: 60 })).instruction]);
  await refused("the sponsor's signature on a member's payment", [await contribute(g, sponsor)]);
  await refused("closing it with money inside", [await closeGroup(g, amina)], 400);
  check("nothing moved", (await sol(sponsorAddress)) === before && (await loadTokenAmount(rpc, await usdcAccount(at, shop.usdcMint))) === pot(g));

  console.log("The end");
  await does("the pot goes to Ben", await payOut(g, sponsor, amina, ben.address));
  check("everyone is back where they began", (await usdc(amina.address)) === 2_000_000n && (await usdc(ben.address)) === 2_000_000n);
  check("nobody ever held SOL", (await sol(amina.address)) === 0n && (await sol(ben.address)) === 0n);
  const held = await sol(at);
  const pre = await sol(sponsorAddress);
  await does("Amina closes the group", await closeGroup(await get(at), amina));
  check("the sponsor gets its deposit back", (await sol(sponsorAddress)) > pre + held - 20_000n && (await loadGroup(rpc, at)) === null);

  console.log("The last person vanishes");
  const two = await start(amina, 5);
  await does("Ben joins", joinGroup(await get(two), ben, "Ben"));
  await does("the order is set", setOrder(await get(two), amina, [amina.address, ben.address]));
  for (const p of [amina, ben]) await does("agreed", agree(await get(two), p));
  await does("only Amina pays", await contribute(await get(two), amina));
  await until(Number((await get(two)).dueAt));
  await does("Amina's round goes out", await payOut(await get(two), sponsor, amina, amina.address));
  await does("Amina pays round 2", await contribute(await get(two), amina));
  g = await get(two);
  const deadline = Number(g.dueAt + g.period);
  check("not stuck until a full round later", !stuck(g, deadline - 1) && stuck(g, deadline));
  await until(deadline);
  await does("Amina takes her money back", await takeBack(g, amina));
  check("and has all of it", (await usdc(amina.address)) === 2_000_000n);

  console.log(bad ? `\n${bad} FAILED` : "\nAll good");
  process.exit(bad ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
