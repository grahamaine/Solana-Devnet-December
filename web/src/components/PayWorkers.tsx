"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import Link from "@/components/Link";
import type { Shop } from "@/lib/chain";
import { deviceStore, pause, signBuilt } from "@/lib/client";
import { explorerTx } from "@/lib/config";
import { FriendlyError, type Problem, toProblem } from "@/lib/errors";
import { shortAddr, usd } from "@/lib/format";
import { ugx } from "@/lib/mobile-money";
import {
  MAX_PEOPLE, type PersonStatus, type Row, checkList, emptyRow, isBlank, isPhone, nextNote, readPasted, readUgx, rowProblems, toPayee, totalCost,
} from "@/lib/pay-list";
import { useData } from "@/state/data";
import { useSession } from "@/state/session";
import { Card, Note, TestBadge, cls } from "./ui";
import { InEnglish, useText } from "@/i18n/client";
import { LANGUAGES } from "@/i18n/languages";

type Person = { name: string; to: string; ugx: number; status: PersonStatus };
/** A list that was sent. Kept on this device from before it leaves, so a reload never loses it. */
type Run = { ref: string; order: string; day: string; note: string; people: Person[]; signature?: string; already?: boolean };
type Draft = { rows: Row[]; day: string; note: string };

const drafts = deviceStore<Draft>();
const runsStore = deviceStore<Run[]>();
const KEEP = 12;
const finished = (r: Run) => !!r.signature && r.people.every((p) => p.status !== "waiting");

const today = () => { const d = new Date(); return new Date(d.getTime() - d.getTimezoneOffset() * 60_000).toISOString().slice(0, 10); };
const newDraft = (): Draft => ({ rows: [emptyRow(), emptyRow()], day: today(), note: "" });
const showPhone = (to: string) => to.replace(/^256(\d{3})(\d{3})(\d{3})$/, "0$1 $2 $3");
const kept = (r: Run) => r.people.filter((p) => p.status !== "returned");
const sum = (l: { ugx: number }[]) => l.reduce((a, p) => a + p.ugx, 0);

/** Text for this page, with the pieces it says again and again. */
function useWords() {
  const { lang, t, tr } = useText();
  return {
    t, tr,
    dayName: (day: string) => new Date(`${day}T12:00:00`).toLocaleDateString(LANGUAGES[lang].locale ?? "en-GB", { day: "numeric", month: "short", year: "numeric" }),
    showTo: (to: string) => (isPhone(to) ? showPhone(to) : t("Account {account}", { account: shortAddr(to) })),
    people: (n: number) => (n === 1 ? t("1 person") : t("{n} people", { n })),
  };
}

