"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { getBase64EncodedWireTransaction, getTransactionDecoder } from "@solana/kit";
import type { Shop } from "@/lib/chain";
import { deviceStore, pause, post } from "@/lib/client";
import { explorerTx } from "@/lib/config";
import { type Problem, toProblem } from "@/lib/errors";
import { usd } from "@/lib/format";
import { COUNTRIES, type Country, SEND_PACKS, arrives, local, normalizePhone } from "@/lib/mobile-money";
import { useData } from "@/state/data";
import { useSession } from "@/state/session";
import { Card, Note, TestBadge, cls } from "./ui";

/** Kept on this device until it's settled, so a reload never loses a payment. */
type Pending = { order: string; what: string };
const store = deviceStore<Pending>();

type Step =
  | { at: "form"; problem?: Problem }
  | { at: "paying" }
  | { at: "waiting"; pending: Pending }
  | { at: "stuck"; pending: Pending; problem: string }
  | { at: "delivered" | "refunded"; what: string; signature: string };

const pick = (on: boolean) =>
  `flex flex-col items-center rounded-2xl border py-3 transition ${on ? "border-[#0af0f5] bg-[#0af0f5]/10" : "border-[#23264a] bg-[#02020c]/80 hover:border-[#0af0f5]/45"}`;

export function SendToPhone({ shop, usdc }: { shop: Shop; usdc: bigint }) {
  const { session } = useSession();
  const { refresh } = useData();
  const user = session!.address;
  const key = `send-to-phone:${user}`;
  const [country, setCountry] = useState<Country>("RW");
  const [phone, setPhone] = useState("");
  const [dollars, setDollars] = useState(SEND_PACKS[0]);
  const [step, setStep] = useState<Step>({ at: "form" });
  const running = useRef(false);
  const settle = useCallback((next: Step) => { store.write(key, null); setStep(next); refresh(); }, [key, refresh]);

  useEffect(() => {
    const pending = store.read(key);
    setStep(pending ? { at: "waiting", pending } : { at: "form" });
  }, [key]);

  const pending = step.at === "waiting" ? step.pending : null;
  useEffect(() => {
    if (!pending) return;
    let live = true;
    (async () => {
      try {
        for (let i = 0; i < 40 && live; i++) {
          if (i) await pause(3_000);
          const r = await post("/api/send/status", { order: pending.order });
          if (!live) return;
          if (r.status === "expired") return settle({ at: "form", problem: { message: "That payment didn't go through in time. Nothing was charged." } });
          if (r.status === "delivered" || r.status === "refunded") return settle({ at: r.status, what: pending.what, signature: r.signature });
        }
        if (live) setStep({ at: "stuck", pending, problem: "Mobile money hasn't confirmed this yet." });
      } catch (e) {
        if (live) setStep({ at: "stuck", pending, problem: toProblem(e).message });
      }
    })();
    return () => { live = false; };
  }, [pending, settle]);

  const to = normalizePhone(phone, country);
  const short = usdc < BigInt(dollars) * 10n ** BigInt(shop.usdcDecimals);

  const send = async () => {
    if (!to || running.current) return; // no double submits
    running.current = true;
    setStep({ at: "paying" });
    let next: Pending | null = null;
    try {
      const { transaction, order } = await post("/api/send", { address: user, phone: to, country, dollars });
      const bytes = Uint8Array.from(atob(transaction), (c) => c.charCodeAt(0));
      const [signed] = await session!.signer.modifyAndSignTransactions([getTransactionDecoder().decode(bytes) as any]);
      next = { order, what: `${local(arrives(dollars, country), country)} to +${to}` };
      store.write(key, next); // before it leaves, so it can't be lost
      await post("/api/send/pay", { order, transaction: getBase64EncodedWireTransaction(signed) });
      setStep({ at: "waiting", pending: next });
    } catch (e) {
      const problem = toProblem(e);
      // Once it may have left, only the network can say what happened. "Not enough money" is the one sure no.
      if (next && problem.action !== "top-up") setStep({ at: "waiting", pending: next });
      else { store.write(key, null); setStep({ at: "form", problem }); }
    } finally {
      running.current = false;
    }
  };

  if (step.at === "delivered" || step.at === "refunded")
    return (
      <Card title={step.at === "delivered" ? "Sent" : "Money returned"} right={<TestBadge />}>
        <Note tone={step.at === "delivered" ? "good" : "bad"}>
          {step.at === "delivered" ? `MTN's test system confirmed ${step.what}.` : `MTN couldn't deliver ${step.what}. Your dollars are back in your account.`}{" "}
          <a className="whitespace-nowrap font-medium underline underline-offset-2" href={explorerTx(step.signature)} target="_blank" rel="noreferrer">See receipt</a>
        </Note>
        <button className={cls.outline} onClick={() => setStep({ at: "form" })}>Send again</button>
      </Card>
    );

  if (step.at === "waiting" || step.at === "stuck")
    return (
      <Card title="Sending" right={<TestBadge />}>
        {step.at === "waiting" ? <Note tone="wait">Sending {step.pending.what}. You can leave this page and come back.</Note> : (
          <>
            <Note tone="bad">{step.problem}</Note>
            <button className={cls.outline} onClick={() => setStep({ at: "waiting", pending: step.pending })}>Check again</button>
          </>
        )}
      </Card>
    );

  const busy = step.at === "paying";
  return (
    <Card title="Who is it for?" right={<TestBadge />}>
      <p className="text-sm text-[#aab7c0]">This uses MTN&apos;s test system, so nothing reaches the phone. You pay with your test dollars.</p>
      <div className="grid grid-cols-2 gap-2" role="group" aria-label="Country">
        {(Object.keys(COUNTRIES) as Country[]).map((c) => (
          <button key={c} aria-pressed={country === c} disabled={busy} onClick={() => setCountry(c)} className={pick(country === c)}>
            <span className="text-sm font-semibold text-white">{COUNTRIES[c].name}</span>
          </button>
        ))}
      </div>
      <label className="flex flex-col gap-1.5 text-sm text-[#aab7c0]">Their mobile money number
        <input type="tel" inputMode="tel" placeholder={COUNTRIES[country].example} value={phone} disabled={busy} onChange={(e) => setPhone(e.target.value)} className={cls.input} />
      </label>
      <div className="grid grid-cols-2 gap-2" role="group" aria-label="Amount">
        {SEND_PACKS.map((n) => (
          <button key={n} aria-pressed={dollars === n} disabled={busy} onClick={() => setDollars(n)} className={pick(dollars === n)}>
            <span className="text-lg font-semibold text-white">${n}</span>
            <span className="text-xs text-[#aab7c0]">They get {local(arrives(n, country), country)}</span>
          </button>
        ))}
      </div>
      <p className="text-xs text-[#94a3ad]">You have {usd(usdc, shop.usdcDecimals)}. No extra fees. We cover them.</p>
      {short && !busy && <Note tone="plain">That&apos;s more than you have. <Link href="/top-up" className={`${cls.link} underline`}>Get test money</Link></Note>}
      <button className={cls.primary} onClick={send} disabled={busy || !to || short}>
        {busy ? (session!.kind === "wallet" ? "Confirm in your wallet…" : "One moment…") : `Send $${dollars}`}
      </button>
      {step.at === "form" && step.problem && <div aria-live="polite"><Note tone={step.problem.cancelled ? "plain" : "bad"}>{step.problem.message}</Note></div>}
    </Card>
  );
}
