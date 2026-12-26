import { address } from "@solana/kit";
import { CREDITS_PROGRAM_ADDRESS } from "@/generated/credits";
import { PAY_RECEIVERS_PROGRAM_ADDRESS } from "@/generated/pay_receivers";
import { SAVINGS_GROUP_PROGRAM_ADDRESS } from "@/generated/savings_group";

// Everything in this file is public. Secrets live in lib/server/env.ts.
export const CLUSTER = "devnet";
export const CHAIN = "solana:devnet" as const;
/** The same network, in the form x402 uses. */
export const X402_NETWORK = "solana:EtWTRABZaYq6iMfeYKouRu166VU2xqa1" as const;
export const PUBLIC_RPC = "https://api.devnet.solana.com";

/** Real dollars. Anything that gives test money away refuses to run with these. */
export const MAINNET_USDC = "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v";

/** Your own deploy (env var) wins over the id baked into the IDL. */
export const CREDITS_PROGRAM_ID = address(process.env.NEXT_PUBLIC_CREDITS_PROGRAM_ID || CREDITS_PROGRAM_ADDRESS);
export const PAY_RECEIVERS_PROGRAM_ID = address(
  process.env.NEXT_PUBLIC_PAY_RECEIVERS_PROGRAM_ID || PAY_RECEIVERS_PROGRAM_ADDRESS
);
export const SAVINGS_PROGRAM_ID = address(process.env.NEXT_PUBLIC_SAVINGS_PROGRAM_ID || SAVINGS_GROUP_PROGRAM_ADDRESS);

/** Email sign-in. Without an app id only the "connect a wallet" door is shown. The id is public by design. */
export const PRIVY_APP_ID = process.env.NEXT_PUBLIC_PRIVY_APP_ID || "";

/** What one bill split costs. */
export const SPLIT_PRICE = 1n;
/** Smallest top-up the app pays the fees for: must be worth more than the ~0.002 SOL account deposit. */
export const MIN_SPONSORED_TOP_UP = 1_000_000n; // 1 USDC, in base units

export const explorerTx = (sig: string) => `https://explorer.solana.com/tx/${sig}?cluster=${CLUSTER}`;
export const explorerAddress = (a: string) => `https://explorer.solana.com/address/${a}?cluster=${CLUSTER}`;
