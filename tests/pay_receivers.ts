import * as anchor from "@coral-xyz/anchor";
import { Program, BN } from "@coral-xyz/anchor";
import {
  Keypair,
  LAMPORTS_PER_SOL,
  PublicKey,
  SystemProgram,
  Transaction,
} from "@solana/web3.js";
import { assert, expect } from "chai";
import { PayReceivers } from "../target/types/pay_receivers";

describe("pay_receivers: spender pays receivers", () => {
  // Use "confirmed" everywhere. AnchorProvider.env() defaults to "processed", which on a
  // busy local validator can hand out blockhashes or reads from a fork that never confirms.
  const envProvider = anchor.AnchorProvider.env();
  const provider = new anchor.AnchorProvider(
    new anchor.web3.Connection(envProvider.connection.rpcEndpoint, "confirmed"),
    envProvider.wallet,
    { commitment: "confirmed", preflightCommitment: "confirmed" }
  );
  anchor.setProvider(provider);
  const program = anchor.workspace.PayReceivers as Program<PayReceivers>;
  const connection = provider.connection;

  const sol = (n: number) => Math.round(n * LAMPORTS_PER_SOL);

  // Funds a fresh keypair from the provider wallet (works on localnet and devnet,
  // and avoids devnet faucet rate limits).
  async function funded(amountSol: number): Promise<Keypair> {
    const kp = Keypair.generate();
    const tx = new Transaction().add(
      SystemProgram.transfer({
        fromPubkey: provider.wallet.publicKey,
        toPubkey: kp.publicKey,
        lamports: sol(amountSol),
      })
    );
    // Retry once or twice if the local validator has just rotated its blockhash.
    for (let attempt = 1; ; attempt++) {
      try {
        await provider.sendAndConfirm(tx, [], { commitment: "confirmed" });
        return kp;
      } catch (e) {
        if (attempt >= 3 || !String(e).includes("Blockhash not found")) throw e;
        await new Promise((r) => setTimeout(r, 500));
      }
    }
  }

  const balance = (pk: PublicKey) => connection.getBalance(pk, "confirmed");

  const asReceivers = (pks: PublicKey[]) =>
    pks.map((pubkey) => ({ pubkey, isSigner: false, isWritable: true }));

  function payIx(spender: PublicKey, receivers: PublicKey[], amounts: number[]) {
    return program.methods
      .pay(amounts.map((a) => new BN(a)))
      .accounts({ spender })
      .remainingAccounts(asReceivers(receivers));
  }

  async function txFee(sig: string): Promise<number> {
    const tx = await connection.getTransaction(sig, {
      commitment: "confirmed",
      maxSupportedTransactionVersion: 0,
    });
    return tx!.meta!.fee;
  }

  async function expectAnchorError(p: Promise<unknown>, code: string) {
    try {
      await p;
    } catch (e: any) {
      const actual = e?.error?.errorCode?.code;
      if (actual) {
        expect(actual).to.equal(code);
      } else {
        expect(String(e)).to.include(code);
      }
      return;
    }
    assert.fail(`expected error ${code}, but the transaction succeeded`);
  }

  // Each receiver gets at least the rent-exempt minimum (~0.00089 SOL),
  // so brand-new receiver accounts can be created by the transfer.

  it("happy path: pays a single receiver", async () => {
    const spender = await funded(1);
    const receiver = Keypair.generate().publicKey;
    const amount = sol(0.1);

    const sBefore = await balance(spender.publicKey);
    const sig = await payIx(spender.publicKey, [receiver], [amount])
      .signers([spender])
      .rpc({ commitment: "confirmed" });

    // The provider wallet pays the fee, so the spender drops by exactly `amount`.
    expect(await balance(receiver)).to.equal(amount);
    expect(await balance(spender.publicKey)).to.equal(sBefore - amount);
    expect(await txFee(sig)).to.be.greaterThan(0);
  });

  it("happy path: pays several receivers different amounts", async () => {
    const spender = await funded(1);
    const receivers = [0, 1, 2].map(() => Keypair.generate().publicKey);
    const amounts = [sol(0.01), sol(0.02), sol(0.03)];

    await payIx(spender.publicKey, receivers, amounts)
      .signers([spender])
      .rpc({ commitment: "confirmed" });

    for (let i = 0; i < receivers.length; i++) {
      expect(await balance(receivers[i])).to.equal(amounts[i]);
    }
  });

  it("balance conservation: total lamports only drop by the fee", async () => {
    // The spender pays its own fee here, so everything is inside one ledger.
    const spender = await funded(1);
    const receivers = [0, 1, 2, 3].map(() => Keypair.generate().publicKey);
    const amounts = [sol(0.05), sol(0.01), sol(0.2), sol(0.003)];
    const total = amounts.reduce((a, b) => a + b, 0);

    const all = [spender.publicKey, ...receivers];
    const before = await Promise.all(all.map(balance));

    const tx = await payIx(spender.publicKey, receivers, amounts).transaction();
    tx.feePayer = spender.publicKey;
    const sig = await anchor.web3.sendAndConfirmTransaction(connection, tx, [spender], {
      commitment: "confirmed",
    });
    const fee = await txFee(sig);
    const after = await Promise.all(all.map(balance));

    const sum = (xs: number[]) => xs.reduce((a, b) => a + b, 0);
    // Spender lost exactly what receivers gained, plus the fee.
    expect(before[0] - after[0]).to.equal(total + fee);
    expect(sum(after.slice(1)) - sum(before.slice(1))).to.equal(total);
    // No lamports created or lost apart from the fee.
    expect(sum(before) - sum(after)).to.equal(fee);
  });

  it("insufficient funds: rejects and moves nothing", async () => {
    const spender = await funded(0.05);
    const receivers = [Keypair.generate().publicKey, Keypair.generate().publicKey];
    const sBefore = await balance(spender.publicKey);

    await expectAnchorError(
      payIx(spender.publicKey, receivers, [sol(0.5), sol(0.5)])
        .signers([spender])
        .rpc({ commitment: "confirmed" }),
      "InsufficientFunds"
    );

    expect(await balance(spender.publicKey)).to.equal(sBefore);
    for (const r of receivers) expect(await balance(r)).to.equal(0);
  });

  it("wrong signer: an attacker cannot spend someone else's lamports", async () => {
    const victim = await funded(1);
    const attacker = await funded(0.1);
    const receiver = attacker.publicKey;
    const victimBefore = await balance(victim.publicKey);

    // Build a tx that names the victim as spender but is only signed by the attacker,
    // and send it raw so the validator (not the client) has to reject it.
    const tx = await payIx(victim.publicKey, [receiver], [sol(0.5)]).transaction();
    tx.feePayer = attacker.publicKey;
    tx.recentBlockhash = (await connection.getLatestBlockhash()).blockhash;
    tx.partialSign(attacker);
    const raw = tx.serialize({ requireAllSignatures: false, verifySignatures: false });

    let rejected = false;
    try {
      const sig = await connection.sendRawTransaction(raw);
      await connection.confirmTransaction(sig, "confirmed");
    } catch {
      rejected = true;
    }
    assert.isTrue(rejected, "transaction without the spender's signature must fail");
    expect(await balance(victim.publicKey)).to.equal(victimBefore);
  });

  it("rejects mismatched amounts and receivers", async () => {
    const spender = await funded(0.5);
    await expectAnchorError(
      payIx(spender.publicKey, [Keypair.generate().publicKey], [sol(0.01), sol(0.01)])
        .signers([spender])
        .rpc(),
      "LengthMismatch"
    );
  });

  it("rejects a zero amount", async () => {
    const spender = await funded(0.5);
    await expectAnchorError(
      payIx(spender.publicKey, [Keypair.generate().publicKey], [0])
        .signers([spender])
        .rpc(),
      "ZeroAmount"
    );
  });

  it("rejects paying yourself", async () => {
    const spender = await funded(0.5);
    await expectAnchorError(
      payIx(spender.publicKey, [spender.publicKey], [sol(0.01)])
        .signers([spender])
        .rpc(),
      "SelfPayment"
    );
  });
});
