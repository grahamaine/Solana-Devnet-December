// PDA vault (tip-jar style) on devnet, payouts program.
// Usage:
//   yarn vault open
//   yarn vault deposit <sol>
//   yarn vault payout <receiver>:<sol> [<receiver>:<sol> ...]
//   yarn vault show
//   yarn vault close
import { BN } from "@coral-xyz/anchor";
import { LAMPORTS_PER_SOL, PublicKey } from "@solana/web3.js";
import { explorer } from "./lib";
import { getProgram } from "./program";

(async () => {
  const [cmd, ...rest] = process.argv.slice(2);
  const { program, wallet, connection, programId } = getProgram("payouts");
  const [vault] = PublicKey.findProgramAddressSync([Buffer.from("vault"), wallet.publicKey.toBuffer()], programId);
  const m = program.methods as any;
  let sig: string | undefined;

  switch (cmd) {
    case "open":
      sig = await m.openVault().accounts({ owner: wallet.publicKey }).rpc();
      break;
    case "deposit":
      sig = await m
        .deposit(new BN(Math.round(Number(rest[0]) * LAMPORTS_PER_SOL)))
        .accountsPartial({ depositor: wallet.publicKey, vault })
        .rpc();
      break;
    case "payout": {
      const pairs = rest.map((a) => {
        const [addr, sol] = a.split(":");
        return { pubkey: new PublicKey(addr), lamports: Math.round(Number(sol) * LAMPORTS_PER_SOL) };
      });
      sig = await m
        .payout(pairs.map((p) => new BN(p.lamports)))
        .accounts({ owner: wallet.publicKey })
        .remainingAccounts(pairs.map((p) => ({ pubkey: p.pubkey, isWritable: true, isSigner: false })))
        .rpc();
      break;
    }
    case "close":
      sig = await m.closeVault().accounts({ owner: wallet.publicKey }).rpc();
      break;
    case "show":
      break;
    default:
      throw new Error("Usage: yarn vault open | deposit <sol> | payout <addr>:<sol> ... | show | close");
  }

  if (sig) console.log("Tx:", explorer(sig));
  const info = await connection.getAccountInfo(vault);
  if (!info) return console.log(`Vault ${vault.toBase58()} does not exist (yet).`);
  const state = await (program.account as any).vault.fetch(vault);
  console.log(`Vault ${vault.toBase58()}`);
  console.log(`  balance:        ${info.lamports / LAMPORTS_PER_SOL} SOL (includes rent reserve)`);
  console.log(`  total deposited ${state.totalDeposited.toNumber() / LAMPORTS_PER_SOL} SOL`);
  console.log(`  total paid out  ${state.totalPaidOut.toNumber() / LAMPORTS_PER_SOL} SOL`);
})().catch((e) => { console.error(e); process.exit(1); });
