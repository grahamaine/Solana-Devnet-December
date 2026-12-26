"use client";
import { useCallback, useEffect, useState } from "react";
import Link from "@/components/Link";
import { signature } from "@solana/kit";
import { type Rpc, type Shop, waitForConfirmation } from "@/lib/chain";
import { type Collection, GIFT_PACKS, MAX_GIFT_UGX, MIN_GIFT_UGX, giftCode, readShillings } from "@/lib/collections";
import { deviceStore, pause, post, signBuilt } from "@/lib/client";
import { explorerTx } from "@/lib/config";
import { type Problem, toProblem } from "@/lib/errors";
import { usd } from "@/lib/format";
import { MAX_UGX, normalizePhone, ugx, ugxToUsdc } from "@/lib/mobile-money";
import { useData } from "@/state/data";
import { useSession } from "@/state/session";
import { SignIn } from "./SignIn";
import { WhatsAppButton } from "./ShareLink";
import { Card, Note, TestBadge, cls } from "./ui";
import { InEnglish, useText } from "@/i18n/client";

/** Kept on this device until it's settled, so a reload never loses a payment. */
type Pending = { order: string; ugx: number };
const store = deviceStore<Pending>();
type Step =
  | { at: "form"; problem?: Problem }
  | { at: "paying" }
  | { at: "waiting"; pending: Pending }
  | { at: "stuck"; pending: Pending; problem: string }
  /** `sure` is false when it was sent but the network hasn't confirmed it. */
  | { at: "given"; ugx: number; signature: string; sure: boolean };

const pick = (on: boolean) =>
  `min-h-12 rounded-xl border px-2 text-sm font-medium transition ${on ? "border-[#0af0f5] bg-[#0af0f5]/10 text-white" : "border-[#23264a] bg-[#02020c]/80 text-[#d5dde2] hover:border-[#0af0f5]/45"}`;

const ONLY_GIVE = "Only give if you know who sent you this link. Money goes straight to {by} and can't be called back.";

/** Did it land? Throws only if the network says it failed. */
const landed = (rpc: Rpc, sig: string) =>
  waitForConfirmation(rpc, signature(sig)).then(() => true).catch((e) => { if (e.message === "PAYMENT_FAILED") throw e; return false; });

