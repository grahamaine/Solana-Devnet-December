"use client";
import Link from "next/link";
import type { MoveState } from "@/state/useMove";
import { useSession } from "@/state/session";
import { explorerTx } from "@/lib/config";
import { Note, cls } from "./ui";

/** One place for every payment state, in plain words. */
export function MoveStatus({ state, done }: { state: MoveState; done: string }) {
  const { session } = useSession();
  return (
    <div aria-live="polite">
      {state.step === "approve" && <Note tone="wait">{session?.kind === "wallet" ? "Confirm in your wallet to continue." : "Getting your payment ready…"}</Note>}
      {state.step === "sending" && <Note tone="wait">Processing, usually a second or two.</Note>}
      {state.step === "done" && (
        <Note tone="good">
          {done} <a className="whitespace-nowrap font-medium underline underline-offset-2" href={explorerTx(state.signature)} target="_blank" rel="noreferrer">See receipt</a>
        </Note>
      )}
      {state.step === "problem" && (
        <Note tone={state.problem.cancelled ? "plain" : "bad"}>
          {state.problem.message}
          {state.problem.action === "top-up" && <Link href="/top-up" className={`${cls.link} ml-2 underline`}>Top up</Link>}
        </Note>
      )}
    </div>
  );
}