const post = async (path: string, body: unknown) => {
  const res = await fetch(path, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
  const json = await res.json();
  if (!res.ok) throw Object.assign(new FriendlyError(json.problem), { unknown: json.unknown as string[] | undefined });
  return json;
};

export function PayWorkers({ shop, usdc }: { shop: Shop; usdc: bigint }) {
  const { session } = useSession();
  // A different account starts from its own lists.
  return <Lists key={session!.address} shop={shop} usdc={usdc} user={session!.address} />;
}

function Lists({ shop, usdc, user }: { shop: Shop; usdc: bigint; user: string }) {
  const { t, tr, dayName, showTo, people } = useWords();
  const { session } = useSession();
  const { refresh } = useData();
  const [draft, setDraft] = useState<Draft>(newDraft);
  const [runs, setRuns] = useState<Run[]>([]);
  const [open, setOpen] = useState<string | null>(null);
  const [step, setStep] = useState<"list" | "check" | "paying">("list");
  const [problem, setProblem] = useState<Problem | null>(null);
  const [unknown, setUnknown] = useState<string[]>([]);
  const running = useRef(false);
  const latest = useRef<Run[]>([]);
  const [draftKey, runsKey] = [`pay-workers:list:${user}`, `pay-workers:runs:${user}`];

  useEffect(() => {
    const kept = drafts.read(draftKey);
    if (kept) setDraft({ ...kept, day: today() }); // the same people again, but for today
    latest.current = runsStore.read(runsKey) ?? [];
    setRuns(latest.current);
    setOpen(latest.current.find((r) => !finished(r))?.ref ?? null);
  }, [draftKey, runsKey]);

  useEffect(() => { window.scrollTo({ top: 0 }); }, [open, step === "list"]); // each screen starts at its top on a phone

  const edit = (d: Draft) => { setDraft(d); setProblem(null); setUnknown([]); drafts.write(draftKey, d); };
  const saveRuns = useCallback((next: Run[]) => {
    latest.current = next.slice(0, KEEP);
    setRuns(latest.current);
    runsStore.write(runsKey, latest.current);
  }, [runsKey]);
  const update = useCallback((run: Run) => saveRuns(latest.current.map((r) => (r.ref === run.ref ? run : r))), [saveRuns]);
  const forget = useCallback((ref: string) => { saveRuns(latest.current.filter((r) => r.ref !== ref)); setOpen(null); }, [saveRuns]);

  const rows = draft.rows.filter((r) => !isBlank(r));
  const fine = rowProblems(rows, user).every((p) => !p);
  const list = checkList({ day: draft.day, note: draft.note, people: fine ? rows.map(toPayee) : [] }, user);

  const pay = async () => {
    if ("problem" in list || running.current) return; // no double submits
    running.current = true;
    setStep("paying");
    setProblem(null);
    let sent: Run | null = null;
    try {
      const built = await post("/api/pay-list", { address: user, list });
      const run: Run = {
        ref: built.ref, order: built.order, day: list.day, note: list.note, already: built.already,
        people: list.people.map((p, i) => ({ ...p, name: rows[i].name.trim(), status: "waiting" })),
      };
      const keep = () => { sent = run; saveRuns([run, ...latest.current.filter((r) => r.ref !== run.ref)]); }; // before it leaves, so it can't be lost
      if (built.already) keep();
      else {
        const transaction = await signBuilt(session!.signer, built.transaction);
        keep();
        await post("/api/pay-list/pay", { order: built.order, transaction });
      }
      setOpen(run.ref);
      setStep("list");
    } catch (e) {
      const p = toProblem(e);
      const left = sent as Run | null;
      // Once it may have left, only the network can say what happened. "Not enough money" is the one sure no.
      if (left && p.action !== "top-up") { setOpen(left.ref); setStep("list"); }
      else {
        if (left) forget(left.ref);
        setUnknown((e as { unknown?: string[] }).unknown ?? []);
        setProblem(p);
        setStep((e as { unknown?: string[] }).unknown ? "list" : "check");
      }
    } finally {
      running.current = false;
    }
  };

  const shown = runs.find((r) => r.ref === open);
  if (shown)
    return (
      <RunCard
        key={shown.ref} run={shown} onUpdate={update} onSettled={refresh}
        onGone={() => { forget(shown.ref); setProblem({ message: "That payment didn't go through in time. Nobody was paid and nothing was charged." }); }}
        onBack={() => { update({ ...shown, already: undefined }); setOpen(null); }}
        onRetry={(missed) => {
          edit({ rows: missed.map((p) => ({ name: p.name, to: isPhone(p.to) ? showPhone(p.to) : p.to, amount: p.ugx.toLocaleString("en-US") })), day: shown.day, note: nextNote(shown.note) });
          setOpen(null);
        }}
      />
    );

  if (step !== "list" && !("problem" in list)) {
    const paidBefore = list.people.flatMap((p, i) => {
      const was = runs.find((r) => r.signature && r.day === list.day && r.people.some((x) => x.to === p.to && x.status !== "returned"));
      return was ? [rows[i].name.trim() || showTo(p.to)] : [];
    });
    return (
      <CheckCard
        list={list} names={rows.map((r) => r.name.trim())} total={totalCost(list.people, shop.usdcDecimals)} shop={shop} usdc={usdc}
        paidBefore={paidBefore} busy={step === "paying"} wallet={session!.kind === "wallet"} problem={problem}
        onBack={() => { setStep("list"); setProblem(null); }} onPay={pay}
      />
    );
  }

  return (
    <>
      <ListForm draft={draft} user={user} unknown={unknown} onEdit={edit} next={() => { setStep("check"); setProblem(null); }} ready={!("problem" in list)} why={"problem" in list ? list.problem : null} />
      {problem && <div aria-live="polite"><Note tone={problem.cancelled ? "plain" : "bad"}>{tr(problem.message)}</Note></div>}
      {runs.length > 0 && (
        <Card title={t("Lists you've paid")}>
          <ul className="divide-y divide-[#23264a]">
            {runs.map((r) => (
              <li key={r.ref}>
                <button className="flex min-h-12 w-full items-center justify-between gap-3 py-2 text-left text-sm" onClick={() => setOpen(r.ref)}>
                  <span className="min-w-0"><span className="text-white">{dayName(r.day)}</span>{r.note && <span className="block truncate text-xs text-[#aab7c0]">{r.note}</span>}</span>
                  <span className="shrink-0 text-right text-[#d5dde2]">{ugx(sum(kept(r)))}<span className="block text-xs text-[#94a3ad]">{!finished(r) ? t("Not finished") : kept(r).length < r.people.length ? t("{n} of {total} paid", { n: kept(r).length, total: r.people.length }) : people(r.people.length)}</span></span>
                </button>
              </li>
            ))}
          </ul>
        </Card>
      )}
    </>
  );
}

function ListForm({ draft, user, unknown, onEdit, next, ready, why }: {
  draft: Draft; user: string; unknown: string[]; onEdit: (d: Draft) => void; next: () => void; ready: boolean; why: string | null;
}) {
  const { t, tr, people } = useWords();
  const [pasting, setPasting] = useState<string | null>(null);
  const [typing, setTyping] = useState<number | null>(null); // the line being typed: don't complain about it yet
  const { rows } = draft;
  const used = rows.filter((r) => !isBlank(r));
  const problems = rowProblems(used, user);
  const setRow = (i: number, patch: Partial<Row>) => onEdit({ ...draft, rows: rows.map((r, j) => (j === i ? { ...r, ...patch } : r)) });
  const total = used.reduce((a, r) => a + (readUgx(r.amount) ?? 0), 0);
  const firstAmount = used[0]?.amount.trim();

  const addPasted = () => {
    const found = readPasted(pasting ?? "");
    onEdit({ ...draft, rows: [...used, ...found].slice(0, MAX_PEOPLE) });
    setPasting(null);
  };

  return (
    <Card title={t("Who are you paying?")} right={<TestBadge />}>
      <p className="text-sm text-[#aab7c0]">{t("This uses MTN's test system, so no phone is really paid. You pay with your test dollars.")}</p>
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="flex flex-col gap-1.5 text-sm text-[#aab7c0]">{t("Day worked")}
          <input type="date" value={draft.day} onChange={(e) => onEdit({ ...draft, day: e.target.value })} className={cls.input} />
        </label>
        <label className="flex flex-col gap-1.5 text-sm text-[#aab7c0]">{t("What for (optional)")}
          <input value={draft.note} maxLength={40} placeholder={t("Weeding")} onChange={(e) => onEdit({ ...draft, note: e.target.value })} className={cls.input} />
        </label>
      </div>
      <ol className="flex flex-col gap-3">
        {rows.map((r, i) => {
          const at = used.indexOf(r);
          const wrong = at < 0 ? null : unknown.includes(r.to.trim()) ? "This account hasn't been opened here. Check it, or use a phone number" : problems[at];
          const complain = wrong && (typing !== i || unknown.length > 0);
          return (
            <li key={i} className="flex flex-col gap-2 rounded-2xl border border-[#23264a] bg-[#02020c]/50 p-3" onFocus={() => setTyping(i)} onBlur={() => setTyping(null)}>
              <div className="flex items-center gap-2">
                <span className="w-5 shrink-0 text-xs text-[#94a3ad]">{i + 1}</span>
                <input aria-label={t("Name, line {n}", { n: i + 1 })} placeholder={t("Name")} maxLength={40} value={r.name} onChange={(e) => setRow(i, { name: e.target.value })} className={`${cls.input} flex-1`} />
                {rows.length > 1 && <button className={`${cls.secondary} min-h-11`} aria-label={t("Remove line {n}", { n: i + 1 })} onClick={() => onEdit({ ...draft, rows: rows.filter((_, j) => j !== i) })}>{t("Remove")}</button>}
              </div>
              <div className="flex gap-2 pl-7">
                <input aria-label={t("Phone or account, line {n}", { n: i + 1 })} placeholder="0772 123 456" value={r.to} onChange={(e) => setRow(i, { to: e.target.value })} className={`${cls.input} flex-[3]`} />
                <input aria-label={t("Shillings, line {n}", { n: i + 1 })} inputMode="numeric" placeholder="15,000" value={r.amount} onChange={(e) => setRow(i, { amount: e.target.value })} className={`${cls.input} flex-[2] text-right`} />
              </div>
              {complain && <p className="pl-7 text-xs text-amber-200">{tr(wrong)}</p>}
            </li>
          );
        })}
      </ol>
      <div className="flex flex-wrap gap-x-5 gap-y-1">
        {rows.length < MAX_PEOPLE && <button className={`${cls.link} py-2`} onClick={() => onEdit({ ...draft, rows: [...rows, emptyRow()] })}>{t("+ Add a person")}</button>}
        {pasting === null && <button className={`${cls.link} py-2`} onClick={() => setPasting("")}>{t("Paste a list")}</button>}
        {used.length > 1 && firstAmount && <button className={`${cls.link} py-2`} onClick={() => onEdit({ ...draft, rows: used.map((r) => ({ ...r, amount: firstAmount })) })}>{t("Pay everyone {amount}", { amount: firstAmount })}</button>}
        {used.length > 0 && <button className={`${cls.link} py-2`} onClick={() => onEdit(newDraft())}>{t("Clear")}</button>}
      </div>
      {pasting !== null && (
        <div className="flex flex-col gap-2">
          <label className="flex flex-col gap-1.5 text-sm text-[#aab7c0]">{t("One person on each line: name, phone, shillings")}
            <textarea rows={5} autoFocus value={pasting} onChange={(e) => setPasting(e.target.value)} placeholder={"Okello 0772 123 456 15,000\nNakato 0782 555 010 12,000"} className={cls.input} />
          </label>
          <div className="grid grid-cols-2 gap-2">
            <button className={cls.outline} onClick={() => setPasting(null)}>{t("Cancel")}</button>
            <button className={cls.outline} disabled={!pasting.trim()} onClick={addPasted}>{t("Add to the list")}</button>
          </div>
          {used.length + readPasted(pasting).length > MAX_PEOPLE && <p className="text-xs text-amber-200">{t("Only the first {n} people fit. Pay the rest as a second list.", { n: MAX_PEOPLE })}</p>}
        </div>
      )}
      <p className="flex items-center justify-between border-t border-[#23264a] pt-3 text-sm text-[#aab7c0]">{people(used.length)} <strong className="text-lg text-white">{ugx(total)}</strong></p>
      <button className={cls.primary} disabled={!ready} onClick={next}>{t("Check the list")}</button>
      {!ready && used.length > 0 && <p className="text-center text-sm text-[#aab7c0]">{problems.some(Boolean) ? t("Fix the lines above to continue.") : why && tr(why)}</p>}
      <p className="text-xs text-[#94a3ad]">{t("Your list and the names stay on this device. Nobody is paid until you approve the next screen.")}</p>
    </Card>
  );
}

const PAID_BEFORE = "You've already paid {names} for {day}. Tick this if you mean to pay them again.";

function CheckCard({ list, names, total, shop, usdc, paidBefore, busy, wallet, problem, onBack, onPay }: {
  list: { day: string; note: string; people: { to: string; ugx: number }[] }; names: string[]; total: bigint; shop: Shop; usdc: bigint;
  paidBefore: string[]; busy: boolean; wallet: boolean; problem: Problem | null; onBack: () => void; onPay: () => void;
}) {
  const { t, tr, dayName, showTo, people } = useWords();
  const [again, setAgain] = useState(false);
  const short = usdc < total;
  return (
    <Card title={t("Is this right?")} right={<TestBadge />}>
      <p className="text-sm text-[#aab7c0]">{t("For {what}. Read each number back to the person if you can.", { what: `${dayName(list.day)}${list.note && `, ${list.note}`}` })}</p>
      <ul className="divide-y divide-[#23264a]">
        {list.people.map((p, i) => (
          <li key={p.to} className="flex items-center justify-between gap-3 py-2.5">
            <span className="min-w-0"><span className="block truncate text-white">{names[i] || t("No name")}</span><span className="break-all text-sm text-[#aab7c0]">{isPhone(p.to) ? showTo(p.to) : p.to}</span></span>
            <strong className="shrink-0 text-white">{ugx(p.ugx)}</strong>
          </li>
        ))}
      </ul>
      <p className="flex items-center justify-between border-t border-[#23264a] pt-3 text-sm text-[#aab7c0]">
        <span>{t("Total for {people}", { people: people(list.people.length) })}</span>
        <span className="text-right"><strong className="block text-lg text-white">{ugx(sum(list.people))}</strong>{t("{dollars} of your {balance}", { dollars: usd(total, shop.usdcDecimals), balance: usd(usdc, shop.usdcDecimals) })}</span>
      </p>
      {paidBefore.length > 0 && (
        <label className="flex items-start gap-3 rounded-xl border border-amber-500/30 bg-amber-500/10 px-3 py-3 text-sm text-amber-200">
          <input type="checkbox" className="mt-0.5 h-5 w-5 shrink-0" checked={again} disabled={busy} onChange={(e) => setAgain(e.target.checked)} />
          <span>{t(PAID_BEFORE, { names: paidBefore.join(", "), day: dayName(list.day) })}<InEnglish k={PAID_BEFORE} vars={{ names: paidBefore.join(", "), day: dayName(list.day) }} /></span>
        </label>
      )}
      {short && !busy && <Note tone="plain">{t("That's more than you have.")} <Link href="/top-up" className={`${cls.link} underline`}>{t("Get test money")}</Link></Note>}
      {/* Stays on when short: a list already paid from another phone opens here at no cost, and the server refuses the rest. */}
      <button className={cls.primary} disabled={busy || (paidBefore.length > 0 && !again)} onClick={onPay}>
        {busy ? (wallet ? t("Confirm in your wallet…") : t("One moment…")) : <>{t("Pay {people}", { people: people(list.people.length) })}<InEnglish k={list.people.length === 1 ? "Pay 1 person" : "Pay {n} people"} vars={{ n: list.people.length }} /></>}
      </button>
      <button className={cls.outline} disabled={busy} onClick={onBack}>{t("Change the list")}</button>
      {problem && !busy && <div aria-live="polite"><Note tone={problem.cancelled ? "plain" : "bad"}>{tr(problem.message)}</Note></div>}
    </Card>
  );
}

const STATUS: Record<PersonStatus, { text: string; tone: string }> = {
  waiting: { text: "Waiting", tone: "text-[#c5f3fb]" },
  paid: { text: "Paid", tone: "text-emerald-300" },
  returned: { text: "Not paid", tone: "text-amber-200" },
};

function RunCard({ run, onUpdate, onSettled, onGone, onBack, onRetry }: {
  run: Run; onUpdate: (r: Run) => void; onSettled: () => void; onGone: () => void; onBack: () => void; onRetry: (missed: Person[]) => void;
}) {
  const { t, tr, dayName, showTo } = useWords();
  const [stuck, setStuck] = useState<string | null>(null);
  const [round, setRound] = useState(0);
  const now = useRef({ run, onUpdate, onSettled, onGone });
  now.current = { run, onUpdate, onSettled, onGone };
  const done = finished(run);

  useEffect(() => {
    if (finished(now.current.run)) return;
    let live = true;
    setStuck(null);
    (async () => {
      try {
        for (let i = 0; i < 40 && live; i++) {
          if (i) await pause(3_000);
          const { run: r, onUpdate: save, onGone: gone, onSettled: settled } = now.current;
          const s = await post("/api/pay-list/status", { order: r.order });
          if (!live) return;
          if (s.status === "expired") return gone();
          if (s.status !== "paid") continue;
          const at = new Map<string, PersonStatus>(s.people.map((p: { to: string; status: PersonStatus }) => [p.to, p.status]));
          const next = { ...r, signature: s.signature, people: r.people.map((p) => ({ ...p, status: at.get(p.to) ?? p.status })) };
          save(next);
          if (finished(next)) return settled();
        }
        if (live) setStuck("Mobile money hasn't confirmed everyone yet.");
      } catch (e) {
        if (live) setStuck(toProblem(e).message);
      }
    })();
    return () => { live = false; };
  }, [run.ref, round]);

  const missed = run.people.filter((p) => p.status === "returned");
  const paid = run.people.filter((p) => p.status === "paid");
  const label = `${dayName(run.day)}${run.note ? `, ${run.note}` : ""}`;
  const message = [t("Payments for {what} (test, no real money)", { what: label }), ...run.people.map((p) => `${p.name || showTo(p.to)}: ${ugx(p.ugx)}, ${t(STATUS[p.status].text).toLowerCase()}`)].join("\n");

  return (
    <Card title={!done ? t("Paying your list") : missed.length ? t("{n} of {total} paid", { n: paid.length, total: run.people.length }) : t("Everyone is paid")} right={<TestBadge />}>
      <div className="flex flex-col gap-3" aria-live="polite">
        {run.already && <Note tone="plain">{t("This exact list was already paid, so nothing was charged this time. To pay the same people again, change the day or the note.")}</Note>}
        {!done && !stuck && <Note tone="wait">{run.signature ? t("Your payment went through. Paying each phone now.") : t("Processing, usually a second or two.")} {t("You can leave this page and come back.")}</Note>}
        {stuck && <><Note tone="bad">{tr(stuck)}</Note><button className={cls.outline} onClick={() => setRound((n) => n + 1)}>{t("Check again")}</button></>}
        {done && missed.length > 0 && <Note tone="bad">{t(missed.length === 1 ? "MTN couldn't pay {names}. {amount} is back in your account in dollars. Check the number and pay them again." : "MTN couldn't pay {names}. {amount} is back in your account in dollars. Check the numbers and pay them again.", { names: missed.map((p) => p.name || showTo(p.to)).join(", "), amount: ugx(sum(missed)) })}</Note>}
      </div>
      <p className="text-sm text-[#aab7c0]">{label}</p>
      <ul className="divide-y divide-[#23264a]" data-testid="people">
        {run.people.map((p) => (
          <li key={p.to} className="flex items-center justify-between gap-3 py-2.5">
            <span className="min-w-0"><span className="block truncate text-white">{p.name || t("No name")}</span><span className="text-sm text-[#aab7c0]">{showTo(p.to)}</span></span>
            <span className="shrink-0 text-right"><strong className="block text-white">{ugx(p.ugx)}</strong><span className={`text-sm ${STATUS[p.status].tone}`}>{t(STATUS[p.status].text)}</span></span>
          </li>
        ))}
      </ul>
      {done && missed.length > 0 && <button className={cls.primary} onClick={() => onRetry(missed)}>{missed.length > 1 ? t("Fix and pay these {n}", { n: missed.length }) : missed[0].name ? t("Fix and pay {name}", { name: missed[0].name }) : t("Fix and pay this person")}</button>}
      {done && <a className={cls.outline} href={`https://wa.me/?text=${encodeURIComponent(message)}`} target="_blank" rel="noreferrer">{t("Share on WhatsApp")}</a>}
      {run.signature && <a className={`${cls.link} py-1 text-center`} href={explorerTx(run.signature)} target="_blank" rel="noreferrer">{t("See receipt")}</a>}
      <button className={cls.outline} onClick={onBack}>{done ? t("Done") : t("Back to your list")}</button>
    </Card>
  );
}
