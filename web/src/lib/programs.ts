"use client";
import { useMemo } from "react";
import { AnchorProvider, Program, type Idl } from "@coral-xyz/anchor";
import { useAnchorWallet, useConnection } from "@solana/wallet-adapter-react";
import { PublicKey } from "@solana/web3.js";
import creditsIdl from "@/idl/credits.json";
import payReceiversIdl from "@/idl/pay_receivers.json";
import type { Credits } from "@/idl/credits";
import type { PayReceivers } from "@/idl/pay_receivers";
import { CREDITS_PROGRAM_ID, PAY_RECEIVERS_PROGRAM_ID } from "./config";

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
    const payReceivers = new Program<PayReceivers>(
      { ...(payReceiversIdl as Idl), address: PAY_RECEIVERS_PROGRAM_ID.toBase58() } as PayReceivers,
      provider
    );
    return { provider, credits, payReceivers, wallet };
  }, [connection, wallet]);
}

// PDAs (must match the seeds in the Rust programs)
export const findCreditsConfig = () =>
  PublicKey.findProgramAddressSync([new TextEncoder().encode("config")], CREDITS_PROGRAM_ID)[0];
