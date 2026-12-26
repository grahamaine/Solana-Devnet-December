"use client";
import { useEffect, useState } from "react";
import Link from "@/components/Link";
import { useRouter } from "next/navigation";
import { type Address, address } from "@solana/kit";
import { MoveStatus } from "@/components/MoveStatus";
import { NeedsAccount } from "@/components/SignIn";
import { Card, Note, PageTitle, cls } from "@/components/ui";
import { usd } from "@/lib/format";
import {
  type Group, MAX_CONTRIBUTION_UGX, MIN_CONTRIBUTION_UGX, PERIODS, Status, contributionFromUgx, createGroup, fits, hasPaid, inUgx, owes,
  readGroup, savingsOpen,
} from "@/lib/savings";
import { ugx } from "@/lib/mobile-money";
import { useData } from "@/state/data";
import { useSession } from "@/state/session";
import { useMove } from "@/state/useMove";
import type { Text } from "@/i18n/text";
import { useText } from "@/i18n/client";

const fromBase64 = (s: string) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));

/** What this member should know at a glance. */
function headline(g: Group, me: Address, t: Text["t"]) {
  const mine = g.members.find((m) => m.wallet === me)!;
  if (g.status === Status.Open) return t("Waiting for people to join");
  if (g.status === Status.Agreeing) return mine.agreed ? t("Waiting for others to agree") : t("Needs you to agree");
  const late = owes(g, mine).length > 0;
  if (g.status === Status.Finished) return late ? t("Finished, but you still owe") : t("Finished");
  return late ? t("You're behind") : hasPaid(mine, g.round) ? t("Round {n} of {total}: you've paid", { n: g.round + 1, total: g.members.length }) : t("Round {n} of {total}: pay your share", { n: g.round + 1, total: g.members.length });
}

function MyGroups() {
  const { t } = useText();
  const { session } = useSession();
  const { version } = useData();
  const [groups, setGroups] = useState<Group[] | null>(null);
  const [failed, setFailed] = useState(false);
  const me = session!.address;
  useEffect(() => {
    let live = true;
    setFailed(false);
    fetch(`/api/groups?member=${me}`)
      .then(async (r) => { if (!r.ok) throw new Error(`groups ${r.status}`); return r.json(); })
      .then((b) => live && setGroups(b.groups.map((g: { address: string; data: string }) => readGroup(address(g.address), fromBase64(g.data)))))
      .catch((e) => { console.warn(e); if (live) setFailed(true); });
    return () => { live = false; };
  }, [me, version]);

  return (
    <Card title={t("Your groups")}>
      {failed ? <Note tone="bad">{t("We couldn't load your groups. Please try again in a moment.")}</Note>
        : !groups ? <p className="text-sm text-[#aab7c0]">{t("Loading…")}</p>
        : !groups.length ? <p className="text-sm text-[#aab7c0]">{t("You're not in a group yet. Start one below, or open the link someone sent you.")}</p>
        : (
          <ul className="flex flex-col divide-y divide-[#23264a]">
            {groups.map((g) => (
              <li key={g.address}>
                <Link href={`/groups/${g.address}`} className="flex items-center justify-between gap-3 py-3">
                  <span className="min-w-0">
                    <span className="block truncate text-sm font-medium text-white">{g.name}</span>
                    <span className="block text-xs text-[#94a3ad]">{headline(g, me, t)}</span>
                  </span>
                  <span className="shrink-0 text-sm text-[#d5dde2]">{inUgx(g.contribution)}</span>
                </Link>
              </li>
            ))}
          </ul>
        )}
    </Card>
  );
}

