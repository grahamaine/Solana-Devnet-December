"use client";
import { useState } from "react";
import Link from "next/link";
import { CopyNumber } from "@/components/CopyNumber";
import { NeedsAccount } from "@/components/SignIn";
import { Card, Note, PageTitle, cls } from "@/components/ui";
import { billLink, billUsdc, readBill } from "@/lib/bills";
import { usd } from "@/lib/format";
import { ugx } from "@/lib/mobile-money";
import { useData } from "@/state/data";
import { useSession } from "@/state/session";

function Request() {
  const { session } = useSession();
  const { balances } = useData();
  const [form, setForm] = useState({ from: "", number: "", amount: "", note: "" });
  const [link, setLink] = useState<string | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const set = (k: keyof typeof form) => (e: { target: { value: string } }) => { setForm({ ...form, [k]: e.target.value }); setLink(null); setProblem(null); };
  const amount = /^[\d,\s]+$/.test(form.amount) ? Number(form.amount.replace(/[,\s]/g, "")) : NaN;

  const make = () => {
    const bill = readBill({ ...form, to: session!.address, ugx: amount });
    if ("problem" in bill) return setProblem(bill.problem);
    setLink(billLink(location.origin, bill));
  };
  const message = `Bill ${form.number.trim()} from ${form.from.trim()}: ${ugx(amount)}\n${link}`;
  const field = (k: "from" | "number" | "note", label: string, placeholder: string) => (
    <label className="flex flex-col gap-1.5 text-sm text-[#aab7c0]">{label}
      <input value={form[k]} onChange={set(k)} placeholder={placeholder} className={cls.input} />
    </label>
  );
  return (
    <>
      {balances && !balances.hasUsdcAccount && (
        <Note tone="bad">Your account can&apos;t receive dollars yet. <Link href="/top-up" className="underline">Add your free test money</Link> once, then you can be paid.</Note>
      )}
      <Card title="New bill">
        {field("from", "Your business name", "Mama Aisha Fresh Produce")}
        {field("number", "Bill number", "INV-001")}
        <label className="flex flex-col gap-1.5 text-sm text-[#aab7c0]">Amount in shillings
          <input inputMode="numeric" value={form.amount} onChange={set("amount")} placeholder="5,000" className={cls.input} />
          {amount > 0 && <span className="text-xs">You receive {usd(billUsdc(amount, 6))} in test dollars</span>}
        </label>
        {field("note", "What it's for (optional)", "Vegetables, week 52")}
        <button className={cls.primary} onClick={make}>Make the bill link</button>
        {problem && <div aria-live="polite"><Note tone="bad">{problem}</Note></div>}
      </Card>
      {link && (
        <Card title="Send it to your customer">
          <a className={cls.primary} href={`https://wa.me/?text=${encodeURIComponent(message)}`} target="_blank" rel="noreferrer">Share on WhatsApp</a>
          <CopyNumber value={link} />
          <p className="text-xs text-[#94a3ad]">Anyone with the link can read the bill. Your customer may call you to confirm your account number, which is on your Account page.</p>
        </Card>
      )}
    </>
  );
}

export default function Page() {
  return (
    <div className="flex flex-col gap-5">
      <PageTitle title="Ask for payment">Make a bill in shillings and send it on WhatsApp.</PageTitle>
      <NeedsAccount why="Sign in to make a bill"><Request /></NeedsAccount>
    </div>
  );
}
