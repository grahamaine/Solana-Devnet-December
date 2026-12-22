// Step 3: pay USDC, receive credits — one transaction. Usage: yarn buy 1.5   (USDC)
import { TOKEN_2022_PROGRAM_ID, TOKEN_PROGRAM_ID, getAssociatedTokenAddressSync } from "@solana/spl-token";
import { PublicKey } from "@solana/web3.js";
import { BN } from "@coral-xyz/anchor";
import { explorer, readDeployment } from "./lib";
import { getProgram } from "./program";

(async () => {
  const { program, wallet } = getProgram();
  const dep = readDeployment();
  const usdcMint = new PublicKey(dep.usdcMint);
  const creditMint = new PublicKey(dep.creditMint);
  const usdc = Number(process.argv[2] ?? "1");
  const usdcAmount = new BN(Math.round(usdc * 1_000_000));

  const sig = await program.methods
    .buyCredits(usdcAmount, new BN(1)) // min_credits_out: set from a quote in a real UI
    .accountsPartial({
      payer: wallet.publicKey,
      buyer: wallet.publicKey,
      usdcMint,
      creditMint,
      buyerUsdc: getAssociatedTokenAddressSync(usdcMint, wallet.publicKey, false, TOKEN_PROGRAM_ID),
      treasury: new PublicKey(dep.treasury),
      buyerCredits: getAssociatedTokenAddressSync(creditMint, wallet.publicKey, false, TOKEN_2022_PROGRAM_ID),
      usdcTokenProgram: TOKEN_PROGRAM_ID,
      creditTokenProgram: TOKEN_2022_PROGRAM_ID,
    })
    .rpc();
  console.log("Bought credits for", usdc, "USDC");
  console.log("Signature:", sig);
  console.log("Tx:", explorer(sig));
  console.log(`Verify it server-side: yarn verify ${sig}`);
})().catch((e) => { console.error(e); process.exit(1); });
