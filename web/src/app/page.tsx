"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import { ActivityList } from "@/components/ActivityList";
import { InstallApp } from "@/components/InstallApp";
import { SignIn } from "@/components/SignIn";
import { Card, Note, TestBadge, cls } from "@/components/ui";
import { PRIVY_APP_ID } from "@/lib/config";
import { formatUnits, usd } from "@/lib/format";
import { savingsOpen } from "@/lib/savings";
import { useData } from "@/state/data";
import { useSession } from "@/state/session";

function Welcome() {
  return (
    <div className="flex flex-col gap-7">
      <section className="rise-in text-center">
        <h1 className="font-display text-4xl font-semibold leading-[1.1] tracking-tight text-white sm:text-5xl">
          Split any bill.{" "}
          <span className="block bg-gradient-to-r from-[#b56bff] via-[#5b8cff] to-[#0af0f5] bg-clip-text pb-1 italic text-transparent">Fair to the cent.</span>
        </h1>
        <p className="mx-auto mt-4 max-w-md text-base leading-relaxed text-[#aab7c0]">Top up a small balance and use a credit when you need it. No subscription.</p>
      </section>
      <div id="start" className="scroll-mt-24"><SignIn /></div>
      <ol className="grid gap-3 text-sm sm:grid-cols-3">
        {[PRIVY_APP_ID ? "Sign in with your email" : "Connect your wallet", "Top up your balance", "Split your first bill"].map((t, i) => (
          <li key={t} className="flex items-center gap-3 text-[#d5dde2]">
            <span className="grid h-7 w-7 shrink-0 place-items-center rounded-full bg-[#0af0f5]/15 text-xs font-semibold text-[#0af0f5]">{i + 1}</span>{t}
          </li>
        ))}
      </ol>
      <InstallApp canHide />
    </div>
  );
}

function Home() {
  const { rpc, shop, balances, status, sendToPhone } = useData();
  const [groupsOpen, setGroupsOpen] = useState(false); // hidden until the program is on the network
  useEffect(() => { if (rpc) savingsOpen(rpc).then(setGroupsOpen).catch(console.warn); }, [rpc]);
  const credits = balances?.credits ?? 0n;
  return (
    <div className="flex flex-col gap-5">
      <section className="rise-in relative overflow-hidden rounded-3xl bg-gradient-to-br from-[#8a1fe0] via-[#4a2be0] to-[#0b63c4] p-6 text-white shadow-xl shadow-black/40">
        <h1 className="text-sm text-indigo-100">Your balance</h1>
        <p className="mt-1 text-5xl font-bold" data-testid="credits">
          {balances && shop ? formatUnits(credits, shop.creditDecimals) : status === "closed" ? "0" : "…"}
          <span className="ml-2 text-lg font-semibold text-indigo-100">credits</span>
        </p>
        <p className="mt-3 text-sm text-indigo-100">{balances && shop ? <>Money ready to top up with: <strong>{usd(balances.usdc, shop.usdcDecimals)}</strong></> : "\u00a0"}</p>
      </section>

      {status === "closed" && <Note tone="bad">The shop isn&apos;t open yet. Please come back soon.</Note>}
      {status === "error" && <Note tone="bad">We can&apos;t reach the network right now. Please reload in a moment.</Note>}

      {balances && status === "ready" && (credits > 0n ? (
        <div className="grid grid-cols-2 gap-3">
          <Link href="/split" className={cls.primary}>Split a bill</Link>
          <Link href="/top-up" className={cls.outline}>Top up</Link>
        </div>
      ) : (
        <Card title="You're signed in. Next step:">
          <p className="text-sm text-[#aab7c0]">Add some credits, and you can split your first bill. It takes about a minute.</p>
          <Link href="/top-up" className={cls.primary}>Top up your balance</Link>
        </Card>
      ))}
      {groupsOpen && (
        <Card title="Save with a group">
          <p className="text-sm text-[#aab7c0]">A cash round where nobody has to hold the cash. Each round the pot goes to one member.</p>
          <Link href="/groups" className={cls.outline}>Savings groups</Link>
        </Card>
      )}
      {sendToPhone && (
        <Card title="Send money to a phone" right={<TestBadge />}>
          <p className="text-sm text-[#aab7c0]">To mobile money in Rwanda or Uganda. They don&apos;t need an account here.</p>
          <Link href="/send" className={cls.outline}>Send money</Link>
        </Card>
      )}
      <Card title="Supplier bills">
        <p className="text-sm text-[#aab7c0]">Check who a bill really comes from before you pay it, or ask a customer to pay you.</p>
        <div className="grid grid-cols-2 gap-3">
          <Link href="/bills" className={cls.outline}>Pay a bill</Link>
          <Link href="/bills/request" className={cls.outline}>Ask for payment</Link>
        </div>
      </Card>
      {sendToPhone && (
        <Card title="Pay your workers" right={<TestBadge />}>
          <p className="text-sm text-[#aab7c0]">One list, one approval, everyone paid. In shillings, to MTN phones or accounts here.</p>
          <Link href="/pay-workers" className={cls.outline}>Pay a list</Link>
        </Card>
      )}
      <Card title="Collect money together">
        <p className="text-sm text-[#aab7c0]">One link for school fees, a wedding or a funeral. People can give without an account.</p>
        <Link href="/collect" className={cls.outline}>Start a collection</Link>
      </Card>
      <Card title="Recent" right={<Link href="/history" className={cls.link}>See all</Link>}><ActivityList limit={3} /></Card>
      <InstallApp canHide />
    </div>
  );
}

export default function Page() {
  const { session } = useSession();
  return session ? <Home /> : <Welcome />;
}
