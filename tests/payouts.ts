import * as anchor from "@coral-xyz/anchor";
import { BN, Program } from "@coral-xyz/anchor";
import {
  AccountMeta,
  Keypair,
  LAMPORTS_PER_SOL,
  PublicKey,
  Transaction,
} from "@solana/web3.js";
import { expect } from "chai";
import { Payouts } from "../target/types/payouts";

const SOL = LAMPORTS_PER_SOL;

describe("payouts: spender pays receivers", () => {
  // Wait for "confirmed" on every send so balance reads below see the result.
  const env = anchor.AnchorProvider.env();
  const provider = new anchor.AnchorProvider(env.connection, env.wallet, {
    commitment: "confirmed",
    preflightCommitment: "confirmed",
  });
  anchor.setProvider(provider);
  const program = anchor.workspace.Payouts as Program<Payouts>;
  const connection = provider.connection;
  // The provider wallet pays transaction fees, so the spender's balance moves
  // by exactly the amounts paid. That makes conservation checks exact.
  const feePayer = (provider.wallet as anchor.Wallet).payer;

  const spender = Keypair.generate();
  const attacker = Keypair.generate();
  const receivers = [Keypair.generate(), Keypair.generate(), Keypair.generate()];

  const vaultOf = (owner: PublicKey) =>
    PublicKey.findProgramAddressSync([Buffer.from("vault"), owner.toBuffer()], program.programId)[0];
  const vault = vaultOf(spender.publicKey);

  const asReceivers = (keys: PublicKey[]): AccountMeta[] =>
    keys.map((pubkey) => ({ pubkey, isWritable: true, isSigner: false }));
  const lamports = (k: PublicKey) => connection.getBalance(k, "confirmed");
  const balances = (keys: PublicKey[]) => Promise.all(keys.map(lamports));
  const bn = (xs: number[]) => xs.map((x) => new BN(x));
  const sum = (xs: number[]) => xs.reduce((a, b) => a + b, 0);

  async function airdrop(to: PublicKey, amount: number) {
    const sig = await connection.requestAirdrop(to, amount);
    const latest = await connection.getLatestBlockhash();
    await connection.confirmTransaction({ signature: sig, ...latest }, "confirmed");
  }

  async function expectError(p: Promise<unknown>, pattern: RegExp) {
    try {
      await p;
    } catch (e: any) {
      const text = String(e) + "\n" + (e.logs ?? []).join("\n");
      expect(text).to.match(pattern);
      return;
    }
    expect.fail(`expected an error matching ${pattern}`);
  }

  before(async () => {
    await airdrop(spender.publicKey, 2 * SOL);
    await airdrop(attacker.publicKey, 1 * SOL);
  });

  describe("pay_receivers (wallet to receivers, System Program CPI)", () => {
    it("pays one receiver", async () => {
      const r = receivers[0].publicKey;
      const [s0, r0] = await balances([spender.publicKey, r]);

      await program.methods
        .payReceivers(bn([0.1 * SOL]))
        .accounts({ spender: spender.publicKey })
        .remainingAccounts(asReceivers([r]))
        .signers([spender])
        .rpc();

      const [s1, r1] = await balances([spender.publicKey, r]);
      expect(r1 - r0).to.eq(0.1 * SOL);
      expect(s0 - s1).to.eq(0.1 * SOL);
    });

    it("pays several receivers and conserves every lamport", async () => {
      const keys = receivers.map((k) => k.publicKey);
      const amounts = [0.05 * SOL, 0.02 * SOL, 0.13 * SOL];
      const before = await balances([spender.publicKey, ...keys]);

      await program.methods
        .payReceivers(bn(amounts))
        .accounts({ spender: spender.publicKey })
        .remainingAccounts(asReceivers(keys))
        .signers([spender])
        .rpc();

      const after = await balances([spender.publicKey, ...keys]);
      // Each receiver got exactly its amount...
      amounts.forEach((a, i) => expect(after[i + 1] - before[i + 1]).to.eq(a));
      // ...the spender lost exactly the total...
      expect(before[0] - after[0]).to.eq(sum(amounts));
      // ...so the sum over all parties is unchanged.
      expect(sum(after)).to.eq(sum(before));
    });

    it("fails with InsufficientFunds and moves nothing", async () => {
      const keys = receivers.slice(0, 2).map((k) => k.publicKey);
      const s = await lamports(spender.publicKey);
      const amounts = [s, 1]; // one lamport more than the spender has
      const before = await balances([spender.publicKey, ...keys]);

      await expectError(
        program.methods
          .payReceivers(bn(amounts))
          .accounts({ spender: spender.publicKey })
          .remainingAccounts(asReceivers(keys))
          .signers([spender])
          .rpc(),
        /InsufficientFunds/
      );

      expect(await balances([spender.publicKey, ...keys])).to.deep.eq(before);
    });

    it("rejects a spender who did not sign (wrong signer)", async () => {
      // The attacker builds the instruction naming the victim as spender,
      // then strips the signer flag so the transaction can be sent without
      // the victim's key. The program must refuse it.
      const ix = await program.methods
        .payReceivers(bn([0.1 * SOL]))
        .accounts({ spender: spender.publicKey })
        .remainingAccounts(asReceivers([attacker.publicKey]))
        .instruction();
      ix.keys.forEach((k) => {
        if (k.pubkey.equals(spender.publicKey)) k.isSigner = false;
      });
      const before = await balances([spender.publicKey]);

      await expectError(
        provider.sendAndConfirm(new Transaction().add(ix), []),
        /AccountNotSigner|signature/i
      );

      expect(await balances([spender.publicKey])).to.deep.eq(before);
    });

    it("rejects bad input: count mismatch, zero amount, too many receivers", async () => {
      const r = receivers[0].publicKey;
      const call = (amounts: number[], keys: PublicKey[]) =>
        program.methods
          .payReceivers(bn(amounts))
          .accounts({ spender: spender.publicKey })
          .remainingAccounts(asReceivers(keys))
          .signers([spender])
          .rpc();

      await expectError(call([1_000_000, 1_000_000], [r]), /ReceiverCountMismatch/);
      await expectError(call([0], [r]), /ZeroAmount/);
      await expectError(call([], []), /NoReceivers/);
      const eleven = Array.from({ length: 11 }, () => Keypair.generate().publicKey);
      await expectError(call(eleven.map(() => 1_000_000), eleven), /TooManyReceivers/);
    });
  });

  describe("PDA vault (tip-jar style)", () => {
    it("opens a vault and takes deposits from anyone", async () => {
      await program.methods.openVault().accounts({ owner: spender.publicKey }).signers([spender]).rpc();

      const v0 = await lamports(vault);
      // The owner and a stranger both deposit.
      await program.methods
        .deposit(new BN(0.3 * SOL))
        .accountsPartial({ depositor: spender.publicKey, vault })
        .signers([spender])
        .rpc();
      await program.methods
        .deposit(new BN(0.2 * SOL))
        .accountsPartial({ depositor: attacker.publicKey, vault })
        .signers([attacker])
        .rpc();

      expect((await lamports(vault)) - v0).to.eq(0.5 * SOL);
      const state = await program.account.vault.fetch(vault);
      expect(state.owner.toBase58()).to.eq(spender.publicKey.toBase58());
      expect(state.totalDeposited.toNumber()).to.eq(0.5 * SOL);
    });

    it("owner pays receivers from the vault, balances conserved", async () => {
      const keys = receivers.map((k) => k.publicKey);
      const amounts = [0.1 * SOL, 0.15 * SOL, 0.05 * SOL];
      const before = await balances([vault, ...keys]);

      await program.methods
        .payout(bn(amounts))
        .accounts({ owner: spender.publicKey })
        .remainingAccounts(asReceivers(keys))
        .signers([spender])
        .rpc();

      const after = await balances([vault, ...keys]);
      amounts.forEach((a, i) => expect(after[i + 1] - before[i + 1]).to.eq(a));
      expect(before[0] - after[0]).to.eq(sum(amounts));
      expect(sum(after)).to.eq(sum(before));
      expect((await program.account.vault.fetch(vault)).totalPaidOut.toNumber()).to.eq(sum(amounts));
    });

    it("cannot pay out the rent-exempt reserve (InsufficientFunds)", async () => {
      const info = await connection.getAccountInfo(vault, "confirmed");
      const rent = await connection.getMinimumBalanceForRentExemption(info!.data.length);
      const spendable = info!.lamports - rent;
      const r = receivers[0].publicKey;
      const before = await balances([vault, r]);

      await expectError(
        program.methods
          .payout(bn([spendable + 1]))
          .accounts({ owner: spender.publicKey })
          .remainingAccounts(asReceivers([r]))
          .signers([spender])
          .rpc(),
        /InsufficientFunds/
      );
      expect(await balances([vault, r])).to.deep.eq(before);

      // Exactly the spendable amount is fine: the vault stays rent-exempt.
      await program.methods
        .payout(bn([spendable]))
        .accounts({ owner: spender.publicKey })
        .remainingAccounts(asReceivers([r]))
        .signers([spender])
        .rpc();
      expect(await lamports(vault)).to.eq(rent);
    });

    it("rejects a payout signed by someone other than the owner (wrong signer)", async () => {
      await program.methods
        .deposit(new BN(0.1 * SOL))
        .accountsPartial({ depositor: spender.publicKey, vault })
        .signers([spender])
        .rpc();
      const before = await balances([vault, attacker.publicKey]);

      // Attacker signs as "owner" and points at the victim's vault.
      await expectError(
        program.methods
          .payout(bn([0.05 * SOL]))
          .accountsPartial({ owner: attacker.publicKey, vault })
          .remainingAccounts(asReceivers([attacker.publicKey]))
          .signers([attacker])
          .rpc(),
        /ConstraintSeeds|NotVaultOwner/
      );

      const after = await balances([vault, attacker.publicKey]);
      expect(after[0]).to.eq(before[0]);
    });

    it("owner closes the vault and gets everything back", async () => {
      const [o0, v0] = await balances([spender.publicKey, vault]);
      await program.methods
        .closeVault()
        .accounts({ owner: spender.publicKey })
        .signers([spender])
        .rpc();
      expect(await connection.getAccountInfo(vault, "confirmed")).to.eq(null);
      expect((await lamports(spender.publicKey)) - o0).to.eq(v0);
    });
  });
});
