import * as anchor from "@coral-xyz/anchor";
import { BN, Program } from "@coral-xyz/anchor";
import { closeAccount, createAssociatedTokenAccount, createMint, getAccount, getAssociatedTokenAddressSync, mintTo, transfer } from "@solana/spl-token";
import { Keypair, PublicKey, Transaction } from "@solana/web3.js";
import { expect } from "chai";
import { SavingsGroup } from "../target/types/savings_group";

describe("savings_group", () => {
  const env = anchor.AnchorProvider.env();
  const provider = new anchor.AnchorProvider(new anchor.web3.Connection(env.connection.rpcEndpoint, "confirmed"), env.wallet, {
    commitment: "confirmed", preflightCommitment: "confirmed",
  });
  const program = new Program<SavingsGroup>((anchor.workspace.SavingsGroup as Program<SavingsGroup>).idl, provider);
  const { connection } = provider;
  const sponsor = (provider.wallet as anchor.Wallet).payer; // pays every fee and deposit; members never hold SOL
  const C = 1_000_000; // each contribution: 1 USDC
  const START = 5_000_000;

  let mint: PublicKey;
  const text = (s: string, n: number) => Array.from(Buffer.alloc(n, 0).fill(Buffer.from(s), 0, Buffer.byteLength(s)));
  const ata = (owner: PublicKey) => getAssociatedTokenAddressSync(mint, owner, true);
  const usdc = async (owner: PublicKey) => Number((await getAccount(connection, ata(owner), "confirmed")).amount);
  const fetch = (g: PublicKey) => program.account.group.fetch(g, "confirmed");
  const person = async () => {
    const k = Keypair.generate();
    await createAssociatedTokenAccount(connection, sponsor, mint, k.publicKey);
    await mintTo(connection, sponsor, mint, ata(k.publicKey), sponsor, START);
    return k;
  };
  const fails = async (p: Promise<unknown>, why: RegExp) => {
    let error: any;
    try { await p; } catch (e) { error = e; }
    if (!error) expect.fail(`should have been refused: ${why}`);
    expect(String(error) + JSON.stringify(error.logs ?? error.transactionLogs ?? [])).to.match(why);
  };
  /** Waits for the validator's own clock, which is what the program reads. */
  const until = async (time: number) => {
    for (;;) {
      const t = await connection.getBlockTime(await connection.getSlot("confirmed"));
      if (t && t > time) return;
      await new Promise((r) => setTimeout(r, 400));
    }
  };

  const create = async (creator: Keypair, period = 3600, contribution = C) => {
    const id = new BN(Keypair.generate().publicKey.toBytes().slice(0, 8), "le");
    const [group] = PublicKey.findProgramAddressSync([Buffer.from("group"), creator.publicKey.toBuffer(), id.toArrayLike(Buffer, "le", 8)], program.programId);
    await program.methods.createGroup(id, text("Kalerwe traders", 32), new BN(contribution), new BN(period), text("Member 0", 24))
      .accountsPartial({ payer: sponsor.publicKey, creator: creator.publicKey, usdcMint: mint }).signers([creator]).rpc();
    return group;
  };
  const act = (group: PublicKey, member: Keypair) => ({ group, member: member.publicKey });
  const join = (g: PublicKey, m: Keypair) => program.methods.joinGroup(text("Member", 24)).accountsPartial(act(g, m)).signers([m]).rpc();
  const order = (g: PublicKey, m: Keypair, o: number[]) => program.methods.setOrder(Buffer.from(o)).accountsPartial(act(g, m)).signers([m]).rpc();
  const agree = (g: PublicKey, m: Keypair, version: number) => program.methods.agree(version).accountsPartial(act(g, m)).signers([m]).rpc();
  const contribute = (g: PublicKey, m: Keypair, round: number, from = m.publicKey, usdcMint = mint) =>
    program.methods.contribute(round).accountsPartial({ ...act(g, m), usdcMint, memberUsdc: ata(from) }).signers([m]).rpc();
  const payOut = (g: PublicKey, m: Keypair, round: number, receiver: PublicKey) =>
    program.methods.payOut(round).accountsPartial({ ...act(g, m), payer: sponsor.publicKey, usdcMint: mint, receiver }).signers([m]).rpc();
  const payLate = (g: PublicKey, m: Keypair, round: number, receiver: PublicKey) =>
    program.methods.payLate(round).accountsPartial({ ...act(g, m), payer: sponsor.publicKey, usdcMint: mint, memberUsdc: ata(m.publicKey), receiver }).signers([m]).rpc();
  const takeBack = (g: PublicKey, m: Keypair) =>
    program.methods.takeBack().accountsPartial({ ...act(g, m), usdcMint: mint, memberUsdc: ata(m.publicKey) }).signers([m]).rpc();
  const close = (g: PublicKey, creator: Keypair, rentPayer = sponsor.publicKey, creatorUsdc: PublicKey | null = null) =>
    program.methods.closeGroup().accountsPartial({ creator: creator.publicKey, group: g, usdcMint: mint, creatorUsdc, rentPayer }).signers([creator]).rpc();

  /** A group of n where everyone has agreed and round 1 is open. */
  const running = async (n: number, period = 3600) => {
    const people = await Promise.all(Array.from({ length: n }, person));
    const g = await create(people[0], period);
    for (const p of people.slice(1)) await join(g, p);
    await order(g, people[0], people.map((_, i) => i));
    const { version } = await fetch(g);
    await Promise.all(people.map((p) => agree(g, p, version)));
    return { g, people };
  };

  before(async () => { mint = await createMint(connection, sponsor, sponsor.publicKey, null, 6); });

  it("runs a whole group: everyone pays in, everyone gets one full pot, and nobody needs SOL", async () => {
    const { g, people } = await running(3);
    for (let r = 0; r < 3; r++) {
      await Promise.all(people.map((p) => contribute(g, p, r)));
      expect(await usdc(g)).to.eq(3 * C);
      const before = await usdc(people[r].publicKey);
      await payOut(g, people[(r + 1) % 3], r, people[r].publicKey); // any member can press the button
      expect(await usdc(people[r].publicKey)).to.eq(before + 3 * C);
      expect(await usdc(g)).to.eq(0);
    }
    expect((await fetch(g)).status).to.have.property("finished");
    for (const p of people) {
      expect(await usdc(p.publicKey)).to.eq(START);
      expect(await connection.getBalance(p.publicKey)).to.eq(0);
    }
    await close(g, people[0]);
    expect(await connection.getAccountInfo(g, "confirmed")).to.eq(null);
    expect(await connection.getAccountInfo(ata(g), "confirmed")).to.eq(null);
  });

  it("starts only when every member has agreed to the same terms", async () => {
    const [a, b, c] = await Promise.all([person(), person(), person()]);
    const g = await create(a);
    await fails(order(g, a, [0]), /WrongStage/); // one person is not a group
    await join(g, b);
    await fails(join(g, b), /AlreadyMember/);
    await fails(agree(g, a, 0), /WrongStage/); // no order yet
    await fails(order(g, b, [1, 0]), /NotCreator/);
    for (const bad of [[0], [0, 0], [0, 2], [0, 1, 2]]) await fails(order(g, a, bad), /BadOrder/);
    await order(g, a, [1, 0]);
    let s = await fetch(g);
    expect(s.members.map((m) => m.wallet.toBase58())).to.deep.eq([b, a].map((k) => k.publicKey.toBase58()));
    await agree(g, a, s.version);
    // The order changes after a agreed: their agreement is gone, and b can't agree to the old order.
    await order(g, a, [1, 0]);
    await fails(agree(g, b, s.version), /TermsChanged/);
    s = await fetch(g);
    expect(s.members.some((m) => m.agreed)).to.eq(false);
    // Same when somebody new joins.
    await agree(g, a, s.version);
    await join(g, c);
    s = await fetch(g);
    expect(s.status).to.have.property("open");
    await order(g, a, [0, 1, 2]);
    s = await fetch(g);
    const outsider = await person();
    await fails(agree(g, outsider, s.version), /NotMember/);
    await fails(contribute(g, a, 0), /WrongStage/); // no money before everyone agrees
    await agree(g, a, s.version);
    await agree(g, b, s.version);
    expect((await fetch(g)).status).to.have.property("agreeing");
    await agree(g, c, s.version);
    expect((await fetch(g)).status).to.have.property("running");
    await fails(join(g, outsider), /WrongStage/);
  });

  it("before the start, members can leave and only the creator can remove someone", async () => {
    const [a, b, c] = await Promise.all([person(), person(), person()]);
    const g = await create(a);
    await join(g, b);
    await join(g, c);
    const remove = (by: Keypair, who: PublicKey) => program.methods.removeMember(who).accountsPartial(act(g, by)).signers([by]).rpc();
    await fails(remove(b, c.publicKey), /NotCreator/);
    await fails(remove(a, a.publicKey), /WrongStage/);
    await remove(b, b.publicKey);
    await remove(a, c.publicKey);
    expect((await fetch(g)).members.length).to.eq(1);
    const deposits = (await connection.getBalance(g)) + (await connection.getBalance(ata(g)));
    await fails(close(g, b), /ConstraintHasOne/);
    await fails(close(g, a, a.publicKey), /ConstraintHasOne/); // the sponsor's deposit goes back to the sponsor
    await mintTo(connection, sponsor, mint, ata(g), sponsor, 7); // stray money must not block closing
    const before = await connection.getBalance(sponsor.publicKey, "confirmed");
    await close(g, a, sponsor.publicKey, ata(a.publicKey));
    expect(await usdc(a.publicKey)).to.eq(START + 7);
    expect(await connection.getBalance(sponsor.publicKey, "confirmed")).to.be.greaterThan(before + deposits - 20_000);
  });

  it("holds 12 members and no more", async () => {
    const { g, people } = await running(12);
    await Promise.all(people.map((p) => contribute(g, p, 0)));
    // Closing your own USDC account must not hold up the group: it is opened again when the pot is sent.
    const [first, second] = people;
    await transfer(connection, sponsor, ata(first.publicKey), ata(second.publicKey), first, START - C);
    await closeAccount(connection, sponsor, ata(first.publicKey), sponsor.publicKey, first);
    await payOut(g, people[5], 0, first.publicKey);
    expect(await usdc(first.publicKey)).to.eq(12 * C);
    const full = await create(people[0]);
    for (const p of people.slice(1)) await join(full, p);
    await fails(join(full, await person()), /Full/);
  });

  it("attack: nobody can take the pot out of turn, early, twice, or from outside", async () => {
    const { g, people: [a, b, c] } = await running(3);
    const thief = await person();
    await contribute(g, a, 0);
    await contribute(g, b, 0);
    await fails(contribute(g, b, 0), /AlreadyPaid/);
    await fails(contribute(g, b, 1), /WrongStage/);
    await fails(payOut(g, a, 0, a.publicKey), /PotMustWait/);
    await fails(takeBack(g, a), /CannotTakeBack/);
    await fails(close(g, a), /WrongStage/); // the creator can't close it with money inside
    await fails(contribute(g, thief, 0), /NotMember/);
    await contribute(g, c, 0);
    await fails(payOut(g, a, 0, b.publicKey), /NotTheirTurn/);
    await fails(payOut(g, a, 0, thief.publicKey), /NotTheirTurn/);
    await fails(payOut(g, thief, 0, a.publicKey), /NotMember/);
    // The right person's name with the thief's account.
    await fails(
      program.methods.payOut(0).accountsPartial({ ...act(g, a), payer: sponsor.publicKey, usdcMint: mint, receiver: a.publicKey, receiverUsdc: ata(thief.publicKey) }).signers([a]).rpc(),
      /ConstraintTokenOwner|ConstraintAssociated|AccountNotAssociated/
    );
    await payOut(g, a, 0, a.publicKey);
    await fails(payOut(g, a, 0, a.publicKey), /WrongStage/);
    await fails(payOut(g, a, 1, b.publicKey), /PotMustWait/);
    await fails(program.methods.removeMember(b.publicKey).accountsPartial(act(g, a)).signers([a]).rpc(), /WrongStage/);
    await fails(order(g, a, [0, 1, 2]), /WrongStage/);
    expect(await usdc(thief.publicKey)).to.eq(START);
  });

  it("attack: fake USDC, someone else's account, a missing signature, and another group's pot", async () => {
    const { g, people: [a, b] } = await running(2);
    const { g: other, people: [x] } = await running(2);
    const fake = await createMint(connection, sponsor, sponsor.publicKey, null, 6);
    const fakeAta = await createAssociatedTokenAccount(connection, sponsor, fake, a.publicKey);
    await mintTo(connection, sponsor, fake, fakeAta, sponsor, START);
    await fails(program.methods.contribute(0).accountsPartial({ ...act(g, a), usdcMint: fake, memberUsdc: fakeAta }).signers([a]).rpc(), /ConstraintHasOne|AccountNotInitialized/);
    await fails(contribute(g, a, 0, b.publicKey), /ConstraintTokenOwner/);
    await contribute(other, x, 0);
    await fails(
      program.methods.contribute(0).accountsPartial({ ...act(g, a), usdcMint: mint, pot: ata(other), memberUsdc: ata(a.publicKey) }).signers([a]).rpc(),
      /ConstraintTokenOwner|ConstraintAssociated|AccountNotAssociated/
    );
    const ix = await program.methods.contribute(0).accountsPartial({ ...act(g, a), usdcMint: mint, memberUsdc: ata(a.publicKey) }).instruction();
    ix.keys.find((k) => k.pubkey.equals(a.publicKey))!.isSigner = false;
    await fails(provider.sendAndConfirm(new Transaction().add(ix)), /AccountNotSigner/);
    expect(await usdc(g)).to.eq(0);
  });

  it("refuses bad terms", async () => {
    const a = await person();
    await fails(create(a, 1), /BadTerms/);
    await fails(create(a, 32 * 86_400), /BadTerms/);
    await fails(create(a, 3600, 0), /BadTerms/);
  });

  it("late payers: lose their place, pay the person who was short, then get their own turn", async () => {
    const { g, people: [a, b, c] } = await running(3, 5);
    // It is a's turn, but only b and c have paid when the round is due.
    await contribute(g, b, 0);
    await contribute(g, c, 0);
    await fails(payLate(g, a, 0, b.publicKey), /WrongStage/); // the round is still open
    await until((await fetch(g)).dueAt.toNumber());
    await fails(payOut(g, a, 0, a.publicKey), /NotTheirTurn/);
    await payOut(g, c, 0, b.publicKey);
    let s = await fetch(g);
    expect(s.members.map((m) => m.wallet.toBase58())).to.deep.eq([b, a, c].map((k) => k.publicKey.toBase58()));
    expect(await usdc(b.publicKey)).to.eq(START - C + 2 * C);
    // a pays the missing round straight to b, and to nobody else.
    await fails(payLate(g, a, 0, c.publicKey), /NotTheirTurn/);
    await fails(payLate(g, c, 0, b.publicKey), /NothingOwed/);
    await payLate(g, a, 0, b.publicKey);
    expect(await usdc(b.publicKey)).to.eq(START + 2 * C);
    expect(await usdc(g)).to.eq(0);
    await fails(payLate(g, a, 0, b.publicKey), /NothingOwed/);
    // Now a is up to date and gets round 2.
    for (const p of [a, b, c]) await contribute(g, p, 1);
    await payOut(g, a, 1, a.publicKey);
    // The last round pays out without b, so the group can't be closed until b settles.
    await contribute(g, c, 2);
    await contribute(g, a, 2);
    await until((await fetch(g)).dueAt.toNumber());
    await payOut(g, a, 2, c.publicKey);
    s = await fetch(g);
    expect(s.status).to.have.property("finished");
    await fails(close(g, a), /StillOwed/);
    await payLate(g, b, 2, c.publicKey);
    for (const p of [a, b, c]) expect(await usdc(p.publicKey)).to.eq(START);
    await close(g, a);
  });

  it("if the last person vanishes, the others take their own money back and no more", async () => {
    const { g, people: [a, b] } = await running(2, 5);
    await contribute(g, a, 0);
    await until((await fetch(g)).dueAt.toNumber());
    await payOut(g, a, 0, a.publicKey); // b never pays anything
    await contribute(g, a, 1);
    const due = (await fetch(g)).dueAt.toNumber();
    await until(due);
    await fails(payOut(g, a, 1, b.publicKey), /PotMustWait/);
    await fails(takeBack(g, a), /CannotTakeBack/); // b still has one more period to catch up
    await until(due + 5);
    await fails(takeBack(g, b), /CannotTakeBack/);
    await takeBack(g, a);
    await fails(takeBack(g, a), /CannotTakeBack/);
    expect(await usdc(a.publicKey)).to.eq(START);
    expect(await usdc(g)).to.eq(0);
  });
});
