"use client";
import { useCallback, useEffect, useState } from "react";
import Link from "@/components/Link";
import { useParams, useRouter } from "next/navigation";
import { type Address, type Instruction, type TransactionSigner, isAddress } from "@solana/kit";
import { MoveStatus } from "@/components/MoveStatus";
import { NeedsAccount } from "@/components/SignIn";
import { Card, Note, PageTitle, Stat, cls } from "@/components/ui";
import { explorerAddress } from "@/lib/config";
import { usd } from "@/lib/format";
import {
  type Group, type Member, MAX_MEMBERS, Status, agree, canClose, closeGroup, contribute, fits, hasPaid, inUgx, joinGroup, loadGroup, owes,
  payLate, payOut, pot, receiver, removeMember, setOrder, stuck, takeBack,
} from "@/lib/savings";
import { useData } from "@/state/data";
import { useSession } from "@/state/session";
import { useMove } from "@/state/useMove";
import { LANGUAGES } from "@/i18n/languages";
import { InEnglish, useText } from "@/i18n/client";

type Build = (payer: TransactionSigner, user: TransactionSigner) => Promise<Instruction> | Instruction;
/** Runs one action and says `done` when it worked. */
type Act = (done: string, build: Build) => Promise<boolean>;

/** Text for this page, with the pieces it says again and again. */
function useWords() {
  const { lang, t } = useText();
  return {
    t,
    when: (seconds: bigint) => new Date(Number(seconds) * 1000).toLocaleString(LANGUAGES[lang].locale, { weekday: "short", day: "numeric", month: "short", hour: "numeric", minute: "2-digit" }),
    often: (g: Group) => {
      const days = Number(g.period) / 86_400;
      return days === 7 ? t("every week") : days === 14 ? t("every 2 weeks") : days === 30 ? t("every month") : days < 1 ? t("every {n} minutes", { n: Math.round(days * 1_440) }) : t("every {n} days", { n: Math.round(days) });
    },
  };
}
const whatsApp = (text: string) => `https://wa.me/?text=${encodeURIComponent(text)}`;

const MISSED = "If you miss a due date, the pot can go out without your share. You still owe it to that person, and you can't get the pot until you've caught up.";
function Rules({ g }: { g: Group }) {
  const { t, when, often } = useWords();
  const n = g.members.length;
  return (
    <ul className="flex list-disc flex-col gap-1.5 pl-5 text-sm leading-relaxed text-[#aab7c0]">
      <li>{t("Everyone pays {amount} (about {dollars}) {often}.", { amount: inUgx(g.contribution), dollars: usd(g.contribution), often: often(g) })}</li>
      {n > 1 && <li>{t("With {n} people that's {n} rounds, and {amount} each time for the person whose turn it is.", { n, amount: inUgx(g.contribution * BigInt(n)) })}</li>}
      <li>{t(MISSED)}<InEnglish k={MISSED} /></li>
    </ul>
  );
}