export function Give({ c, code, stopped, onGiven }: { c: Collection; code: string; stopped: boolean; onGiven: () => void }) {
  const { t, rich, tr } = useText();
  const { status, shop, rpc, mobileMoney } = useData();
  const key = `gift:${c.ref}`;
  const [step, setStep] = useState<Step>({ at: "form" });
  const [way, setWay] = useState<"phone" | "balance">("phone");
  const [amount, setAmount] = useState(String(GIFT_PACKS[1]));
  const [phone, setPhone] = useState("");
  const settle = useCallback((next: Step) => { store.write(key, null); setStep(next); }, [key]);
  const given = useCallback((next: { ugx: number; signature: string; sure: boolean }) => { settle({ at: "given", ...next }); onGiven(); }, [settle, onGiven]);

  useEffect(() => {
    const pending = store.read(key);
    if (pending) setStep({ at: "waiting", pending });
  }, [key]);

  const pending = step.at === "waiting" ? step.pending : null;
  useEffect(() => {
    if (!pending || !rpc) return;
    let live = true;
    (async () => {
      try {
        for (let i = 0, misses = 0; i < 20 && live; i++) {
          if (i) await pause(3_000);
          let r;
          // A weak connection, or someone else giving at the same moment, is no reason to stop asking.
          try { r = await post("/api/collect/phone/status", { order: pending.order }); misses = 0; } catch (e) { if (++misses === 4) throw e; continue; }
          if (!live) return;
          if (r.status === "failed") return settle({ at: "form", problem: { message: "The payment was refused or timed out. Nothing was charged." } });
          if (r.status === "paid") {
            const sure = await landed(rpc, r.signature);
            return live && given({ ugx: pending.ugx, signature: r.signature, sure });
          }
        }
        if (live) setStep({ at: "stuck", pending, problem: "Mobile money hasn't confirmed this payment yet." });
      } catch (e) {
        if (live) setStep({ at: "stuck", pending, problem: toProblem(e).message });
      }
    })();
    return () => { live = false; };
  }, [pending, rpc, settle, given]);

  if (step.at === "given")
    return (
      <Card title={step.sure ? t("Thank you") : t("Almost there")} right={<TestBadge />}>
        <Note tone={step.sure ? "good" : "wait"}>
          {step.sure ? t("Your {amount} reached {by}.", { amount: ugx(step.ugx), by: c.by }) : t("Your {amount} was sent, but the network is slow to confirm it. Check the receipt before giving again.", { amount: ugx(step.ugx) })}{" "}
          <a className="whitespace-nowrap font-medium underline underline-offset-2" href={explorerTx(step.signature)} target="_blank" rel="noreferrer">{t("See receipt")}</a>
        </Note>
        <p className="text-sm text-[#aab7c0]">{rich("Your name isn't shown anywhere. If you'd like {by} to know it was you, send them your code: <b>{code}</b>", { b: (x) => <strong className="text-white">{x}</strong> }, { by: c.by, code: giftCode(step.signature) })}</p>
        <WhatsAppButton message={t("I gave {amount} for {title}. My code is {code}. (Practice version, no real money.)", { amount: ugx(step.ugx), title: c.title, code: giftCode(step.signature) })}>{t("Tell them on WhatsApp")}</WhatsAppButton>
        {!stopped && <button className={cls.outline} onClick={() => setStep({ at: "form" })}>{t("Give again")}</button>}
      </Card>
    );

  if (step.at === "waiting" || step.at === "stuck")
    return (
      <Card title={t("Mobile money")} right={<TestBadge />}>
        {step.at === "waiting" ? <Note tone="wait">{t("Waiting for {amount} from mobile money. Keep this page open, or come back to it on this phone.", { amount: ugx(step.pending.ugx) })}</Note> : (
          <>
            <Note tone="bad">{tr(step.problem)}</Note>
            <button className={cls.outline} onClick={() => setStep({ at: "waiting", pending: step.pending })}>{t("Check again")}</button>
            <button className={cls.link} onClick={() => settle({ at: "form" })}>{t("Forget this payment and start over")}</button>
          </>
        )}
      </Card>
    );

  if (stopped) return null;
  if (status === "closed") return <Note tone="plain">{t("Giving isn't switched on yet.")}</Note>;
  if (status === "error") return <Note tone="bad">{t("We can't reach the network right now. Please reload in a moment.")}</Note>;
  if (!shop || !rpc) return <Note tone="wait">{t("Loading…")}</Note>;

  const byPhone = mobileMoney && way === "phone";
  const n = readShillings(amount);
  const most = byPhone ? MAX_UGX : MAX_GIFT_UGX;
  const fits = n >= MIN_GIFT_UGX && n <= most;
  const busy = step.at === "paying";

  const byMobileMoney = async () => {
    setStep({ at: "paying" });
    try {
      const { order } = await post("/api/collect/phone", { code, phone, ugx: n });
      const next = { order, ugx: n };
      store.write(key, next);
      setStep({ at: "waiting", pending: next });
    } catch (e) { setStep({ at: "form", problem: toProblem(e) }); }
  };

  return (
    <Card title={t("Give")} right={<TestBadge />}>
      <div className="grid grid-cols-3 gap-2" role="group" aria-label={t("Amount in shillings")}>
        {GIFT_PACKS.map((p) => (
          <button key={p} aria-pressed={n === p} disabled={busy} onClick={() => setAmount(String(p))} className={pick(n === p)}>{p.toLocaleString("en-US")}</button>
        ))}
      </div>
      <label className="flex flex-col gap-1.5 text-sm text-[#aab7c0]">{t("Amount in shillings")}
        <input inputMode="numeric" value={amount} disabled={busy} onChange={(e) => setAmount(e.target.value)} className={cls.input} />
        <span className="text-xs text-[#94a3ad]">{fits ? t("About {dollars}", { dollars: usd(ugxToUsdc(n, shop.usdcDecimals), shop.usdcDecimals) }) : t("From {low} to {high}", { low: ugx(MIN_GIFT_UGX), high: ugx(most) })}</span>
      </label>
      {mobileMoney && (
        <div className="grid grid-cols-2 gap-2" role="group" aria-label={t("How to pay")}>
          <button aria-pressed={byPhone} disabled={busy} onClick={() => setWay("phone")} className={pick(byPhone)}>{t("Mobile money")}</button>
          <button aria-pressed={!byPhone} disabled={busy} onClick={() => setWay("balance")} className={pick(!byPhone)}>{t("My balance")}</button>
        </div>
      )}
      {byPhone ? (
        <>
          <label className="flex flex-col gap-1.5 text-sm text-[#aab7c0]">{t("Your mobile money number")}
            <input type="tel" inputMode="tel" autoComplete="tel" placeholder="0772 123 456" value={phone} disabled={busy} onChange={(e) => setPhone(e.target.value)} className={cls.input} />
          </label>
          <p className="text-xs text-[#94a3ad]">{t("No account needed. This is MTN's test system: no shillings leave your phone and no prompt arrives. We send your number to MTN and don't keep it.")}</p>
          <button className={cls.primary} onClick={byMobileMoney} disabled={busy || !fits || !normalizePhone(phone)}>{busy ? t("One moment…") : fits ? t("Give {amount}", { amount: ugx(n) }) : t("Give")}</button>
        </>
      ) : <FromBalance code={code} amount={fits ? n : null} shop={shop} rpc={rpc} busy={busy} setStep={setStep} onGiven={given} />}
      {step.at === "form" && step.problem && (
        <div aria-live="polite">
          <Note tone={step.problem.cancelled ? "plain" : "bad"}>
            {tr(step.problem.message)}{step.problem.action === "top-up" && <> <Link href="/top-up" className="underline">{t("Get test money")}</Link></>}
          </Note>
        </div>
      )}
      <p className="text-xs text-[#94a3ad]">{t(ONLY_GIVE, { by: c.by })}<InEnglish k={ONLY_GIVE} vars={{ by: c.by }} /></p>
    </Card>
  );
}

