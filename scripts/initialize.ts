// Step 2: initialize the program config with devnet USDC + the credit mint.
import { TOKEN_2022_PROGRAM_ID, TOKEN_PROGRAM_ID, getAssociatedTokenAddressSync } from "@solana/spl-token";
import { PublicKey } from "@solana/web3.js";
import { BN } from "@coral-xyz/anchor";
import { DEVNET_USDC, explorer, findConfig, readDeployment, writeDeployment } from "./lib";
import { getProgram } from "./program";

(async () => {
  const { program, wallet, programId } = getProgram();
  const dep = readDeployment();
  if (!dep.creditMint) throw new Error("Run `yarn create-mint` first");
  const creditMint = new PublicKey(dep.creditMint);
  const config = findConfig(programId);
  const treasury = getAssociatedTokenAddressSync(DEVNET_USDC, config, true, TOKEN_PROGRAM_ID);
  const creditsPerUsdc = new BN(process.env.CREDITS_PER_USDC ?? "100");

  const sig = await program.methods
    .initialize(creditsPerUsdc)
    .accountsPartial({
      admin: wallet.publicKey,
      usdcMint: DEVNET_USDC,
      creditMint,
      treasury,
      usdcTokenProgram: TOKEN_PROGRAM_ID,
      creditTokenProgram: TOKEN_2022_PROGRAM_ID,
    })
    .rpc();
  writeDeployment({ config: config.toBase58(), treasury: treasury.toBase58(), usdcMint: DEVNET_USDC.toBase58() });
  console.log("Config:  ", config.toBase58());
  console.log("Treasury:", treasury.toBase58());
  console.log("Tx:      ", explorer(sig));
})().catch((e) => { console.error(e); process.exit(1); });
