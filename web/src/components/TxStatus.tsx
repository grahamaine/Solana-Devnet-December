"use client";
import { useState } from "react";
import { errorMessage } from "@/lib/format";
import { explorerTx } from "@/lib/config";

export type Status =
  | { kind: "idle" }
  | { kind: "pending"; label: string }
  | { kind: "ok"; label: string; sig?: string }
  | { kind: "error"; message: string };

/** Runs a transaction, tracks its status, and refreshes data when it lands. */
export function useTx(onDone?: () => void) {
  const [status, setStatus] = useState<Status>({ kind: "idle" });
  const run = async (label: string, fn: () => Promise<string | void>) => {
    setStatus({ kind: "pending", label });
    try {
      const sig = await fn();
      setStatus({ kind: "ok", label, sig: sig || undefined });
      onDone?.();
    } catch (e) {
      console.warn(e); // full error for debugging; the UI shows a short message
      setStatus({ kind: "error", message: errorMessage(e) });
    }
  };
  return { status, run, busy: status.kind === "pending" };
}

export function TxStatus({ status }: { status: Status }) {
  if (status.kind === "idle") return null;
  if (status.kind === "pending") return <p className="status pending">⏳ {status.label}… approve it in your wallet.</p>;
  if (status.kind === "error") return <p className="status error">✗ {status.message}</p>;
  return (
    <p className="status ok">
      ✓ {status.label} done.{" "}
      {status.sig && (
        <a href={explorerTx(status.sig)} target="_blank" rel="noreferrer">
          View on Explorer
        </a>
      )}
    </p>
  );
}
