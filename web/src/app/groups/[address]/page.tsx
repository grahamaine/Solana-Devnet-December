"use client";
import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { type Address, type Instruction, type TransactionSigner, isAddress } from "@solana/kit";
import { MoveStatus } from "@/components/MoveStatus";
import { NeedsAccount } from "@/components/SignIn";
import { Card, Note, PageTitle, Stat, cls } from "@/components/ui";
import { explorerAddress } from "@/lib/config";
import { usd } from "@/lib/format";
import {
  type Group, type Member, MAX_MEMBERS, PERIODS, Status, agree, canClose, closeGroup, contribute, fits, hasPaid, inUgx, joinGroup, loadGroup, owes,
  payLate, payOut, pot, receiver, removeMember, setOrder, stuck, takeBack,
} from "@/lib/savings";
import { useData } from "@/state/data";
import { useSession } from "@/state/session";
import { useMove } from "@/state/useMove";

type Build = (payer: TransactionSigner, user: TransactionSigner) => Promise<Instruction> | Instruction;
/** Runs one action and says `done` when it worked. */
type Act = (done: string, build: Build) => Promise<boolean>;

const when = (seconds: bigint) => new Date(Number(seconds) * 1000).toLocaleString(undefined, { weekday: "short", day: "numeric", month: "short", hour: "numeric", minute: "2-digit" });
const often = (g: Group) => (PERIODS.find((p) => p.seconds === Number(g.period))?.label ?? `Every ${Math.round(Number(g.period) / 86_400)} days`).replace(/ \(.*/, "").toLowerCase();
const whatsApp = (text: string) => `https://wa.me/?text=${encodeURIComponent(text)}`;

function Rules({ g }: { g: Group }) {
  const n = g.members.length;
  return (
    <ul className="flex list-disc flex-col gap-1.5 pl-5 text-sm leading-relaxed text-[#aab7c0]">
      <li>Everyone pays {inUgx(g.contribution)} (about {usd(g.contribution)}) {often(g)}.</li>
      {n > 1 && <li>With {n} people that&apos;s {n} rounds, and {inUgx(g.contribution * BigInt(n))} each time for the person whose turn it is.</li>}
      <li>If you miss a due date, the pot can go out without your share. You still owe it to that person, and you can&apos;t get the pot until you&apos;ve caught up.</li>
    </ul>
  );
}

function Members({ g, me, now, right }: { g: Group; me?: Address; now: number; right?: (m: Member, i: number) => React.ReactNode }) {
  const chip = (m: Member, i: number): [string, string] => {
    const late = owes(g, m).length;
    if (g.status === Status.Open) return [m.wallet === g.creator ? "Started the group" : "Joined", "text-[#94a3ad]"];
    if (g.status === Status.Agreeing) return m.agreed ? ["Agreed", "text-emerald-300"] : ["Hasn't agreed yet", "text-amber-200"];
    const got = i < g.round ? "Had their turn" : "";
    if (late) return [`${got ? `${got} · ` : ""}Owes ${inUgx(g.contribution * BigInt(late))}`, "text-amber-200"];
    if (g.status === Status.Finished) return [got, "text-emerald-300"];
    if (hasPaid(m, g.round)) return [`${got ? `${got} · ` : ""}Paid this round`, "text-emerald-300"];
    return [`${got ? `${got} · ` : ""}${now >= Number(g.dueAt) ? "Late this round" : "Not paid yet"}`, now >= Number(g.dueAt) ? "text-amber-200" : "text-[#94a3ad]"];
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
              <span className="block truncate text-sm font-medium text-white">{m.name}{m.wallet === me && " (you)"}</span>
              <span className={`block text-xs ${tone}`}>{text}{turn && " · Next in line"}</span>
            </span>
            {right?.(m, i)}
          </li>
        );
      })}
    </ol>
  );
}

