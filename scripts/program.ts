import * as anchor from "@coral-xyz/anchor";
import { Connection, PublicKey } from "@solana/web3.js";
import * as fs from "fs";
import * as path from "path";
import { loadKeypair } from "./lib";

export const RPC = process.env.RPC_URL ?? "https://api.devnet.solana.com";

/** Loads the program from the IDL produced by `anchor build`. */
export function getProgram() {
  const idlPath = path.join(__dirname, "..", "target", "idl", "credits.json");
  if (!fs.existsSync(idlPath)) throw new Error("Run `anchor build` first (target/idl/credits.json missing)");
  const idl = JSON.parse(fs.readFileSync(idlPath, "utf8"));
  const wallet = new anchor.Wallet(loadKeypair());
  const connection = new Connection(RPC, "confirmed");
  const provider = new anchor.AnchorProvider(connection, wallet, { commitment: "confirmed" });
  anchor.setProvider(provider);
  const program = new anchor.Program(idl, provider);
  return { program, provider, connection, wallet, idl, programId: new PublicKey(idl.address) };
}
