// Sets up a local validator so the whole web app runs on your own machine: test USDC, the credit
// mint, the config and a funded sponsor. Writes web/.env.local. Never touches devnet.
// Usage: start `solana-test-validator` with both programs loaded, then `yarn local-setup`.
import { TOKEN_2022_PROGRAM_ID, TOKEN_PROGRAM_ID, createMint, getAssociatedTokenAddressSync, getOrCreateAssociatedTokenAccount, mintTo } from "@solana/spl-token";
import { Connection, Keypair, LAMPORTS_PER_SOL } from "@solana/web3.js";
import { AnchorProvider, BN, Program, Wallet } from "@coral-xyz/anchor";
import * as fs from "fs";
import * as path from "path";
import { createCreditMint, findConfig } from "./lib";

const URL = "http://127.0.0.1:8899";
const ENV_FILE = path.join(__dirname, "../web/.env.local");

(async () => {
  if (fs.existsSync(ENV_FILE) && !fs.readFileSync(ENV_FILE, "utf8").includes(URL))
    throw new Error("web/.env.local already exists and isn't for localnet. Move it away first.");
  const connection = new Connection(URL, "confirmed");
  const [admin, sponsor] = [Keypair.generate(), Keypair.generate()];
  for (const k of [admin, sponsor])
    await connection.confirmTransaction(await connection.requestAirdrop(k.publicKey, 10 * LAMPORTS_PER_SOL), "confirmed");

  const idl = JSON.parse(fs.readFileSync(path.join(__dirname, "../target/idl/credits.json"), "utf8"));
  const program = new Program(idl, new AnchorProvider(connection, new Wallet(admin), { commitment: "confirmed" }));
  const usdcMint = await createMint(connection, admin, admin.publicKey, null, 6);
  const { mint: creditMint } = await createCreditMint(connection, admin, program.programId, {
    name: "Local Credits", symbol: "LCRED", uri: "https://example.com/credit.json",
  });
  await program.methods
    .initialize(new BN(100))
    .accountsPartial({
      admin: admin.publicKey, usdcMint, creditMint,
      treasury: getAssociatedTokenAddressSync(usdcMint, findConfig(program.programId), true, TOKEN_PROGRAM_ID),
      usdcTokenProgram: TOKEN_PROGRAM_ID, creditTokenProgram: TOKEN_2022_PROGRAM_ID,
    })
    .rpc();
  const pot = await getOrCreateAssociatedTokenAccount(connection, admin, usdcMint, sponsor.publicKey);
  await mintTo(connection, admin, usdcMint, pot.address, admin, 1_000_000_000);

  fs.writeFileSync(ENV_FILE, [
    `RPC_URL=${URL}`,
    `NEXT_PUBLIC_CREDITS_PROGRAM_ID=${program.programId.toBase58()}`,
    `SPONSOR_SECRET_KEY=[${sponsor.secretKey.toString()}]`,
    "TEST_MONEY=on",
    // Not real: the mobile money tests start a stand-in for MTN that accepts these.
    "MTN_BASE_URL=http://127.0.0.1:4403", "MTN_SUBSCRIPTION_KEY=local-key", "MTN_API_USER=local-user", "MTN_API_KEY=local-secret",
    "MTN_PAYOUT_SUBSCRIPTION_KEY=payout-key", "MTN_PAYOUT_API_USER=payout-user", "MTN_PAYOUT_API_KEY=payout-secret",
    "X402_FACILITATOR_URL=http://127.0.0.1:4402", "", // started by `npm run test:x402`
  ].join("\n"));
  console.log("Ready. Now: cd web && npm run dev");
})().catch((e) => { console.error(e); process.exit(1); });