function Join({ g, act, busy }: { g: Group; act: Act; busy: boolean }) {
  const [name, setName] = useState("");
  if (g.status === Status.Running || g.status === Status.Finished) return <Note tone="plain">This group has already started, so nobody new can join.</Note>;
  if (g.members.length >= MAX_MEMBERS) return <Note tone="plain">This group is full.</Note>;
  return (
    <Card title={`Join ${g.name}?`}>
      <Rules g={g} />
      <label className="flex flex-col gap-1.5 text-sm text-[#d5dde2]">Your name in the group
        <input className={cls.input} maxLength={24} placeholder="Amina" value={name} disabled={busy} onChange={(e) => setName(e.target.value)} />
      </label>
      <p className="text-xs text-[#94a3ad]">Joining is free. You&apos;ll see the order of turns and be asked to agree before any money moves. Names are public, so a nickname is fine.</p>
      <button className={cls.primary} disabled={busy || !fits(name, 24)} onClick={() => act("You're in.", (_, user) => joinGroup(g, user, name))}>{busy ? "One moment…" : "Join the group"}</button>
      {name.trim() !== "" && !fits(name, 24) && <p className="text-center text-sm text-[#aab7c0]">Use a shorter name.</p>}
    </Card>
  );
}

/** Before any money moves: gather people, set the order, get everyone's yes. */
function Setup({ g, me, act, busy, now }: { g: Group; me: Member; act: Act; busy: boolean; now: number }) {
  const leader = g.creator === me.wallet;
  const current = g.members.map((m) => m.wallet);
  const [turns, setTurns] = useState<Address[]>(current);
  const key = current.join();
  useEffect(() => setTurns(key.split(",") as Address[]), [key]); // someone joined, left or the order was saved
  const shown = { ...g, members: turns.map((w) => g.members.find((m) => m.wallet === w)).filter((m) => !!m) };
  const swap = (i: number) => setTurns((t) => t.map((w, j) => (j === i ? t[i - 1] : j === i - 1 ? t[i] : w)));
  const changed = turns.join() !== key;
  const agreeing = g.status === Status.Agreeing;
  const invite = whatsApp(`Join our savings group "${g.name}": ${inUgx(g.contribution)} each, ${often(g)}. ${location.href}`);
  return (
    <>
      <Card title={agreeing ? "Does everyone agree?" : "Who's in?"} right={<span className="text-sm text-[#aab7c0]">{g.members.length} of {MAX_MEMBERS} at most</span>}>
        <p className="text-sm text-[#aab7c0]">{leader ? "This is the order people get the pot. Move someone up to give them an earlier turn." : "This is the order people get the pot."}</p>
        <Members g={shown} me={me.wallet} now={now} right={leader ? (m, i) => (
          <span className="flex shrink-0 gap-1.5">
            {i > 0 && <button className={cls.secondary} disabled={busy} aria-label={`Move ${m.name} up`} onClick={() => swap(i)}>Up</button>}
            {m.wallet !== g.creator && <button className={cls.secondary} disabled={busy} aria-label={`Remove ${m.name}`} onClick={() => act(`${m.name} was removed.`, (_, user) => removeMember(g, user, m.wallet))}>Remove</button>}
          </span>
        ) : undefined} />
        <a className={cls.outline} href={invite} target="_blank" rel="noreferrer">{agreeing ? "Remind the group on WhatsApp" : "Invite on WhatsApp"}</a>
        {leader && (!agreeing || changed) && (
          <>
            <button className={cls.primary} disabled={busy || g.members.length < 2} onClick={() => act("Order saved. Now everyone needs to agree.", (_, user) => setOrder(g, user, turns))}>
              {agreeing ? "Save the new order and ask again" : "Everyone's here: ask them to agree"}
            </button>
            {g.members.length < 2 && <p className="text-center text-sm text-[#aab7c0]">You need at least one more person.</p>}
          </>
        )}
      </Card>
      <Card title="What you're agreeing to">
        <Rules g={g} />
        {agreeing && !changed && !me.agreed && <button className={cls.primary} disabled={busy} onClick={() => act("Thanks, you've agreed.", (_, user) => agree(g, user))}>{busy ? "One moment…" : "I agree"}</button>}
        {agreeing && me.agreed && <Note tone="good">You&apos;ve agreed. Round 1 starts when everyone has.</Note>}
        {!agreeing && !leader && <p className="text-sm text-[#d5dde2]">Waiting for the person who started the group to set the order.</p>}
        {!leader && <button className={`${cls.link} self-start py-1`} disabled={busy} onClick={() => act("You've left the group.", (_, user) => removeMember(g, user, me.wallet))}>Leave the group</button>}
      </Card>
    </>
  );
}

