// Step 4: what your API does when a client says "I paid": verify from chain, never trust the client.
import { PublicKey } from "@solana/web3.js";
import { verifyPurchase } from "../app/verifyPurchase";
import { readDeployment } from "./lib";
import { getProgram } from "./program";

const redeemed = new Set<string>(); // use a DB table with a UNIQUE(signature) constraint in production

(async () => {
  const sig = process.argv[2];
  const buyer = process.argv[3];
  if (!sig) throw new Error("Usage: yarn verify <signature> [buyerPubkey]");
  const { connection, program, programId, wallet } = getProgram();
  const dep = readDeployment();
  const result = await verifyPurchase({
    connection,
    idl: program.idl, // the camelCased copy: the raw file has snake_case event fields
    programId,
    signature: sig,
    expected: {
      buyer: buyer ? new PublicKey(buyer) : wallet.publicKey,
      treasury: new PublicKey(dep.treasury),
      usdcMint: new PublicKey(dep.usdcMint),
      creditMint: new PublicKey(dep.creditMint),
    },
    alreadyUsed: (s) => redeemed.has(s),
  });
  redeemed.add(sig);
  console.log("VERIFIED", { ...result, usdcAmount: result.usdcAmount.toString(), creditsMinted: result.creditsMinted.toString() });
})().catch((e) => { console.error("REJECTED:", e.message ?? e); process.exit(1); });