function Members({ g, me, now, right }: { g: Group; me?: Address; now: number; right?: (m: Member, i: number) => React.ReactNode }) {
  const { t, when, often } = useWords();
  const chip = (m: Member, i: number): [string, string] => {
    const late = owes(g, m).length;
    if (g.status === Status.Open) return [m.wallet === g.creator ? t("Started the group") : t("Joined"), "text-[#94a3ad]"];
    if (g.status === Status.Agreeing) return m.agreed ? [t("Agreed"), "text-emerald-300"] : [t("Hasn't agreed yet"), "text-amber-200"];
    const got = i < g.round ? t("Had their turn") : "";
    if (late) return [`${got ? `${got} · ` : ""}${t("Owes {amount}", { amount: inUgx(g.contribution * BigInt(late)) })}`, "text-amber-200"];
    if (g.status === Status.Finished) return [got, "text-emerald-300"];
    if (hasPaid(m, g.round)) return [`${got ? `${got} · ` : ""}${t("Paid this round")}`, "text-emerald-300"];
    return [`${got ? `${got} · ` : ""}${now >= Number(g.dueAt) ? t("Late this round") : t("Not paid yet")}`, now >= Number(g.dueAt) ? "text-amber-200" : "text-[#94a3ad]"];
  };
  return (
    <ol className="flex flex-col divide-y divide-[#23264a]">
      {g.members.map((m, i) => {
        const [text, tone] = chip(m, i);
        const turn = g.status === Status.Running && i === g.round;
        return (
          <li key={m.wallet} className="flex items-center gap-3 py-2.5">
            <span className={`grid h-7 w-7 shrink-0 place-items-center rounded-full text-xs font-semibold ${turn ? "bg-[#0af0f5] text-black" : "bg-[#0af0f5]/15 text-[#0af0f5]"}`}>{i + 1}</span>
            <span className="min-w-0 flex-1">
              <span className="block truncate text-sm font-medium text-white">{m.name}{m.wallet === me && ` (${t("you")})`}</span>
              <span className={`block text-xs ${tone}`}>{text}{turn && ` · ${t("Next in line")}`}</span>
            </span>
            {right?.(m, i)}
          </li>
        );
      })}
    </ol>
  );
}

function Join({ g, act, busy }: { g: Group; act: Act; busy: boolean }) {
  const { t, when, often } = useWords();
  const [name, setName] = useState("");
  if (g.status === Status.Running || g.status === Status.Finished) return <Note tone="plain">{t("This group has already started, so nobody new can join.")}</Note>;
  if (g.members.length >= MAX_MEMBERS) return <Note tone="plain">{t("This group is full.")}</Note>;
  return (
    <Card title={t("Join {name}?", { name: g.name })}>
      <Rules g={g} />
      <label className="flex flex-col gap-1.5 text-sm text-[#d5dde2]">{t("Your name in the group")}
        <input className={cls.input} maxLength={24} placeholder={t("Amina")} value={name} disabled={busy} onChange={(e) => setName(e.target.value)} />
      </label>
      <p className="text-xs text-[#94a3ad]">{t("Joining is free. You'll see the order of turns and be asked to agree before any money moves. Names are public, so a nickname is fine.")}</p>
      <button className={cls.primary} disabled={busy || !fits(name, 24)} onClick={() => act(t("You're in."), (_, user) => joinGroup(g, user, name))}>{busy ? t("One moment…") : t("Join the group")}</button>
      {name.trim() !== "" && !fits(name, 24) && <p className="text-center text-sm text-[#aab7c0]">{t("Use a shorter name.")}</p>}
    </Card>
  );
}

