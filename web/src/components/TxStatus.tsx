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
  return { status, run, busy: status.kind === "pending", reset: () => setStatus({ kind: "idle" }) };
}

export function TxStatus({ status }: { status: Status }) {
  if (status.kind === "idle") return null;
  if (status.kind === "pending")
    return (
      <p className="status pending flex items-center gap-2 rounded-xl border border-indigo-500/30 bg-indigo-500/10 px-3 py-2.5 text-sm text-indigo-700">
        <span className="h-3 w-3 animate-spin rounded-full border-2 border-indigo-600 border-t-transparent" />
        {status.label}… approve it in your wallet.
      </p>
    );
  if (status.kind === "error")
    return (
      <p className="status error rounded-xl border border-red-500/30 bg-red-500/10 px-3 py-2.5 text-sm text-red-700">
        ✗ {status.message}
      </p>
    );
  return (
    <p className="status ok flex flex-wrap items-center gap-x-2 rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-3 py-2.5 text-sm text-emerald-700">
      <span>✓ {status.label} done.</span>
      {status.sig && (
        <a className="font-medium underline underline-offset-2" href={explorerTx(status.sig)} target="_blank" rel="noreferrer">
          View on Explorer ↗
        </a>
      )}
    </p>
  );
}
