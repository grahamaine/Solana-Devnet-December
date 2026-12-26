"use client";
import { useCallback, useEffect, useState } from "react";
import { type Collection as Details, type Gift, KINDS, collectionLabel, collectionLink, giftCode, loadGifts, readGift } from "@/lib/collections";
import { post, signBuilt } from "@/lib/client";
import { signature } from "@solana/kit";
import { waitForConfirmation } from "@/lib/chain";
import { explorerTx } from "@/lib/config";
import { toProblem } from "@/lib/errors";
import { ugx } from "@/lib/mobile-money";
import { useData } from "@/state/data";
import { useSession } from "@/state/session";
import { Give } from "./Give";
import { ShareLink } from "./ShareLink";
import { Card, Note, cls } from "./ui";
import { InEnglish, useText } from "@/i18n/client";

export function ShareCollection({ code, title, by, target }: { code: string; title: string; by: string; target: number }) {
  const { t } = useText();
  const [origin, setOrigin] = useState("");
  useEffect(() => setOrigin(location.origin), []);
  return <ShareLink url={collectionLink(origin, code)} message={`${title}\n${t("From {by}.", { by })}${target ? ` ${t("Target: {amount}.", { amount: ugx(target) })}` : ""} ${t("You can give here (practice version, no real money):")}`} />;
}

type Progress = { raised: number; count: number; more: boolean; stopped: boolean };

function Total({ target, progress, failed }: { target: number; progress: Progress | null; failed: boolean }) {
  const { t } = useText();
  if (failed && !progress) return <Note tone="bad">{t("We couldn't load the total. Reload in a moment.")}</Note>;
  const atLeast = (what: string) => (progress?.more ? t("At least {amount}", { amount: what }) : what);
  const percent = target && progress ? Math.floor((progress.raised / target) * 100) : 0;
  return (
    <div className="flex flex-col gap-2">
      <p className="text-sm text-[#aab7c0]">
        <strong className="block text-3xl font-semibold text-white" data-testid="raised">{progress ? atLeast(ugx(progress.raised)) : "…"}</strong>
        {target ? t("given so far, of {amount}", { amount: ugx(target) }) : t("given so far")}
      </p>
      {target > 0 && (
        <div role="progressbar" aria-label={t("Given so far")} aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.min(percent, 100)} className="h-2.5 overflow-hidden rounded-full bg-[#23264a]">
          <div className="h-full rounded-full bg-[#0af0f5]" style={{ width: `${Math.min(percent, 100)}%` }} />
        </div>
      )}
      <p className="text-xs text-[#94a3ad]">
        {!progress ? "\u00a0" : progress.count === 0 ? t("No contributions yet") : atLeast(progress.count === 1 ? t("1 contribution") : t("{n} contributions", { n: progress.count }))}
        {target > 0 && progress && progress.count > 0 && ` · ${percent}%`}
      </p>
    </div>
  );
}

/** Only shown to the organiser: what came in, with the code each person can quote. */
function Received({ c, version }: { c: Details; version: number }) {
  const { t, when } = useText();
  const { rpc, sponsor, shop } = useData();
  const [gifts, setGifts] = useState<Gift[] | null>(null);
  const [failed, setFailed] = useState(false);
  const mint = shop?.usdcMint;
  const decimals = shop?.usdcDecimals;
  useEffect(() => {
    if (!rpc || !sponsor || !mint || decimals === undefined) return;
    let live = true;
    setFailed(false);
    collectionLabel(sponsor, c.ref)
      .then((label) => loadGifts(rpc, label, (s) => readGift(rpc, s, sponsor, c.to, mint, decimals)))
      .then((r) => live && setGifts(r.gifts))
      .catch((e) => { console.warn(e); if (live) setFailed(true); });
    return () => { live = false; };
  }, [rpc, sponsor, mint, decimals, c, version]);
  return (
    <Card title={t("What came in")}>
      <p className="text-sm text-[#aab7c0]">{t("Only you see this list here. There are no names: people can send you their code on WhatsApp so you know who gave.")}</p>
      {failed ? <Note tone="bad">{t("We couldn't load the list. Reload in a moment.")}</Note>
        : !gifts ? <p className="text-sm text-[#aab7c0]">{t("Loading…")}</p>
        : !gifts.length ? <p className="text-sm text-[#aab7c0]">{t("Nothing yet.")}</p>
        : (
          <ul className="flex flex-col divide-y divide-[#23264a]" data-testid="received">
            {gifts.map((g) => (
              <li key={g.signature} className="flex items-center justify-between gap-3 py-3">
                <div>
                  <p className="text-sm font-medium text-white">{t("Code {code}", { code: giftCode(g.signature) })}</p>
                  <p className="text-xs text-[#94a3ad]">
                    {g.time && when(g.time)}{" "}
                    <a className="underline underline-offset-2 hover:text-[#0af0f5]" href={explorerTx(g.signature)} target="_blank" rel="noreferrer">{t("Receipt")}</a>
                  </p>
                </div>
                <span className="whitespace-nowrap text-sm font-semibold text-emerald-300">+{ugx(g.ugx)}</span>
              </li>
            ))}
          </ul>
        )}
    </Card>
  );
}

