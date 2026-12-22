"use client";
import { useCallback, useRef, useState } from "react";
import {
  type Instruction, type Signature, type TransactionSigner, appendTransactionMessageInstruction, createNoopSigner,
  createTransactionMessage, getBase64EncodedWireTransaction, partiallySignTransactionMessageWithSigners, pipe,
  setTransactionMessageFeePayerSigner, setTransactionMessageLifetimeUsingBlockhash, signature as toSignature,
} from "@solana/kit";
import { waitForConfirmation } from "@/lib/chain";
import { FriendlyError, type Problem, toProblem } from "@/lib/errors";
import { useData } from "./data";
import { useSession } from "./session";

export type MoveState =
  | { step: "idle" }
  | { step: "approve" }
  | { step: "sending" }
  | { step: "done"; signature: Signature }
  | { step: "problem"; problem: Problem };

type Options = {
  /** false = the user pays their own fee (used on the Advanced page). */
  sponsored?: boolean;
  /** Called as soon as it is on its way, before it is confirmed. */
  onSent?: (signature: Signature) => void;
};

/** Build → user confirms → we cover the fee and send → wait until it's final. Tracks every state on the way. */
export function useMove() {
  const { session } = useSession();
  const { rpc, sponsor, refresh } = useData();
  const [state, setState] = useState<MoveState>({ step: "idle" });
  const running = useRef(false);

  const run = useCallback(
    async (build: (payer: TransactionSigner, user: TransactionSigner) => Promise<Instruction> | Instruction, opts: Options = {}) => {
      if (!session || !rpc || running.current) return null; // no double submits
      running.current = true;
      setState({ step: "approve" });
      try {
        const user = session.signer;
        const free = sponsor && opts.sponsored !== false ? sponsor : null;
        // The server holds the sponsor's key. Here it is only a named, empty slot.
        const payer: TransactionSigner = free ? createNoopSigner(free) : user;
        const instruction = await build(payer, user);
        const { value: blockhash } = await rpc.getLatestBlockhash({ commitment: "confirmed" }).send();
        const signed = await partiallySignTransactionMessageWithSigners(
          pipe(
            createTransactionMessage({ version: 0 }),
            (m) => setTransactionMessageFeePayerSigner(payer, m),
            (m) => setTransactionMessageLifetimeUsingBlockhash(blockhash, m),
            (m) => appendTransactionMessageInstruction(instruction, m)
          )
        );
        const transaction = getBase64EncodedWireTransaction(signed);

        setState({ step: "sending" });
        let sig: Signature;
        if (free) {
          const res = await fetch("/api/sponsor", {
            method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ transaction }),
          });
          const body = await res.json();
          if (!res.ok) throw new FriendlyError(body.problem);
          sig = toSignature(body.signature);
        } else {
          sig = await rpc.sendTransaction(transaction, { encoding: "base64", preflightCommitment: "confirmed" }).send();
        }
        opts.onSent?.(sig);
        await waitForConfirmation(rpc, sig);
        setState({ step: "done", signature: sig });
        refresh();
        return sig;
      } catch (e) {
        console.warn(e);
        setState({ step: "problem", problem: toProblem(e) });
        return null;
      } finally {
        running.current = false;
      }
    },
    [session, rpc, sponsor, refresh]
  );

  return { state, busy: state.step === "approve" || state.step === "sending", run, reset: () => setState({ step: "idle" }) };
}