/** Before any money moves: gather people, set the order, get everyone's yes. */
function Setup({ g, me, act, busy, now }: { g: Group; me: Member; act: Act; busy: boolean; now: number }) {
  const { t, when, often } = useWords();
  const leader = g.creator === me.wallet;
  const current = g.members.map((m) => m.wallet);
  const [turns, setTurns] = useState<Address[]>(current);
  const key = current.join();
  useEffect(() => setTurns(key.split(",") as Address[]), [key]); // someone joined, left or the order was saved
  const shown = { ...g, members: turns.map((w) => g.members.find((m) => m.wallet === w)).filter((m) => !!m) };
  const swap = (i: number) => setTurns((t) => t.map((w, j) => (j === i ? t[i - 1] : j === i - 1 ? t[i] : w)));
  const changed = turns.join() !== key;
  const agreeing = g.status === Status.Agreeing;
  const invite = whatsApp(`${t("Join our savings group \"{name}\": {amount} each, {often}.", { name: g.name, amount: inUgx(g.contribution), often: often(g) })} ${location.href}`);
  return (
    <>
      <Card title={agreeing ? t("Does everyone agree?") : t("Who's in?")} right={<span className="text-sm text-[#aab7c0]">{t("{n} of {total} at most", { n: g.members.length, total: MAX_MEMBERS })}</span>}>
        <p className="text-sm text-[#aab7c0]">{leader ? t("This is the order people get the pot. Move someone up to give them an earlier turn.") : t("This is the order people get the pot.")}</p>
        <Members g={shown} me={me.wallet} now={now} right={leader ? (m, i) => (
          <span className="flex shrink-0 gap-1.5">
            {i > 0 && <button className={cls.secondary} disabled={busy} aria-label={t("Move {name} up", { name: m.name })} onClick={() => swap(i)}>{t("Up")}</button>}
            {m.wallet !== g.creator && <button className={cls.secondary} disabled={busy} aria-label={t("Remove {name}", { name: m.name })} onClick={() => act(t("{name} was removed.", { name: m.name }), (_, user) => removeMember(g, user, m.wallet))}>{t("Remove")}</button>}
          </span>
        ) : undefined} />
        <a className={cls.outline} href={invite} target="_blank" rel="noreferrer">{agreeing ? t("Remind the group on WhatsApp") : t("Invite on WhatsApp")}</a>
        {leader && (!agreeing || changed) && (
          <>
            <button className={cls.primary} disabled={busy || g.members.length < 2} onClick={() => act(t("Order saved. Now everyone needs to agree."), (_, user) => setOrder(g, user, turns))}>
              {agreeing ? t("Save the new order and ask again") : t("Everyone's here: ask them to agree")}
            </button>
            {g.members.length < 2 && <p className="text-center text-sm text-[#aab7c0]">{t("You need at least one more person.")}</p>}
          </>
        )}
      </Card>
      <Card title={t("What you're agreeing to")}>
        <Rules g={g} />
        {agreeing && !changed && !me.agreed && <button className={cls.primary} disabled={busy} onClick={() => act(t("Thanks, you've agreed."), (_, user) => agree(g, user))}>{busy ? t("One moment…") : <>{t("I agree")}<InEnglish k="I agree" /></>}</button>}
        {agreeing && me.agreed && <Note tone="good">{t("You've agreed. Round 1 starts when everyone has.")}</Note>}
        {!agreeing && !leader && <p className="text-sm text-[#d5dde2]">{t("Waiting for the person who started the group to set the order.")}</p>}
        {!leader && <button className={`${cls.link} self-start py-1`} disabled={busy} onClick={() => act(t("You've left the group."), (_, user) => removeMember(g, user, me.wallet))}>{t("Leave the group")}</button>}
      </Card>
    </>
  );
}

