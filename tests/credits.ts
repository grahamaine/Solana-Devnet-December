import * as anchor from "@coral-xyz/anchor";
import { BN, Program } from "@coral-xyz/anchor";
import {
  TOKEN_2022_PROGRAM_ID,
  TOKEN_PROGRAM_ID,
  createAssociatedTokenAccount,
  createMint,
  getAccount,
  getAssociatedTokenAddressSync,
  mintTo,
  transferChecked,
} from "@solana/spl-token";
import { Keypair, LAMPORTS_PER_SOL, PublicKey } from "@solana/web3.js";
import { expect } from "chai";
import { Credits } from "../target/types/credits";
import { createCreditMint, findConfig, findMintAuthority } from "../scripts/lib";
import { verifyPurchase } from "../app/verifyPurchase";

describe("credits (week 3)", () => {
  // Use "confirmed" everywhere. AnchorProvider.env() defaults to "processed", which on a
  // busy local validator can hand out blockhashes or reads from a fork that never confirms.
  const envProvider = anchor.AnchorProvider.env();
  const provider = new anchor.AnchorProvider(
    new anchor.web3.Connection(envProvider.connection.rpcEndpoint, "confirmed"),
    envProvider.wallet,
    { commitment: "confirmed", preflightCommitment: "confirmed" }
  );
  anchor.setProvider(provider);
  const program = anchor.workspace.Credits as Program<Credits>;
  const connection = provider.connection;
  const admin = (provider.wallet as anchor.Wallet).payer;
  const buyer = Keypair.generate();

  const config = findConfig(program.programId);
  let usdcMint: PublicKey;
  let creditMint: PublicKey;
  let treasury: PublicKey;
  let buyerUsdc: PublicKey;
  let buyerCredits: PublicKey;
  let buySig: string;

  const buyAccounts = () => ({
    payer: buyer.publicKey,
    buyer: buyer.publicKey,
    usdcMint,
    creditMint,
    buyerUsdc,
    treasury,
    buyerCredits,
    usdcTokenProgram: TOKEN_PROGRAM_ID,
    creditTokenProgram: TOKEN_2022_PROGRAM_ID,
  });

  before(async () => {
    await connection.confirmTransaction(
      await connection.requestAirdrop(buyer.publicKey, 2 * LAMPORTS_PER_SOL),
      "confirmed"
    );
    // Stand-in for USDC on localnet: classic SPL Token, 6 decimals.
    usdcMint = await createMint(connection, admin, admin.publicKey, null, 6);
    buyerUsdc = await createAssociatedTokenAccount(connection, admin, usdcMint, buyer.publicKey);
    await mintTo(connection, admin, usdcMint, buyerUsdc, admin, 10_000_000); // 10 USDC

    ({ mint: creditMint } = await createCreditMint(connection, admin, program.programId, {
      name: "Test Credits",
      symbol: "TCRED",
      uri: "https://example.com/credit.json",
    }));
    treasury = getAssociatedTokenAddressSync(usdcMint, config, true, TOKEN_PROGRAM_ID);
    buyerCredits = getAssociatedTokenAddressSync(creditMint, buyer.publicKey, false, TOKEN_2022_PROGRAM_ID);
  });

  it("rejects a credit mint whose authority is a person, not the PDA", async () => {
    const humanMint = await createMint(connection, admin, admin.publicKey, null, 0, undefined, undefined, TOKEN_2022_PROGRAM_ID);
    try {
      await program.methods
        .initialize(new BN(100))
        .accountsPartial({
          admin: admin.publicKey,
          usdcMint,
          creditMint: humanMint,
          treasury,
          usdcTokenProgram: TOKEN_PROGRAM_ID,
          creditTokenProgram: TOKEN_2022_PROGRAM_ID,
        })
        .rpc();
      expect.fail("should have thrown");
    } catch (e: any) {
      expect(String(e)).to.match(/WrongMintAuthority/);
    }
  });

  it("initializes with the PDA-controlled, non-transferable mint", async () => {
    await program.methods
      .initialize(new BN(100)) // 100 credits per USDC
      .accountsPartial({
        admin: admin.publicKey,
        usdcMint,
        creditMint,
        treasury,
        usdcTokenProgram: TOKEN_PROGRAM_ID,
        creditTokenProgram: TOKEN_2022_PROGRAM_ID,
      })
      .rpc();
    const cfg = await program.account.config.fetch(config);
    expect(cfg.creditMint.toBase58()).to.eq(creditMint.toBase58());
    expect(cfg.creditsPerUsdc.toNumber()).to.eq(100);
  });

  it("buy_credits: takes USDC and mints credits in one transaction", async () => {
    buySig = await program.methods
      .buyCredits(new BN(1_500_000), new BN(150)) // 1.5 USDC -> 150 credits
      .accountsPartial(buyAccounts())
      .signers([buyer])
      .rpc({ commitment: "confirmed" });
    expect((await getAccount(connection, treasury, "confirmed")).amount).to.eq(1_500_000n);
    expect((await getAccount(connection, buyerCredits, "confirmed", TOKEN_2022_PROGRAM_ID)).amount).to.eq(150n);
    expect((await getAccount(connection, buyerUsdc, "confirmed")).amount).to.eq(8_500_000n);
  });

  it("server verifier accepts the real purchase and rejects a replay / wrong buyer", async () => {
    const used = new Set<string>();
    const params = {
      connection,
      idl: program.idl as anchor.Idl,
      programId: program.programId,
      signature: buySig,
      expected: { buyer: buyer.publicKey, treasury, usdcMint, creditMint },
      alreadyUsed: (s: string) => used.has(s),
    };
    const ok = await verifyPurchase(params);
    expect(ok.creditsMinted).to.eq(150n);
    expect(ok.usdcAmount).to.eq(1_500_000n);
    used.add(buySig);

    await verifyPurchase(params).then(
      () => expect.fail("replay accepted"),
      (e) => expect(e.message).to.match(/already redeemed/)
    );
    await verifyPurchase({ ...params, alreadyUsed: () => false, expected: { ...params.expected, buyer: admin.publicKey } }).then(
      () => expect.fail("wrong buyer accepted"),
      (e) => expect(e.message).to.match(/buyer does not match/)
    );
  });

  it("enforces min_credits_out (slippage guard)", async () => {
    try {
      await program.methods.buyCredits(new BN(1_000_000), new BN(101)).accountsPartial(buyAccounts()).signers([buyer]).rpc();
      expect.fail("should have thrown");
    } catch (e: any) {
      expect(String(e)).to.match(/SlippageExceeded/);
    }
  });

  it("rejects a fake 'USDC' mint", async () => {
    const fake = await createMint(connection, buyer, buyer.publicKey, null, 6);
    const fakeAta = await createAssociatedTokenAccount(connection, buyer, fake, buyer.publicKey);
    await mintTo(connection, buyer, fake, fakeAta, buyer, 1_000_000_000);
    try {
      await program.methods
        .buyCredits(new BN(1_000_000), new BN(1))
        .accountsPartial({ ...buyAccounts(), usdcMint: fake, buyerUsdc: fakeAta })
        .signers([buyer])
        .rpc();
      expect.fail("should have thrown");
    } catch (e: any) {
      expect(String(e)).to.match(/ConstraintHasOne|has one|2001/i);
    }
  });

  it("attack: the attacker's own account as the treasury", async () => {
    // Owned by the attacker (here: the buyer paying themselves), right mint.
    const attacker = Keypair.generate();
    const attackerUsdc = await createAssociatedTokenAccount(connection, admin, usdcMint, attacker.publicKey);
    const before = (await getAccount(connection, buyerCredits, "confirmed", TOKEN_2022_PROGRAM_ID)).amount;
    try {
      await program.methods
        .buyCredits(new BN(1_000_000), new BN(1))
        .accountsPartial({ ...buyAccounts(), treasury: attackerUsdc })
        .signers([buyer])
        .rpc();
      expect.fail("should have thrown");
    } catch (e: any) {
      expect(String(e)).to.match(/ConstraintHasOne|has one|2001/i);
    }
    expect((await getAccount(connection, attackerUsdc, "confirmed")).amount).to.eq(0n);
    expect((await getAccount(connection, buyerCredits, "confirmed", TOKEN_2022_PROGRAM_ID)).amount).to.eq(before);
  });

  it("attack: buying more than the wallet can pay for adds no credits", async () => {
    const usdcBefore = (await getAccount(connection, buyerUsdc, "confirmed")).amount;
    const creditsBefore = (await getAccount(connection, buyerCredits, "confirmed", TOKEN_2022_PROGRAM_ID)).amount;
    try {
      await program.methods.buyCredits(new BN(1_000_000_000), new BN(1)).accountsPartial(buyAccounts()).signers([buyer]).rpc();
      expect.fail("should have thrown");
    } catch (e: any) {
      expect(String(e) + JSON.stringify(e.logs ?? [])).to.match(/insufficient funds|0x1\b/i);
    }
    expect((await getAccount(connection, buyerUsdc, "confirmed")).amount).to.eq(usdcBefore);
    expect((await getAccount(connection, buyerCredits, "confirmed", TOKEN_2022_PROGRAM_ID)).amount).to.eq(creditsBefore);
  });

  it("a sponsor can pay rent and fees for a buyer who has never held SOL", async () => {
    const newcomer = Keypair.generate();
    const newcomerUsdc = await createAssociatedTokenAccount(connection, admin, usdcMint, newcomer.publicKey);
    await mintTo(connection, admin, usdcMint, newcomerUsdc, admin, 1_000_000);
    const newcomerCredits = getAssociatedTokenAddressSync(creditMint, newcomer.publicKey, false, TOKEN_2022_PROGRAM_ID);
    await program.methods
      .buyCredits(new BN(1_000_000), new BN(100))
      .accountsPartial({
        ...buyAccounts(),
        payer: admin.publicKey, // the provider wallet is also the fee payer
        buyer: newcomer.publicKey,
        buyerUsdc: newcomerUsdc,
        buyerCredits: newcomerCredits,
      })
      .signers([newcomer])
      .rpc();
    expect((await getAccount(connection, newcomerCredits, "confirmed", TOKEN_2022_PROGRAM_ID)).amount).to.eq(100n);
    expect(await connection.getBalance(newcomer.publicKey, "confirmed")).to.eq(0);
  });

  it("attack: a sponsor cannot spend the buyer's USDC without the buyer's signature", async () => {
    const ix = await program.methods
      .buyCredits(new BN(1_000_000), new BN(1))
      .accountsPartial({ ...buyAccounts(), payer: admin.publicKey })
      .instruction();
    ix.keys.find((k) => k.pubkey.equals(buyer.publicKey))!.isSigner = false;
    try {
      await provider.sendAndConfirm(new anchor.web3.Transaction().add(ix));
      expect.fail("should have thrown");
    } catch (e: any) {
      expect(String(e) + JSON.stringify(e.logs ?? [])).to.match(/AccountNotSigner|0xbc2|3010/);
    }
  });

  it("credits cannot be transferred between wallets (Token-2022 NonTransferable)", async () => {
    const friend = Keypair.generate();
    const friendAta = await createAssociatedTokenAccount(connection, admin, creditMint, friend.publicKey, undefined, TOKEN_2022_PROGRAM_ID);
    try {
      await transferChecked(connection, buyer, buyerCredits, creditMint, friendAta, buyer, 10, 0, [], undefined, TOKEN_2022_PROGRAM_ID);
      expect.fail("transfer should have failed");
    } catch (e: any) {
      expect(String(e)).to.not.match(/transfer should have failed/);
    }
  });

  it("spend_credits burns from the owner's balance", async () => {
    await program.methods
      .spendCredits(new BN(30), Array.from(Buffer.alloc(32, 1)))
      .accountsPartial({ owner: buyer.publicKey, creditMint, ownerCredits: buyerCredits, creditTokenProgram: TOKEN_2022_PROGRAM_ID })
      .signers([buyer])
      .rpc();
    expect((await getAccount(connection, buyerCredits, "confirmed", TOKEN_2022_PROGRAM_ID)).amount).to.eq(120n);
  });

  it("pause blocks purchases; admin can withdraw USDC", async () => {
    await program.methods.updateConfig(null, true).accountsPartial({ admin: admin.publicKey }).rpc();
    try {
      await program.methods.buyCredits(new BN(1_000_000), new BN(1)).accountsPartial(buyAccounts()).signers([buyer]).rpc();
      expect.fail("should have thrown");
    } catch (e: any) {
      expect(String(e)).to.match(/Paused/);
    }
    await program.methods.updateConfig(null, false).accountsPartial({ admin: admin.publicKey }).rpc();

    await program.methods
      .withdraw(new BN(500_000))
      .accountsPartial({ admin: admin.publicKey, usdcMint, treasury, usdcTokenProgram: TOKEN_PROGRAM_ID })
      .rpc();
    expect((await getAccount(connection, treasury)).amount).to.eq(2_000_000n); // 1.5 + 1.0 sponsored - 0.5
  });

  it("the mint authority is the program PDA, and nobody else can mint", async () => {
    const { getMint } = await import("@solana/spl-token");
    const mint = await getMint(connection, creditMint, "confirmed", TOKEN_2022_PROGRAM_ID);
    expect(mint.mintAuthority?.toBase58()).to.eq(findMintAuthority(program.programId).toBase58());
    expect(mint.freezeAuthority).to.be.null;
  });
});
