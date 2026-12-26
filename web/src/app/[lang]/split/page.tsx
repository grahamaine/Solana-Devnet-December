"use client";
import { useEffect, useState } from "react";
import Link from "@/components/Link";
import type { Signature } from "@solana/kit";
import { MoveStatus } from "@/components/MoveStatus";
import { NeedsAccount } from "@/components/SignIn";
import { Card, Note, PageTitle, cls } from "@/components/ui";
import { spendInstruction } from "@/lib/chain";
import { deviceStore } from "@/lib/client";
import { SPLIT_PRICE } from "@/lib/config";
import { FriendlyError, toProblem } from "@/lib/errors";
import { formatUnits, parseUnits } from "@/lib/format";
import { type SplitRequest, type SplitResult, namesFrom, normalizeSplit, splitFingerprint } from "@/lib/split";
import { useData } from "@/state/data";
import { useSession } from "@/state/session";
import { useMove } from "@/state/useMove";
import { useText } from "@/i18n/client";

type Paid = { signature: Signature; request: SplitRequest };
const store = deviceStore<Paid>(); // so a reload, or closing the app, never loses something already paid for
const money = (cents: number) => (cents / 100).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 });

function Result({ result, onAgain }: { result: SplitResult; onAgain: () => void }) {
  const { t } = useText();
  const [copied, setCopied] = useState(false);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(result.shares.map((s) => `${s.name}: ${money(s.cents)}`).join("\n"));
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {}
  };
  return (
    <Card title={t("Here's your split")}>
      <ul className="divide-y divide-[#23264a]" data-testid="result">
        {result.shares.map((s, i) => (
          <li key={i} className="flex justify-between py-2.5 text-base"><span className="text-[#d5dde2]">{s.name}</span><strong className="text-white">{money(s.cents)}</strong></li>
        ))}
      </ul>
      <p className="text-sm text-[#aab7c0]">{result.tipCents > 0 ? t("Total {amount}, including a {tip} tip.", { amount: money(result.totalCents), tip: money(result.tipCents) }) : t("Total {amount}.", { amount: money(result.totalCents) })}</p>
      <button className={cls.primary} onClick={copy}>{copied ? t("Copied") : t("Copy to share")}</button>
      <button className={cls.outline} onClick={onAgain}>{t("Split another bill")}</button>
    </Card>
  );
}