function Rounds({ g, me, act, busy, now }: { g: Group; me: Member; act: Act; busy: boolean; now: number }) {
  const { t, when, often } = useWords();
  const { balances } = useData();
  const running = g.status === Status.Running;
  const paid = g.members.filter((m) => hasPaid(m, g.round)).length;
  const next = receiver(g, now);
  const turn = g.members[g.round];
  const due = now >= Number(g.dueAt);
  const debts = owes(g, me);
  const share = inUgx(g.contribution);
  const short = balances !== null && balances.usdc < g.contribution;
  const topUp = <><Note tone="plain">{t("You need {amount} for this and have {balance}.", { amount: share, balance: inUgx(balances?.usdc ?? 0n) })}</Note><Link href="/top-up" className={cls.primary}>{t("Top up your balance")}</Link></>;
  return (
    <>
      {debts.length > 0 && (
        <Card title={t("You're behind")}>
          <p className="text-sm text-[#aab7c0]">{t("Your payment goes straight to the person who was short that round.")}{running && !hasPaid(me, g.round) && ` ${t("Catch up here and pay this round to be able to get the pot.")}`}</p>
          {short ? topUp : debts.map((r) => (
            <button key={r} className={cls.primary} disabled={busy} onClick={() => act(t("Round {n} is settled.", { n: r + 1 }), (payer, user) => payLate(g, payer, user, r))}>
              {t("Pay {name} {amount} for round {n}", { name: g.members[r].name, amount: share, n: r + 1 })}
            </button>
          ))}
        </Card>
      )}
      {running && (
        <Card title={t("Round {n} of {total}", { n: g.round + 1, total: g.members.length })} right={<span className="text-sm text-[#aab7c0]">{due ? t("Was due") : t("Due")} {when(g.dueAt)}</span>}>
          <div className="grid grid-cols-2 gap-3">
            <Stat label={t("In the pot")}>{inUgx(pot(g))}</Stat>
            <Stat label={t("Goes to")}>{(next ?? turn).name}</Stat>
          </div>
          <div className="h-2 overflow-hidden rounded-full bg-[#23264a]" role="progressbar" aria-label={t("People who have paid")} aria-valuemin={0} aria-valuemax={g.members.length} aria-valuenow={paid}>
            <div className="h-full rounded-full bg-gradient-to-r from-[#b56bff] to-[#0af0f5]" style={{ width: `${(paid / g.members.length) * 100}%` }} />
          </div>
          <p className="text-sm text-[#aab7c0]">{t("{n} of {total} have paid.", { n: paid, total: g.members.length })}</p>
          {!hasPaid(me, g.round) && (short ? topUp : (
            <button className={debts.length ? cls.outline : cls.primary} disabled={busy} onClick={() => act(t("Your share is in the pot."), (_, user) => contribute(g, user))}>{busy ? t("One moment…") : t("Pay {amount}", { amount: share })}</button>
          ))}
          {next && (
            <>
              {next.wallet !== turn.wallet && <Note tone="plain">{t("{name} is behind, so {next} goes first. {name} keeps a later turn.", { name: turn.name, next: next.name })}</Note>}
              {paid < g.members.length && <Note tone="plain">{t("The due date has passed. You can send the pot now, or give the others more time. Late shares will go straight to {name}.", { name: next.name })}</Note>}
              <button className={hasPaid(me, g.round) ? cls.primary : cls.outline} disabled={busy} onClick={() => act(t("The pot went to {name}.", { name: next.name }), (payer, user) => payOut(g, payer, user, next.wallet))}>
                {next.wallet === me.wallet ? t("Send {amount} to you", { amount: inUgx(pot(g)) }) : t("Send {amount} to {name}", { amount: inUgx(pot(g)), name: next.name })}<InEnglish k={next.wallet === me.wallet ? "Send {amount} to you" : "Send {amount} to {name}"} vars={{ amount: inUgx(pot(g)), name: next.name }} />
              </button>
            </>
          )}
          {!next && due && !stuck(g, now) && <Note tone="plain">{t("Everyone still waiting for a turn is behind. The pot goes out as soon as one of them catches up. If nobody does by {date}, everyone can take this round's money back.", { date: when(g.dueAt + g.period) })}</Note>}
          {stuck(g, now) && (hasPaid(me, g.round) ? (
            <>
              <Note tone="plain">{t("Nobody left in line has caught up, so you can take back what you paid for this round.")}</Note>
              <button className={cls.primary} disabled={busy} onClick={() => act(t("Your money is back with you."), (_, user) => takeBack(g, user))}>{t("Take back {amount}", { amount: share })}</button>
            </>
          ) : <Note tone="plain">{t("This round is on hold because nobody left in line has caught up.")}</Note>)}
          {paid < g.members.length && (
            <a className={cls.outline} target="_blank" rel="noreferrer" href={whatsApp(
              `${t("{group}, round {n}: {amount} each, due {date}. Still to pay: {names}.", { group: g.name, n: g.round + 1, amount: share, date: when(g.dueAt), names: g.members.filter((m) => !hasPaid(m, g.round)).map((m) => m.name).join(", ") })} ${location.href}`
            )}>{t("Remind the group on WhatsApp")}</a>
          )}
        </Card>
      )}
      {!running && <Note tone="good">{t("Everyone has had their turn.")}{g.members.some((m) => owes(g, m).length) && ` ${t("Some shares are still owed.")}`}</Note>}
      <Card title={t("Turns")}><Members g={g} me={me.wallet} now={now} /></Card>
    </>
  );
}

