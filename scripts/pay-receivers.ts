// Pay one or more receivers from your wallet in ONE transaction (payouts program).
// Usage: yarn pay <receiver>:<sol> [<receiver>:<sol> ...]
//   e.g. yarn pay 7xKX...abc:0.01 9yPQ...def:0.02
import { BN } from "@coral-xyz/anchor";
import { LAMPORTS_PER_SOL, PublicKey } from "@solana/web3.js";
import { explorer } from "./lib";
import { getProgram } from "./program";

(async () => {
  const args = process.argv.slice(2);
  if (args.length === 0) throw new Error("Usage: yarn pay <receiver>:<sol> [<receiver>:<sol> ...]");
  const pairs = args.map((a) => {
    const [addr, sol] = a.split(":");
    return { receiver: new PublicKey(addr), lamports: Math.round(Number(sol) * LAMPORTS_PER_SOL) };
  });

  const { program, wallet, connection } = getProgram("payouts");
  const before = await connection.getBalance(wallet.publicKey);

  const sig = await program.methods
    .payReceivers(pairs.map((p) => new BN(p.lamports)))
    .accounts({ spender: wallet.publicKey })
    .remainingAccounts(pairs.map((p) => ({ pubkey: p.receiver, isWritable: true, isSigner: false })))
    .rpc();

  const after = await connection.getBalance(wallet.publicKey);
  for (const p of pairs) console.log(`Paid ${p.lamports / LAMPORTS_PER_SOL} SOL -> ${p.receiver.toBase58()}`);
  console.log(`Spender balance: ${before / LAMPORTS_PER_SOL} -> ${after / LAMPORTS_PER_SOL} SOL (includes the tx fee)`);
  console.log("Tx:", explorer(sig));
})().catch((e) => { console.error(e); process.exit(1); });