const STOPPING = "Stopping turns off giving for everyone who has the link. The total stays visible. You can't start it again.";
function Stop({ code, onStopped }: { code: string; onStopped: () => void }) {
  const { t, tr } = useText();
  const { session } = useSession();
  const { rpc } = useData();
  const [step, setStep] = useState<"idle" | "sure" | "busy">("idle");
  const [problem, setProblem] = useState<string | null>(null);
  const stop = async () => {
    setStep("busy");
    setProblem(null);
    try {
      const { transaction, order } = await post("/api/collect/stop", { code });
      const sent = await post("/api/collect/submit", { order, transaction: await signBuilt(session!.signer, transaction) });
      await waitForConfirmation(rpc!, signature(sent.signature));
      onStopped();
    } catch (e) { setProblem(toProblem(e).message); setStep("idle"); }
  };
  return (
    <Card title={t("Finished collecting?")}>
      <p className="text-sm text-[#aab7c0]">{t(STOPPING)}<InEnglish k={STOPPING} /></p>
      {step === "idle" ? <button className={cls.outline} onClick={() => setStep("sure")}>{t("Stop collecting")}</button> : (
        <div className="grid grid-cols-2 gap-3">
          <button className={cls.outline} disabled={step === "busy"} onClick={() => setStep("idle")}>{t("Keep it open")}</button>
          <button className={cls.primary} disabled={step === "busy" || !rpc} onClick={stop}>{step === "busy" ? t("One moment…") : t("Yes, stop it")}</button>
        </div>
      )}
      {problem && <div aria-live="polite"><Note tone="bad">{tr(problem)}</Note></div>}
    </Card>
  );
}

export function Collection({ c, code }: { c: Details; code: string }) {
  const { t } = useText();
  const { session } = useSession();
  const [progress, setProgress] = useState<Progress | null>(null);
  const [failed, setFailed] = useState(false);
  const [version, setVersion] = useState(0);
  const reload = useCallback(() => setVersion((v) => v + 1), []);
  useEffect(() => {
    let live = true;
    setFailed(false);
    post("/api/collect/progress", { code }).then((p) => live && setProgress(p)).catch((e) => { console.warn(e); if (live) setFailed(true); });
    return () => { live = false; };
  }, [code, version]);
  const mine = session?.address === c.to;

  return (
    <div className="flex flex-col gap-5">
      <Note tone="bad">{t("This is a practice page. No real money is collected here.")}</Note>
      <section className={`${cls.card} rise-in`}>
        <p className="text-xs font-medium uppercase tracking-wide text-[#94a3ad]">{t(KINDS[c.kind].name)}</p>
        <h1 className="break-words font-display text-3xl font-semibold tracking-tight text-white">{c.title}</h1>
        <p className="break-words text-sm text-[#d5dde2]">{t("Organised by {by}", { by: c.by })}</p>
        {c.note && <p className="break-words text-sm leading-relaxed text-[#aab7c0]">{c.note}</p>}
        <Total target={c.target} progress={progress} failed={failed} />
      </section>
      {progress?.stopped && <Note tone="plain">{t("This collection has stopped. Thank you to everyone who gave.")}</Note>}
      {mine ? (
        <>
          {!progress?.stopped && <Card title={t("Share your collection")}><ShareCollection code={code} title={c.title} by={c.by} target={c.target} /></Card>}
          <Received c={c} version={version} />
          {progress && !progress.stopped && <Stop code={code} onStopped={reload} />}
        </>
      ) : <Give c={c} code={code} stopped={!!progress?.stopped} onGiven={reload} />}
    </div>
  );
}