function FromBalance({ code, amount, shop, rpc, busy, setStep, onGiven }: {
  code: string; amount: number | null; shop: Shop; rpc: Rpc; busy: boolean;
  setStep: (s: Step) => void; onGiven: (g: { ugx: number; signature: string; sure: boolean }) => void;
}) {
  const { t } = useText();
  const { session } = useSession();
  const { balances, refresh } = useData();
  if (!session) return <SignIn title={t("Sign in to use your balance")} />;

  const give = async () => {
    if (!amount) return;
    setStep({ at: "paying" });
    try {
      const { transaction, order } = await post("/api/collect/give", { code, address: session.address, ugx: amount });
      const sent = await post("/api/collect/submit", { order, transaction: await signBuilt(session.signer, transaction) });
      onGiven({ ugx: amount, signature: sent.signature, sure: await landed(rpc, sent.signature) });
      refresh();
    } catch (e) { setStep({ at: "form", problem: toProblem(e) }); }
  };
  return (
    <>
      <p className="text-xs text-[#94a3ad]">{balances ? <>{t("You have {dollars} in test dollars.", { dollars: usd(balances.usdc, shop.usdcDecimals) })}</> : null}{t("No extra fees. We cover them. The public record shows your account number, not your name.")}</p>
      <button className={cls.primary} onClick={give} disabled={busy || !amount || !balances}>
        {busy ? (session.kind === "wallet" ? t("Confirm in your wallet…") : t("One moment…")) : amount ? t("Give {amount}", { amount: ugx(amount) }) : t("Give")}
      </button>
    </>
  );
}
