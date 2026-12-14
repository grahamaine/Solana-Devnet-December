"use client";
import { useMemo } from "react";
import { AnchorProvider, Program, type Idl } from "@coral-xyz/anchor";
import { useAnchorWallet, useConnection } from "@solana/wallet-adapter-react";
import { PublicKey } from "@solana/web3.js";
import creditsIdl from "@/idl/credits.json";
import payoutsIdl from "@/idl/payouts.json";
import type { Credits } from "@/idl/credits";
import type { Payouts } from "@/idl/payouts";
import { CREDITS_PROGRAM_ID, PAYOUTS_PROGRAM_ID } from "./config";

/**
 * Builds Anchor `Program` clients from the IDLs that `anchor build` produced.
 * Without a connected wallet we still get read-only clients (for fetching accounts).
 */
export function usePrograms() {
  const { connection } = useConnection();
  const wallet = useAnchorWallet();

  return useMemo(() => {
    const provider = new AnchorProvider(
      connection,
      // Read-only stand-in until a wallet connects; it is never asked to sign.
      wallet ?? {
        publicKey: PublicKey.default,
        signTransaction: async () => { throw new Error("Connect a wallet first"); },
        signAllTransactions: async () => { throw new Error("Connect a wallet first"); },
      },
      { commitment: "confirmed" }
    );
    const credits = new Program<Credits>(
      { ...(creditsIdl as Idl), address: CREDITS_PROGRAM_ID.toBase58() } as Credits,
      provider
    );
    const payouts = new Program<Payouts>(
      { ...(payoutsIdl as Idl), address: PAYOUTS_PROGRAM_ID.toBase58() } as Payouts,
      provider
    );
    return { provider, credits, payouts, wallet };
  }, [connection, wallet]);
}

// PDAs (must match the seeds in the Rust programs)
export const findCreditsConfig = () =>
  PublicKey.findProgramAddressSync([new TextEncoder().encode("config")], CREDITS_PROGRAM_ID)[0];

export const findVault = (owner: PublicKey) =>
  PublicKey.findProgramAddressSync(
    [new TextEncoder().encode("vault"), owner.toBytes()],
    PAYOUTS_PROGRAM_ID
  )[0];