function Rounds({ g, me, act, busy, now }: { g: Group; me: Member; act: Act; busy: boolean; now: number }) {
  const { balances } = useData();
  const running = g.status === Status.Running;
  const paid = g.members.filter((m) => hasPaid(m, g.round)).length;
  const next = receiver(g, now);
  const turn = g.members[g.round];
  const due = now >= Number(g.dueAt);
  const debts = owes(g, me);
  const share = inUgx(g.contribution);
  const short = balances !== null && balances.usdc < g.contribution;
  const topUp = <><Note tone="plain">You need {share} for this and have {balances ? inUgx(balances.usdc) : "less"}.</Note><Link href="/top-up" className={cls.primary}>Top up your balance</Link></>;
  return (
    <>
      {debts.length > 0 && (
        <Card title="You're behind">
          <p className="text-sm text-[#aab7c0]">Your payment goes straight to the person who was short that round.{running && !hasPaid(me, g.round) && " Catch up here and pay this round to be able to get the pot."}</p>
          {short ? topUp : debts.map((r) => (
            <button key={r} className={cls.primary} disabled={busy} onClick={() => act(`Round ${r + 1} is settled.`, (payer, user) => payLate(g, payer, user, r))}>
              Pay {g.members[r].name} {share} for round {r + 1}
            </button>
          ))}
        </Card>
      )}
      {running && (
        <Card title={`Round ${g.round + 1} of ${g.members.length}`} right={<span className="text-sm text-[#aab7c0]">{due ? "Was due" : "Due"} {when(g.dueAt)}</span>}>
          <div className="grid grid-cols-2 gap-3">
            <Stat label="In the pot">{inUgx(pot(g))}</Stat>
            <Stat label="Goes to">{(next ?? turn).name}</Stat>
          </div>
          <div className="h-2 overflow-hidden rounded-full bg-[#23264a]" role="progressbar" aria-label="People who have paid" aria-valuemin={0} aria-valuemax={g.members.length} aria-valuenow={paid}>
            <div className="h-full rounded-full bg-gradient-to-r from-[#b56bff] to-[#0af0f5]" style={{ width: `${(paid / g.members.length) * 100}%` }} />
          </div>
          <p className="text-sm text-[#aab7c0]">{paid} of {g.members.length} have paid.</p>
          {!hasPaid(me, g.round) && (short ? topUp : (
            <button className={debts.length ? cls.outline : cls.primary} disabled={busy} onClick={() => act("Your share is in the pot.", (_, user) => contribute(g, user))}>{busy ? "One moment…" : `Pay ${share}`}</button>
          ))}
          {next && (
            <>
              {next.wallet !== turn.wallet && <Note tone="plain">{turn.name} is behind, so {next.name} goes first. {turn.name} keeps a later turn.</Note>}
              {paid < g.members.length && <Note tone="plain">The due date has passed. You can send the pot now, or give the others more time. Late shares will go straight to {next.name}.</Note>}
              <button className={hasPaid(me, g.round) ? cls.primary : cls.outline} disabled={busy} onClick={() => act(`The pot went to ${next.name}.`, (payer, user) => payOut(g, payer, user, next.wallet))}>
                Send {inUgx(pot(g))} to {next.wallet === me.wallet ? "you" : next.name}
              </button>
            </>
          )}
          {!next && due && !stuck(g, now) && <Note tone="plain">Everyone still waiting for a turn is behind. The pot goes out as soon as one of them catches up. If nobody does by {when(g.dueAt + g.period)}, everyone can take this round&apos;s money back.</Note>}
          {stuck(g, now) && (hasPaid(me, g.round) ? (
            <>
              <Note tone="plain">Nobody left in line has caught up, so you can take back what you paid for this round.</Note>
              <button className={cls.primary} disabled={busy} onClick={() => act("Your money is back with you.", (_, user) => takeBack(g, user))}>Take back {share}</button>
            </>
          ) : <Note tone="plain">This round is on hold because nobody left in line has caught up.</Note>)}
          {paid < g.members.length && (
            <a className={cls.outline} target="_blank" rel="noreferrer" href={whatsApp(
              `${g.name}, round ${g.round + 1}: ${share} each, due ${when(g.dueAt)}. Still to pay: ${g.members.filter((m) => !hasPaid(m, g.round)).map((m) => m.name).join(", ")}. ${location.href}`
            )}>Remind the group on WhatsApp</a>
          )}
        </Card>
      )}
      {!running && <Note tone="good">Everyone has had their turn.{g.members.some((m) => owes(g, m).length) && " Some shares are still owed."}</Note>}
      <Card title="Turns"><Members g={g} me={me.wallet} now={now} /></Card>
    </>
  );
}

