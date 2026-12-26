"use client";
import { useState } from "react";
import Link from "@/components/Link";
import { CopyNumber } from "@/components/CopyNumber";
import { NeedsAccount } from "@/components/SignIn";
import { Card, Note, PageTitle, cls } from "@/components/ui";
import { billLink, billUsdc, readBill } from "@/lib/bills";
import { usd } from "@/lib/format";
import { ugx } from "@/lib/mobile-money";
import { useData } from "@/state/data";
import { useSession } from "@/state/session";
import { useText } from "@/i18n/client";

function Request() {
  const { t, rich, tr } = useText();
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
  const message = `${t("Bill {number} from {from}: {amount}", { number: form.number.trim(), from: form.from.trim(), amount: ugx(amount) })}\n${link}`;
  const field = (k: "from" | "number" | "note", label: string, placeholder: string) => (
    <label className="flex flex-col gap-1.5 text-sm text-[#aab7c0]">{label}
      <input value={form[k]} onChange={set(k)} placeholder={placeholder} className={cls.input} />
    </label>
  );
  return (
    <>
      {balances && !balances.hasUsdcAccount && (
        <Note tone="bad">{rich("Your account can't receive dollars yet. <a>Add your free test money</a> once, then you can be paid.", { a: (c) => <Link href="/top-up" className="underline">{c}</Link> })}</Note>
      )}
      <Card title={t("New bill")}>
        {field("from", t("Your business name"), "Mama Aisha Fresh Produce")}
        {field("number", t("Bill number"), "INV-001")}
        <label className="flex flex-col gap-1.5 text-sm text-[#aab7c0]">{t("Amount in shillings")}
          <input inputMode="numeric" value={form.amount} onChange={set("amount")} placeholder="5,000" className={cls.input} />
          {amount > 0 && <span className="text-xs">{t("You receive {dollars} in test dollars", { dollars: usd(billUsdc(amount, 6)) })}</span>}
        </label>
        {field("note", t("What it's for (optional)"), t("Vegetables, week 52"))}
        <button className={cls.primary} onClick={make}>{t("Make the bill link")}</button>
        {problem && <div aria-live="polite"><Note tone="bad">{tr(problem)}</Note></div>}
      </Card>
      {link && (
        <Card title={t("Send it to your customer")}>
          <a className={cls.primary} href={`https://wa.me/?text=${encodeURIComponent(message)}`} target="_blank" rel="noreferrer">{t("Share on WhatsApp")}</a>
          <CopyNumber value={link} />
          <p className="text-xs text-[#94a3ad]">{t("Anyone with the link can read the bill. Your customer may call you to confirm your account number, which is on your Account page.")}</p>
        </Card>
      )}
    </>
  );
}

export default function Page() {
  const { t } = useText();
  return (
    <div className="flex flex-col gap-5">
      <PageTitle title={t("Ask for payment")}>{t("Make a bill in shillings and send it on WhatsApp.")}</PageTitle>
      <NeedsAccount why={t("Sign in to make a bill")}><Request /></NeedsAccount>
    </div>
  );
}
