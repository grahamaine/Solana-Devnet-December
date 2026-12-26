"use client";
import { useCallback, useEffect, useState } from "react";
import { signature } from "@solana/kit";
import { type Shop, topUpInstruction, waitForConfirmation } from "@/lib/chain";
import { explorerTx } from "@/lib/config";
import { toProblem } from "@/lib/errors";
import { deviceStore, pause, post } from "@/lib/client";
import { formatUnits, usd } from "@/lib/format";
import { UGX_PACKS, normalizePhone, ugx, ugxToUsdc } from "@/lib/mobile-money";
import { quote } from "@/lib/quote";
import { useData } from "@/state/data";
import { useSession } from "@/state/session";
import { useMove } from "@/state/useMove";
import { MoveStatus } from "./MoveStatus";
import { Card, Note, TestBadge, cls } from "./ui";
import { useText } from "@/i18n/client";

/** Kept on this device until it's settled, so a reload never loses a payment. */
type Pending = { order: string; ugx: number };
const store = deviceStore<Pending>();
type Step =
  | { at: "form"; problem?: string }
  | { at: "asking" }
  | { at: "waiting"; pending: Pending }
  | { at: "stuck"; pending: Pending; problem: string }
  | { at: "paid"; ugx: number; signature: string };

export function MobileMoney({ shop }: { shop: Shop }) {
  const { t, tr } = useText();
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
      <Card title={t("Mobile money")}>
        {move.state.step !== "done" && (
          <>
            <Note tone="good">
              {t("{amount} received. {dollars} is in your account.", { amount: ugx(step.ugx), dollars: usd(dollars(step.ugx), shop.usdcDecimals) })}{" "}
              <a className="whitespace-nowrap font-medium underline underline-offset-2" href={explorerTx(step.signature)} target="_blank" rel="noreferrer">{t("See receipt")}</a>
            </Note>
            <button className={cls.primary} disabled={move.busy || shop.paused}
              onClick={() => move.run((payer, buyer) => topUpInstruction(shop, payer, buyer, dollars(step.ugx), creditsFor(step.ugx)))}>
              {move.busy ? t("One moment…") : t("Turn it into {credits} credits", { credits: credits(step.ugx) })}
            </button>
          </>
        )}
        <MoveStatus state={move.state} done={t("{credits} credits added.", { credits: credits(step.ugx) })} />
      </Card>
    );

  if (step.at === "waiting" || step.at === "stuck")
    return (
      <Card title={t("Mobile money")}>
        {step.at === "waiting" ? <Note tone="wait">{t("Waiting for {amount} from mobile money. You can leave this page and come back.", { amount: ugx(step.pending.ugx) })}</Note> : (
          <>
            <Note tone="bad">{tr(step.problem)}</Note>
            <button className={cls.outline} onClick={() => setStep({ at: "waiting", pending: step.pending })}>{t("Check again")}</button>
            <button className={cls.link} onClick={() => settle({ at: "form" })}>{t("Forget this payment and start over")}</button>
          </>
        )}
      </Card>
    );

  const busy = step.at === "asking";
  return (
    <Card title={t("Pay with mobile money")} right={<TestBadge />}>
      <p className="text-sm text-[#aab7c0]">{t("This uses MTN's test system. No real shillings leave your phone, and you won't get a prompt: it approves by itself.")}</p>
      <div className="grid grid-cols-2 gap-2" role="group" aria-label={t("Amount in shillings")}>
        {UGX_PACKS.map((n) => (
          <button key={n} aria-pressed={amount === n} disabled={busy} onClick={() => setAmount(n)}
            className={`flex flex-col items-center rounded-2xl border py-3 transition ${amount === n ? "border-[#0af0f5] bg-[#0af0f5]/10" : "border-[#23264a] bg-[#02020c]/80 hover:border-[#0af0f5]/45"}`}>
            <span className="text-lg font-semibold text-white">{ugx(n)}</span>
            <span className="text-xs text-[#aab7c0]">{t("{credits} credits", { credits: credits(n) })}</span>
          </button>
        ))}
      </div>
      <label className="flex flex-col gap-1.5 text-sm text-[#aab7c0]">{t("Mobile money number")}
        <input type="tel" inputMode="tel" autoComplete="tel" placeholder="0772 123 456" value={phone} disabled={busy} onChange={(e) => setPhone(e.target.value)} className={cls.input} />
      </label>
      <button className={cls.primary} onClick={ask} disabled={busy || !normalizePhone(phone) || shop.paused}>{busy ? t("One moment…") : t("Pay {amount}", { amount: ugx(amount) })}</button>
      {step.at === "form" && step.problem && <div aria-live="polite"><Note tone="bad">{tr(step.problem)}</Note></div>}
    </Card>
  );
}
