"use client";
import { useCallback, useEffect, useState } from "react";
import { signature } from "@solana/kit";
import { type Shop, topUpInstruction, waitForConfirmation } from "@/lib/chain";
import { explorerTx } from "@/lib/config";
import { FriendlyError, toProblem } from "@/lib/errors";
import { formatUnits, usd } from "@/lib/format";
import { UGX_PACKS, normalizePhone, ugx, ugxToUsdc } from "@/lib/mobile-money";
import { quote } from "@/lib/quote";
import { useData } from "@/state/data";
import { useSession } from "@/state/session";
import { useMove } from "@/state/useMove";
import { MoveStatus } from "./MoveStatus";
import { Card, Note, cls } from "./ui";

/** Kept on this device until it's settled, so a reload never loses a payment. */
type Pending = { order: string; ugx: number };
const store = {
  read: (key: string): Pending | null => { try { return JSON.parse(localStorage.getItem(key) ?? "null"); } catch { return null; } },
  write: (key: string, p: Pending | null) => { try { p ? localStorage.setItem(key, JSON.stringify(p)) : localStorage.removeItem(key); } catch {} },
};

type Step =
  | { at: "form"; problem?: string }
  | { at: "asking" }
  | { at: "waiting"; pending: Pending }
  | { at: "stuck"; pending: Pending; problem: string }
  | { at: "paid"; ugx: number; signature: string };

const post = async (path: string, body: unknown) => {
  const res = await fetch(path, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
  const json = await res.json();
  if (!res.ok) throw new FriendlyError(json.problem);
  return json;
};
const pause = (ms: number) => new Promise((r) => setTimeout(r, ms));

export function MobileMoney({ shop }: { shop: Shop }) {
  const { session } = useSession();
  const { rpc, refresh } = useData();
  const user = session!.address;
  const key = `mobile-money:${user}`;
  const [phone, setPhone] = useState("");
  const [amount, setAmount] = useState(UGX_PACKS[0]);
  const [step, setStep] = useState<Step>({ at: "form" });
  const move = useMove();
  const settle = useCallback((next: Step) => { store.write(key, null); setStep(next); }, [key]);

  useEffect(() => {
    const pending = store.read(key);
    setStep(pending ? { at: "waiting", pending } : { at: "form" });
  }, [key]);

  const pending = step.at === "waiting" ? step.pending : null;
  useEffect(() => {
    if (!pending || !rpc) return;
    let live = true;
    (async () => {
      try {
        for (let i = 0; i < 20 && live; i++) {
          if (i) await pause(3_000);
          const r = await post("/api/mobile-money/status", { order: pending.order });
          if (r.status === "failed") return live && settle({ at: "form", problem: "The payment was refused or timed out. Nothing was charged." });
          if (r.status === "paid") {
            await waitForConfirmation(rpc, signature(r.signature));
            if (!live) return;
            settle({ at: "paid", ugx: pending.ugx, signature: r.signature });
            return refresh();
          }
        }
        if (live) setStep({ at: "stuck", pending, problem: "Mobile money hasn't confirmed this payment yet." });
      } catch (e) {
        if (live) setStep({ at: "stuck", pending, problem: toProblem(e).message });
      }
    })();
    return () => { live = false; };
  }, [pending, rpc, refresh, settle]);

  const ask = async () => {
    setStep({ at: "asking" });
    try {
      const { order } = await post("/api/mobile-money", { address: user, phone, ugx: amount });
      const next = { order, ugx: amount };
      store.write(key, next);
      setStep({ at: "waiting", pending: next });
    } catch (e) {
      setStep({ at: "form", problem: toProblem(e).message });
    }
  };

  const dollars = (n: number) => ugxToUsdc(n, shop.usdcDecimals);
  const creditsFor = (n: number) => quote(dollars(n), shop.creditsPerUsdc, shop.usdcDecimals, shop.creditDecimals).credits;
  const credits = (n: number) => formatUnits(creditsFor(n), shop.creditDecimals);

  if (step.at === "paid")
    return (
      <Card title="Mobile money">
        {move.state.step !== "done" && (
          <>
            <Note tone="good">
              {ugx(step.ugx)} received. {usd(dollars(step.ugx), shop.usdcDecimals)} is in your account.{" "}
              <a className="whitespace-nowrap font-medium underline underline-offset-2" href={explorerTx(step.signature)} target="_blank" rel="noreferrer">See receipt</a>
            </Note>
            <button className={cls.primary} disabled={move.busy || shop.paused}
              onClick={() => move.run((payer, buyer) => topUpInstruction(shop, payer, buyer, dollars(step.ugx), creditsFor(step.ugx)))}>
              {move.busy ? "One moment…" : `Turn it into ${credits(step.ugx)} credits`}
            </button>
          </>
        )}
        <MoveStatus state={move.state} done={`${credits(step.ugx)} credits added.`} />
      </Card>
    );

  if (step.at === "waiting" || step.at === "stuck")
    return (
      <Card title="Mobile money">
        {step.at === "waiting" ? <Note tone="wait">Waiting for {ugx(step.pending.ugx)} from mobile money. You can leave this page and come back.</Note> : (
          <>
            <Note tone="bad">{step.problem}</Note>
            <button className={cls.outline} onClick={() => setStep({ at: "waiting", pending: step.pending })}>Check again</button>
            <button className={cls.link} onClick={() => settle({ at: "form" })}>Forget this payment and start over</button>
          </>
        )}
      </Card>
    );

  const busy = step.at === "asking";
  return (
    <Card title="Pay with mobile money" right={<span className="rounded-full border border-amber-500/30 bg-amber-500/10 px-2 py-0.5 text-xs text-amber-200">Test</span>}>
      <p className="text-sm text-[#aab7c0]">This uses MTN&apos;s test system. No real shillings leave your phone, and you won&apos;t get a prompt: it approves by itself.</p>
      <div className="grid grid-cols-2 gap-2" role="group" aria-label="Amount in shillings">
        {UGX_PACKS.map((n) => (
          <button key={n} aria-pressed={amount === n} disabled={busy} onClick={() => setAmount(n)}
            className={`flex flex-col items-center rounded-2xl border py-3 transition ${amount === n ? "border-[#0af0f5] bg-[#0af0f5]/10" : "border-[#23264a] bg-[#02020c]/80 hover:border-[#0af0f5]/45"}`}>
            <span className="text-lg font-semibold text-white">{ugx(n)}</span>
            <span className="text-xs text-[#aab7c0]">{credits(n)} credits</span>
          </button>
        ))}
      </div>
      <label className="flex flex-col gap-1.5 text-sm text-[#aab7c0]">Mobile money number
        <input type="tel" inputMode="tel" autoComplete="tel" placeholder="0772 123 456" value={phone} disabled={busy} onChange={(e) => setPhone(e.target.value)} className={cls.input} />
      </label>
      <button className={cls.primary} onClick={ask} disabled={busy || !normalizePhone(phone) || shop.paused}>{busy ? "One moment…" : `Pay ${ugx(amount)}`}</button>
      {step.at === "form" && step.problem && <div aria-live="polite"><Note tone="bad">{step.problem}</Note></div>}
    </Card>
  );
}