function GroupView({ at }: { at: Address }) {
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

  if (group === undefined) return failed ? <Note tone="bad">We can&apos;t reach the network right now. Please reload in a moment.</Note> : <p className="text-sm text-[#aab7c0]">Loading…</p>;
  if (group === null) return <><Note tone="plain">We can&apos;t find this group. It may have been closed, or the link is incomplete.</Note><Link href="/groups" className={cls.outline}>Your groups</Link></>;
  // Anyone can make a group with a worthless look-alike token, so never show one as money.
  if (shop && group.usdcMint !== shop.usdcMint) return <Note tone="bad">This group doesn&apos;t use the app&apos;s test dollars, so we can&apos;t show it.</Note>;

  const me = group.members.find((m) => m.wallet === session!.address);
  const view = { g: group, act, busy: move.busy, now };
  return (
    <>
      <PageTitle title={group.name}>{inUgx(group.contribution)} each, {often(group)}, {group.members.length} {group.members.length === 1 ? "person" : "people"}.</PageTitle>
      <MoveStatus state={move.state} done={done} />
      {!me ? <Join {...view} /> : group.status === Status.Open || group.status === Status.Agreeing ? <Setup {...view} me={me} /> : <Rounds {...view} me={me} />}
      <p className="text-xs text-[#94a3ad]">
        <a className="underline underline-offset-2 hover:text-[#0af0f5]" href={explorerAddress(group.address)} target="_blank" rel="noreferrer">See this group on the public record</a>
      </p>
      {group.creator === session!.address && canClose(group) && (
        <button className={`${cls.link} self-start py-1`} disabled={move.busy}
          onClick={async () => { if (await act("The group is closed.", (_, user) => closeGroup(group, user))) router.push("/groups"); }}>
          Close this group
        </button>
      )}
    </>
  );
}

export default function Page() {
  const { address: at } = useParams<{ address: string }>();
  return (
    <div className="flex flex-col gap-5">
      <Link href="/groups" className={`${cls.link} self-start`}>All groups</Link>
      {isAddress(at) ? <NeedsAccount why="Sign in to see this savings group"><GroupView at={at} /></NeedsAccount> : <Note tone="plain">This link is incomplete. Ask for it again.</Note>}
    </div>
  );
}