function StartGroup() {
  const { t, tr } = useText();
  const { shop } = useData();
  const router = useRouter();
  const move = useMove();
  const [name, setName] = useState("");
  const [me, setMe] = useState("");
  const [amount, setAmount] = useState("");
  const [period, setPeriod] = useState(PERIODS[0].seconds);

  const shillings = /^[\d,\s]+$/.test(amount) ? Number(amount.replace(/[,\s]/g, "")) : NaN;
  const missing =
    !fits(name, 32) ? (name.trim() ? "Use a shorter group name" : "Give the group a name")
    : !fits(me, 24) ? (me.trim() ? "Use a shorter name for yourself" : "Add your name")
    : !(shillings >= MIN_CONTRIBUTION_UGX && shillings <= MAX_CONTRIBUTION_UGX) ? `Enter an amount from ${ugx(MIN_CONTRIBUTION_UGX)} to ${ugx(MAX_CONTRIBUTION_UGX)}`
    : null;

  const start = async () => {
    if (!shop || missing) return;
    let at: Address | null = null;
    const ok = await move.run(async (payer, user) => {
      const made = await createGroup(payer, user, shop.usdcMint, { name, memberName: me, contribution: contributionFromUgx(shillings), period });
      at = made.address;
      return made.instruction;
    });
    if (ok && at) router.push(`/groups/${at}`);
  };

  return (
    <Card title={t("Start a group")}>
      <fieldset disabled={move.busy} className="flex flex-col gap-3">
        <label className="flex flex-col gap-1.5 text-sm text-[#d5dde2]">{t("Group name")}
          <input className={cls.input} placeholder={t("Kalerwe traders")} maxLength={32} value={name} onChange={(e) => setName(e.target.value)} />
        </label>
        <label className="flex flex-col gap-1.5 text-sm text-[#d5dde2]">{t("Your name in the group")}
          <input className={cls.input} placeholder={t("Amina")} maxLength={24} value={me} onChange={(e) => setMe(e.target.value)} />
        </label>
        <label className="flex flex-col gap-1.5 text-sm text-[#d5dde2]">{t("Each person pays, every round (UGX)")}
          <input className={cls.input} inputMode="numeric" placeholder="2,000" value={amount} onChange={(e) => setAmount(e.target.value)} />
        </label>
        <label className="flex flex-col gap-1.5 text-sm text-[#d5dde2]">{t("How often")}
          <select className={cls.input} value={period} onChange={(e) => setPeriod(Number(e.target.value))}>
            {PERIODS.map((p) => <option key={p.seconds} value={p.seconds}>{t(p.label)}</option>)}
          </select>
        </label>
      </fieldset>
      {!missing && <p className="text-sm text-[#aab7c0]">{t("{amount} is about {dollars} in the digital dollars the group holds.", { amount: ugx(shillings), dollars: usd(contributionFromUgx(shillings)) })}</p>}
      <p className="text-xs text-[#94a3ad]">{t("Names and amounts are saved on a public record, so nicknames are fine.")}</p>
      <button className={cls.primary} disabled={!!missing || move.busy || !shop} onClick={start}>{move.busy ? t("One moment…") : t("Start the group")}</button>
      {missing && (name || amount) && <p className="text-center text-sm text-[#aab7c0]">{tr(missing)}</p>}
      <MoveStatus state={move.state} done={t("Your group is ready.")} />
    </Card>
  );
}

function Groups() {
  const { t } = useText();
  const { rpc, status } = useData();
  const [open, setOpen] = useState<boolean | null>(null);
  useEffect(() => { if (rpc) savingsOpen(rpc).then(setOpen).catch((e) => { console.warn(e); setOpen(true); }); }, [rpc]);
  if (status === "error") return <Note tone="bad">{t("We can't reach the network right now. Please reload in a moment.")}</Note>;
  if (open === false) return <Note tone="plain">{t("Savings groups aren't open yet. Please come back soon.")}</Note>;
  return <><MyGroups /><StartGroup /></>;
}

export default function Page() {
  const { t } = useText();
  return (
    <div className="flex flex-col gap-5">
      <PageTitle title={t("Savings groups")}>{t("A cash round without the cash box. Everyone pays the same amount, and each round the whole pot goes to one member, until everyone has had a turn.")}</PageTitle>
      <NeedsAccount why={t("Sign in to save with a group")}><Groups /></NeedsAccount>
      <Card title={t("How it stays fair")}>
        <ul className="flex list-disc flex-col gap-2 pl-5 text-sm leading-relaxed text-[#aab7c0]">
          <li>{t("No treasurer. The pot is held by a program that only pays the member whose turn it is.")}</li>
          <li>{t("Nothing starts until every member has agreed to the amount, the dates and the order of turns.")}</li>
          <li>{t("If someone hasn't paid by the due date, the pot can go out without their share, and they still owe it to that person.")}</li>
          <li>{t("Anyone behind on payments waits until they catch up before they get the pot.")}</li>
          <li>{t("It can't force someone to keep paying after their turn. Save with people you know, and put the most trusted first.")}</li>
        </ul>
      </Card>
    </div>
  );
}
