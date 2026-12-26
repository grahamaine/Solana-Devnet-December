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

export function ShareCollection({ code, title, by, target }: { code: string; title: string; by: string; target: number }) {
  const [origin, setOrigin] = useState("");
  useEffect(() => setOrigin(location.origin), []);
  return <ShareLink url={collectionLink(origin, code)} message={`${title}\nFrom ${by}.${target ? ` Target: ${ugx(target)}.` : ""} You can give here (practice version, no real money):`} />;
}

type Progress = { raised: number; count: number; more: boolean; stopped: boolean };

function Total({ target, progress, failed }: { target: number; progress: Progress | null; failed: boolean }) {
  if (failed && !progress) return <Note tone="bad">We couldn&apos;t load the total. Reload in a moment.</Note>;
  const percent = target && progress ? Math.floor((progress.raised / target) * 100) : 0;
  return (
    <div className="flex flex-col gap-2">
      <p className="text-sm text-[#aab7c0]">
        <strong className="block text-3xl font-semibold text-white" data-testid="raised">{progress ? `${progress.more ? "At least " : ""}${ugx(progress.raised)}` : "…"}</strong>
        {target ? `given so far, of ${ugx(target)}` : "given so far"}
      </p>
      {target > 0 && (
        <div role="progressbar" aria-label="Given so far" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.min(percent, 100)} className="h-2.5 overflow-hidden rounded-full bg-[#23264a]">
          <div className="h-full rounded-full bg-[#0af0f5]" style={{ width: `${Math.min(percent, 100)}%` }} />
        </div>
      )}
      <p className="text-xs text-[#94a3ad]">
        {!progress ? "\u00a0" : progress.count === 0 ? "No contributions yet" : `${progress.more ? "At least " : ""}${progress.count} contribution${progress.count === 1 ? "" : "s"}`}
        {target > 0 && progress && progress.count > 0 && ` · ${percent}%`}
      </p>
    </div>
  );
}

/** Only shown to the organiser: what came in, with the code each person can quote. */
function Received({ c, version }: { c: Details; version: number }) {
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
    <Card title="What came in">
      <p className="text-sm text-[#aab7c0]">Only you see this list here. There are no names: people can send you their code on WhatsApp so you know who gave.</p>
      {failed ? <Note tone="bad">We couldn&apos;t load the list. Reload in a moment.</Note>
        : !gifts ? <p className="text-sm text-[#aab7c0]">Loading…</p>
        : !gifts.length ? <p className="text-sm text-[#aab7c0]">Nothing yet.</p>
        : (
          <ul className="flex flex-col divide-y divide-[#23264a]" data-testid="received">
            {gifts.map((g) => (
              <li key={g.signature} className="flex items-center justify-between gap-3 py-3">
                <div>
                  <p className="text-sm font-medium text-white">Code {giftCode(g.signature)}</p>
                  <p className="text-xs text-[#94a3ad]">
                    {g.time && new Date(g.time * 1000).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" })}{" "}
                    <a className="underline underline-offset-2 hover:text-[#0af0f5]" href={explorerTx(g.signature)} target="_blank" rel="noreferrer">Receipt</a>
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

function Stop({ code, onStopped }: { code: string; onStopped: () => void }) {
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
    <Card title="Finished collecting?">
      <p className="text-sm text-[#aab7c0]">Stopping turns off giving for everyone who has the link. The total stays visible. You can&apos;t start it again.</p>
      {step === "idle" ? <button className={cls.outline} onClick={() => setStep("sure")}>Stop collecting</button> : (
        <div className="grid grid-cols-2 gap-3">
          <button className={cls.outline} disabled={step === "busy"} onClick={() => setStep("idle")}>Keep it open</button>
          <button className={cls.primary} disabled={step === "busy" || !rpc} onClick={stop}>{step === "busy" ? "One moment…" : "Yes, stop it"}</button>
        </div>
      )}
      {problem && <div aria-live="polite"><Note tone="bad">{problem}</Note></div>}
    </Card>
  );
}

export function Collection({ c, code }: { c: Details; code: string }) {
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
      <Note tone="bad">This is a practice page. No real money is collected here.</Note>
      <section className={`${cls.card} rise-in`}>
        <p className="text-xs font-medium uppercase tracking-wide text-[#94a3ad]">{KINDS[c.kind].name}</p>
        <h1 className="break-words font-display text-3xl font-semibold tracking-tight text-white">{c.title}</h1>
        <p className="break-words text-sm text-[#d5dde2]">Organised by {c.by}</p>
        {c.note && <p className="break-words text-sm leading-relaxed text-[#aab7c0]">{c.note}</p>}
        <Total target={c.target} progress={progress} failed={failed} />
      </section>
      {progress?.stopped && <Note tone="plain">This collection has stopped. Thank you to everyone who gave.</Note>}
      {mine ? (
        <>
          {!progress?.stopped && <Card title="Share your collection"><ShareCollection code={code} title={c.title} by={c.by} target={c.target} /></Card>}
          <Received c={c} version={version} />
          {progress && !progress.stopped && <Stop code={code} onStopped={reload} />}
        </>
      ) : <Give c={c} code={code} stopped={!!progress?.stopped} onGiven={reload} />}
    </div>
  );
}
