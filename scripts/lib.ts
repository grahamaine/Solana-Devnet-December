// Shared helpers for scripts and tests.
// Powered & rendered by thee AGENCY Consults (UG) Limited — Innovation Unleashed.
import {
  Connection,
  Keypair,
  PublicKey,
  SystemProgram,
  Transaction,
  sendAndConfirmTransaction,
} from "@solana/web3.js";
import {
  AuthorityType,
  ExtensionType,
  LENGTH_SIZE,
  TOKEN_2022_PROGRAM_ID,
  TYPE_SIZE,
  createInitializeMetadataPointerInstruction,
  createInitializeMintInstruction,
  createInitializeNonTransferableMintInstruction,
  createSetAuthorityInstruction,
  getMintLen,
} from "@solana/spl-token";
import { createInitializeInstruction, pack, TokenMetadata } from "@solana/spl-token-metadata";
import * as fs from "fs";
import * as os from "os";
import * as path from "path";

/** Circle's devnet USDC (classic SPL Token, 6 decimals). Faucet: https://faucet.circle.com */
export const DEVNET_USDC = new PublicKey("4zMMC9srt5Ri5X14GAgXhaHii3GnPAEERYPJgZJDncDU");

export const CONFIG_SEED = Buffer.from("config");
export const MINT_AUTHORITY_SEED = Buffer.from("mint_authority");

export const findConfig = (programId: PublicKey) =>
  PublicKey.findProgramAddressSync([CONFIG_SEED], programId)[0];

export const findMintAuthority = (programId: PublicKey) =>
  PublicKey.findProgramAddressSync([MINT_AUTHORITY_SEED], programId)[0];

export function loadKeypair(p = process.env.ANCHOR_WALLET ?? path.join(os.homedir(), ".config/solana/id.json")) {
  return Keypair.fromSecretKey(Uint8Array.from(JSON.parse(fs.readFileSync(p, "utf8"))));
}

export interface CreditMintOptions {
  name: string;
  symbol: string;
  uri: string;
  decimals?: number;
  /** Who may edit name/symbol/uri later. Not the same thing as mint authority. */
  metadataUpdateAuthority?: PublicKey;
}

/**
 * Creates the Token-2022 credit mint in ONE transaction:
 *   NonTransferable + MetadataPointer + on-mint TokenMetadata, no freeze authority,
 *   and the mint authority handed to the program PDA before the tx ends.
 *
 * The payer is only the mint authority for the few instructions inside this
 * transaction (TokenMetadata init requires the mint authority's signature).
 * Because the hand-off is atomic, there is no moment when a person can mint credits.
 */
export async function createCreditMint(
  connection: Connection,
  payer: Keypair,
  programId: PublicKey,
  opts: CreditMintOptions,
  mint: Keypair = Keypair.generate()
): Promise<{ mint: PublicKey; signature: string }> {
  const decimals = opts.decimals ?? 0;
  const mintAuthorityPda = findMintAuthority(programId);
  const updateAuthority = opts.metadataUpdateAuthority ?? payer.publicKey;

  const metadata: TokenMetadata = {
    mint: mint.publicKey,
    name: opts.name,
    symbol: opts.symbol,
    uri: opts.uri,
    updateAuthority,
    additionalMetadata: [["kind", "non-transferable credits"]],
  };

  const mintLen = getMintLen([ExtensionType.NonTransferable, ExtensionType.MetadataPointer]);
  const metadataLen = TYPE_SIZE + LENGTH_SIZE + pack(metadata).length;
  const lamports = await connection.getMinimumBalanceForRentExemption(mintLen + metadataLen);

  const tx = new Transaction().add(
    SystemProgram.createAccount({
      fromPubkey: payer.publicKey,
      newAccountPubkey: mint.publicKey,
      space: mintLen,
      lamports,
      programId: TOKEN_2022_PROGRAM_ID,
    }),
    createInitializeNonTransferableMintInstruction(mint.publicKey, TOKEN_2022_PROGRAM_ID),
    createInitializeMetadataPointerInstruction(mint.publicKey, updateAuthority, mint.publicKey, TOKEN_2022_PROGRAM_ID),
    createInitializeMintInstruction(mint.publicKey, decimals, payer.publicKey, null, TOKEN_2022_PROGRAM_ID),
    createInitializeInstruction({
      programId: TOKEN_2022_PROGRAM_ID,
      metadata: mint.publicKey,
      updateAuthority,
      mint: mint.publicKey,
      mintAuthority: payer.publicKey,
      name: metadata.name,
      symbol: metadata.symbol,
      uri: metadata.uri,
    }),
    // The decision: mint authority -> program PDA, permanently out of human hands.
    createSetAuthorityInstruction(
      mint.publicKey,
      payer.publicKey,
      AuthorityType.MintTokens,
      mintAuthorityPda,
      [],
      TOKEN_2022_PROGRAM_ID
    )
  );

  const signature = await sendAndConfirmTransaction(connection, tx, [payer, mint], { commitment: "confirmed" });
  return { mint: mint.publicKey, signature };
}

const DEPLOY_FILE = path.join(__dirname, "..", "deployments", "devnet.json");

export function readDeployment(): Record<string, string> {
  return fs.existsSync(DEPLOY_FILE) ? JSON.parse(fs.readFileSync(DEPLOY_FILE, "utf8")) : {};
}

export function writeDeployment(update: Record<string, string>) {
  fs.mkdirSync(path.dirname(DEPLOY_FILE), { recursive: true });
  fs.writeFileSync(DEPLOY_FILE, JSON.stringify({ ...readDeployment(), ...update }, null, 2) + "\n");
}

export const explorer = (sig: string, cluster = "devnet") =>
  `https://explorer.solana.com/tx/${sig}?cluster=${cluster}`;