function GroupView({ at }: { at: Address }) {
  const { t, when, often } = useWords();
  const { session } = useSession();
  const { rpc, shop, version } = useData();
  const router = useRouter();
  const [group, setGroup] = useState<Group | null | undefined>(undefined);
  const [failed, setFailed] = useState(false);
  const [now, setNow] = useState(() => Date.now() / 1000);
  const [done, setDone] = useState("");
  const move = useMove();

  const load = useCallback(async () => {
    if (!rpc) return;
    try { setGroup(await loadGroup(rpc, at)); setFailed(false); } catch (e) { console.warn(e); setFailed(true); }
    setNow(Date.now() / 1000);
  }, [rpc, at]);
  // Other members act too, so look again every so often while the page is open.
  useEffect(() => {
    load();
    const t = setInterval(() => { if (!document.hidden) load(); }, 15_000);
    return () => clearInterval(t);
  }, [load, version]);

  const act: Act = async (text, build) => {
    setDone(text);
    window.scrollTo({ top: 0, behavior: "smooth" }); // the result shows at the top, and the button may be far below
    const ok = await move.run(build);
    if (!ok) load(); // it may have been refused because the group changed
    return !!ok;
  };

  if (group === undefined) return failed ? <Note tone="bad">{t("We can't reach the network right now. Please reload in a moment.")}</Note> : <p className="text-sm text-[#aab7c0]">{t("Loading…")}</p>;
  if (group === null) return <><Note tone="plain">{t("We can't find this group. It may have been closed, or the link is incomplete.")}</Note><Link href="/groups" className={cls.outline}>{t("Your groups")}</Link></>;
  // Anyone can make a group with a worthless look-alike token, so never show one as money.
  if (shop && group.usdcMint !== shop.usdcMint) return <Note tone="bad">{t("This group doesn't use the app's test dollars, so we can't show it.")}</Note>;

  const me = group.members.find((m) => m.wallet === session!.address);
  const view = { g: group, act, busy: move.busy, now };
  return (
    <>
      <PageTitle title={group.name}>{t("{amount} each, {often}, {people}.", { amount: inUgx(group.contribution), often: often(group), people: group.members.length === 1 ? t("1 person") : t("{n} people", { n: group.members.length }) })}</PageTitle>
      <MoveStatus state={move.state} done={done} />
      {!me ? <Join {...view} /> : group.status === Status.Open || group.status === Status.Agreeing ? <Setup {...view} me={me} /> : <Rounds {...view} me={me} />}
      <p className="text-xs text-[#94a3ad]">
        <a className="underline underline-offset-2 hover:text-[#0af0f5]" href={explorerAddress(group.address)} target="_blank" rel="noreferrer">{t("See this group on the public record")}</a>
      </p>
      {group.creator === session!.address && canClose(group) && (
        <button className={`${cls.link} self-start py-1`} disabled={move.busy}
          onClick={async () => { if (await act(t("The group is closed."), (_, user) => closeGroup(group, user))) router.push("/groups"); }}>{t("Close this group")}</button>
      )}
    </>
  );
}

export default function Page() {
  const { t, when, often } = useWords();
  const { address: at } = useParams<{ address: string }>();
  return (
    <div className="flex flex-col gap-5">
      <Link href="/groups" className={`${cls.link} self-start`}>{t("All groups")}</Link>
      {isAddress(at) ? <NeedsAccount why={t("Sign in to see this savings group")}><GroupView at={at} /></NeedsAccount> : <Note tone="plain">{t("This link is incomplete. Ask for it again.")}</Note>}
    </div>
  );
}
