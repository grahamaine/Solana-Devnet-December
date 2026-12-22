import "server-only";
import { type KeyPairSigner, createKeyPairSignerFromBytes } from "@solana/kit";
import { makeRpc } from "../chain";
import { PUBLIC_RPC } from "../config";

// None of these are NEXT_PUBLIC_, so none of them reach the browser.
export const RPC_URL = process.env.RPC_URL || PUBLIC_RPC;
export const serverRpc = makeRpc(RPC_URL);
export const TEST_MONEY_ON = process.env.TEST_MONEY === "on";
export const DAILY_LIMIT = Number(process.env.SPONSOR_DAILY_LIMIT || 300);

let cached: Promise<KeyPairSigner | null> | undefined;
/** The wallet that pays users' fees. SPONSOR_SECRET_KEY is the JSON array from a solana-keygen file. */
export function getSponsor(): Promise<KeyPairSigner | null> {
  return (cached ??= (async () => {
    const raw = process.env.SPONSOR_SECRET_KEY;
    if (!raw) return null;
    try {
      return await createKeyPairSignerFromBytes(Uint8Array.from(JSON.parse(raw)));
    } catch {
      console.error("SPONSOR_SECRET_KEY is not a valid keypair array; free fees are off"); // never log the value
      return null;
    }
  })());
}