function Split() {
  const { t, rich, tr } = useText();
  const { shop, balances, status } = useData();
  const [total, setTotal] = useState("");
  const [tip, setTip] = useState(0);
  const [people, setPeople] = useState(["", ""]);
  const [paid, setPaid] = useState<Paid | null>(null);
  const [result, setResult] = useState<SplitResult | null>(null);
  const [fetching, setFetching] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const move = useMove();
  const { session } = useSession();
  const key = `paid-split:${session?.address}`; // each account on this device sees only its own
  const save = (p: Paid | null) => store.write(key, p);

  useEffect(() => setPaid(store.read(key)), [key]);

  const cents = parseUnits(total, 2);
  const names = namesFrom(people);
  const request = normalizeSplit({ totalCents: cents === null ? 0 : Number(cents), tipPercent: tip, people: names });
  const missing = "problem" in request ? request.problem : null;

  /** Collects the result for a payment. Safe to repeat: it never charges again. */
  const collect = async (p: Paid) => {
    setFetching(true);
    setProblem(null);
    try {
      const res = await fetch("/api/use", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(p) });
      const body = await res.json();
      if (!res.ok) {
        // The payment itself failed or doesn't match, so there is nothing left to collect.
        if (res.status === 402) { setPaid(null); save(null); }
        throw new FriendlyError(body.problem);
      }
      setResult(body.result);
      setPaid(null);
      save(null);
    } catch (e) { setProblem(toProblem(e).message); } finally { setFetching(false); }
  };

  const pay = async () => {
    if (!shop || "problem" in request) return;
    setProblem(null);
    const memo = await splitFingerprint(request);
    let sent: Paid | null = null;
    const ok = await move.run((_payer, user) => spendInstruction(shop, user, SPLIT_PRICE, memo), {
      onSent: (signature) => { sent = { signature, request }; setPaid(sent); save(sent); },
    });
    if (ok && sent) await collect(sent);
  };

  if (result) return <Result result={result} onAgain={() => { setResult(null); setTotal(""); setPeople(["", ""]); setTip(0); move.reset(); }} />;
  if (status === "closed") return <Note tone="bad">{t("The shop isn't open yet. Please come back soon.")}</Note>;
  if (status === "error") return <Note tone="bad">{t("We can't reach the network right now. Please reload in a moment.")}</Note>;

  const busy = move.busy || fetching;
  const noCredits = !busy && balances !== null && balances.credits < SPLIT_PRICE;
  const touched = total !== "" || people.some(Boolean);
  return (
    <Card title={t("Your bill")} right={balances && shop && <span className="text-sm text-[#aab7c0]">{rich("<b>{credits}</b> credits left", { b: (c) => <strong className="text-white">{c}</strong> }, { credits: formatUnits(balances.credits, shop.creditDecimals) })}</span>}>
      {paid && !busy && (
        <Note tone="plain">{t("You've already paid for a split.")} <button className={`${cls.link} underline`} onClick={() => collect(paid)}>{t("Get your result")}</button></Note>
      )}
      <label className="flex flex-col gap-1.5 text-sm text-[#d5dde2]">{t("Bill total")}
        <input inputMode="decimal" placeholder="84.50" className={cls.input} value={total} disabled={busy} onChange={(e) => setTotal(e.target.value)} />
      </label>
      <fieldset disabled={busy}>
        <legend className="mb-1.5 text-sm text-[#d5dde2]">{t("Tip")}</legend>
        <div className="grid grid-cols-4 gap-2">
          {[0, 5, 10, 15].map((p) => (
            <button key={p} type="button" aria-pressed={tip === p} onClick={() => setTip(p)} className={`min-h-11 rounded-xl border text-sm ${tip === p ? "border-[#0af0f5] bg-[#0af0f5]/10 text-white" : "border-[#23264a] bg-[#02020c]/80 text-[#d5dde2]"}`}>{p === 0 ? t("None") : `${p}%`}</button>
          ))}
        </div>
      </fieldset>
      <fieldset className="flex flex-col gap-2" disabled={busy}>
        <legend className="mb-1.5 text-sm text-[#d5dde2]">{t("Who's sharing?")}</legend>
        {people.map((p, i) => (
          <div key={i} className="flex gap-2">
            <input aria-label={t("Person {n}", { n: i + 1 })} placeholder={i === 0 ? t("Your name") : t("Person {n}", { n: i + 1 })} maxLength={300} className={`${cls.input} flex-1`} value={p} onChange={(e) => setPeople((l) => l.map((x, j) => (j === i ? e.target.value : x)))} />
            {people.length > 2 && <button type="button" aria-label={t("Remove person {n}", { n: i + 1 })} className={cls.secondary} onClick={() => setPeople((l) => l.filter((_, j) => j !== i))}>{t("Remove")}</button>}
          </div>
        ))}
        {people.length < 20 && <button type="button" className={`${cls.link} self-start py-1`} onClick={() => setPeople((l) => [...l, ""])}>{t("+ Add a person")}</button>}
        {names.length > 1 && <p className="text-sm text-[#aab7c0]">{t("Splitting between {n} people: {names}", { n: names.length, names: names.join(", ") })}</p>}
      </fieldset>
      {noCredits ? (
        <><Note tone="plain">{t("You need 1 credit for this.")}</Note><Link href="/top-up" className={cls.primary}>{t("Top up your balance")}</Link></>
      ) : (
        <button className={cls.primary} disabled={!!missing || busy || !shop || !balances} onClick={pay}>{fetching ? t("Working it out…") : move.busy ? t("One moment…") : t("Split it for 1 credit")}</button>
      )}
      {missing && touched && !noCredits && <p className="text-center text-sm text-[#aab7c0]">{tr(missing)}</p>}
      <MoveStatus state={move.state} done={t("Paid with 1 credit.")} />
      {problem && <Note tone="bad">{tr(problem)}</Note>}
    </Card>
  );
}

export default function Page() {
  const { t } = useText();
  return (
    <div className="flex flex-col gap-5">
      <PageTitle title={t("Split a bill")}>{t("Add the total and who was there. We work out each share, to the cent.")}</PageTitle>
      <NeedsAccount why={t("Sign in to split a bill")}><Split /></NeedsAccount>
    </div>
  );
}
