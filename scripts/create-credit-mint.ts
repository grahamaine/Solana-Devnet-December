// Step 1: create the Token-2022 credit mint and hand its mint authority to the program PDA.
import { createCreditMint, explorer, findMintAuthority, loadKeypair, writeDeployment } from "./lib";
import { getProgram } from "./program";

(async () => {
  const { connection, programId } = getProgram();
  const payer = loadKeypair();
  const { mint, signature } = await createCreditMint(connection, payer, programId, {
    name: process.env.CREDIT_NAME ?? "Graham Credits",
    symbol: process.env.CREDIT_SYMBOL ?? "GCRED",
    uri: process.env.CREDIT_URI ?? "https://raw.githubusercontent.com/grahamaine/Solana-Devnet-December/main/metadata/credit.json",
    decimals: 0,
  });
  writeDeployment({ programId: programId.toBase58(), creditMint: mint.toBase58(), mintAuthority: findMintAuthority(programId).toBase58() });
  console.log("Credit mint:   ", mint.toBase58());
  console.log("Mint authority:", findMintAuthority(programId).toBase58(), "(program PDA)");
  console.log("Tx:            ", explorer(signature));
})().catch((e) => { console.error(e); process.exit(1); });
