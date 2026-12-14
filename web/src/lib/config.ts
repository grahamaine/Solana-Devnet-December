import { PublicKey, clusterApiUrl } from "@solana/web3.js";
import creditsIdl from "@/idl/credits.json";
import payoutsIdl from "@/idl/payouts.json";

export const CLUSTER = "devnet";
export const RPC_URL = process.env.NEXT_PUBLIC_RPC_URL || clusterApiUrl(CLUSTER);

/** Program ids: your own deploy (from .env.local) wins over the id baked into the IDL. */
export const CREDITS_PROGRAM_ID = new PublicKey(
  process.env.NEXT_PUBLIC_CREDITS_PROGRAM_ID || creditsIdl.address
);
export const PAYOUTS_PROGRAM_ID = new PublicKey(
  process.env.NEXT_PUBLIC_PAYOUTS_PROGRAM_ID || payoutsIdl.address
);

export const explorerTx = (sig: string) => `https://explorer.solana.com/tx/${sig}?cluster=${CLUSTER}`;
export const explorerAddress = (addr: string) =>
  `https://explorer.solana.com/address/${addr}?cluster=${CLUSTER}`;
