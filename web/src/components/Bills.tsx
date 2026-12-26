"use client";
import { type ReactNode, useCallback, useEffect, useRef, useState } from "react";
import Link from "@/components/Link";
import { type Address, isAddress, signature } from "@solana/kit";
import { type Bill, type Supplier, billFromHash, billKey, billUsdc, checkSupplier, sameBill } from "@/lib/bills";
import { type Shop, waitForConfirmation } from "@/lib/chain";
import { deviceStore, post, signBuilt } from "@/lib/client";
import { explorerTx } from "@/lib/config";
import { type Problem, toProblem } from "@/lib/errors";
import { shortAddr, usd } from "@/lib/format";
import { ugx } from "@/lib/mobile-money";
import { useData } from "@/state/data";
import { useSession } from "@/state/session";
import { Card, Note, cls } from "./ui";
import { InEnglish, useText } from "@/i18n/client";

type Saved = Bill & { paid?: string };
type Book = { bills: Saved[]; suppliers: Supplier[] };
const store = deviceStore<Book>();
const EMPTY: Book = { bills: [], suppliers: [] };
const idOf = (b: Bill) => `${b.to}:${billKey(b.number)}`;

const Check = ({ ok, children }: { ok: boolean; children: ReactNode }) => (
  <li className="flex gap-2 text-sm text-[#d5dde2]"><span className={ok ? "text-emerald-300" : "text-amber-300"} aria-hidden>{ok ? "✓" : "!"}</span><span>{children}</span></li>
);

const CHANGED = "You know {name}, but this bill sends the money to a different account ({asked}, not {known}). This is a common trick. Call them on a number you already have.";
const CALLED = "I called them and they confirmed this account number";

function BillCard({ bill, shop, usdc, suppliers, onApproveSupplier, onPaid, onRemove }: {
  bill: Saved; shop: Shop; usdc: bigint; suppliers: Supplier[];
  onApproveSupplier: () => void; onPaid: (signature: string) => void; onRemove: () => void;
}) {
  const { t, rich, tr } = useText();
  const { session } = useSession();
  const { rpc, refresh } = useData();
  const [found, setFound] = useState<{ paid: string | null; canReceive: boolean } | null>(null);
  const [step, setStep] = useState<"idle" | "approve" | "sending">("idle");
  const [problem, setProblem] = useState<Problem | null>(null);
  const [sure, setSure] = useState(false);
  const running = useRef(false);
  const owner = session!.address;
  const cost = billUsdc(bill.ugx, shop.usdcDecimals);
  const check = checkSupplier(bill, suppliers);

  const id = idOf(bill);
  useEffect(() => {
    let live = true;
    post("/api/bills/check", { owner, bill }).then((r) => live && setFound(r)).catch((e) => live && setProblem(toProblem(e)));
    return () => { live = false; };
  }, [owner, id]); // eslint-disable-line react-hooks/exhaustive-deps

  const pay = async () => {
    if (running.current || !rpc) return; // no double submits
    running.current = true;
    setProblem(null);
    setStep("approve");
    try {
      const { transaction, order } = await post("/api/bills", { owner, bill });
      const signed = await signBuilt(session!.signer, transaction);
      setStep("sending");
      const sent = await post("/api/bills/pay", { order, transaction: signed });
      await waitForConfirmation(rpc, signature(sent.signature));
      onPaid(sent.signature);
      refresh();
    } catch (e) {
      setProblem(toProblem(e));
      // It may have gone through after all. Look before letting anyone try again; paying twice is refused anyway.
      post("/api/bills/check", { owner, bill }).then(setFound).catch(() => {});
    } finally {
      running.current = false;
      setStep("idle");
    }
  };

  const changed = check.is === "changed" ? { name: check.supplier.name, asked: shortAddr(bill.to), known: shortAddr(check.supplier.account) } : undefined;
  const busy = step !== "idle";
  const short = usdc < cost;
  const ready = check.is === "approved" && !!found && !found.paid && found.canReceive && bill.to !== owner;
  return (
    <Card title={bill.from} right={<span className="text-xs text-[#94a3ad]">{t("Bill {number}", { number: bill.number })}</span>}>
      <p className="text-3xl font-semibold text-white">{ugx(bill.ugx)} <span className="text-sm font-normal text-[#aab7c0]">{usd(cost, shop.usdcDecimals)}</span></p>
      {bill.note && <p className="break-words text-sm text-[#aab7c0]">{bill.note}</p>}
      {found?.paid ? (
        <>
          <Note tone="good">{t("You've already paid this bill.")} <a className="whitespace-nowrap font-medium underline underline-offset-2" href={explorerTx(found.paid)} target="_blank" rel="noreferrer">{t("See receipt")}</a></Note>
          <button className={cls.outline} onClick={() => onPaid(found.paid!)}>{t("Move to paid")}</button>
        </>
      ) : (
        <>
          <ul className="flex flex-col gap-1.5">
            {check.is === "approved" && <Check ok>{rich("The account belongs to <b>{name}</b>, on your approved list", { b: (c) => <strong>{c}</strong> }, { name: check.supplier.name })}</Check>}
            {check.is === "new" && <Check ok={false}>{t("This supplier isn't on your approved list")}</Check>}
            {check.is === "approved" && check.supplier.name.toLowerCase() !== bill.from.toLowerCase() && <Check ok={false}>{t("The bill calls them \"{from}\"", { from: bill.from })}</Check>}
            {found && <Check ok>{t("You haven't paid this bill number before")}</Check>}
            {found && !found.canReceive && <Check ok={false}>{t("Their account can't receive dollars yet. Ask them to add test money once.")}</Check>}
            {bill.to === owner && <Check ok={false}>{t("This bill pays your own account")}</Check>}
          </ul>
          {check.is === "changed" && (
            <Note tone="bad">
              <strong>{t("Stop and check.")}</strong> {t(CHANGED, changed)}
              <InEnglish k={CHANGED} vars={changed} />
            </Note>
          )}
          {check.is !== "approved" && bill.to !== owner && (
            <>
              <p className="break-all text-xs text-[#94a3ad]">{t("Account number: {to}", { to: bill.to })}</p>
              <label className="flex items-start gap-2 text-sm text-[#d5dde2]">
                <input type="checkbox" checked={sure} onChange={(e) => setSure(e.target.checked)} className="mt-1" />
                <span>{t(CALLED)}<InEnglish k={CALLED} /></span>
              </label>
              <button className={cls.outline} disabled={!sure} onClick={onApproveSupplier}>{t("Add to my approved suppliers")}</button>
            </>
          )}
          {ready && short && !busy && <Note tone="plain">{t("That's more than you have.")} <Link href="/top-up" className={`${cls.link} underline`}>{t("Top up")}</Link></Note>}
          {check.is === "approved" && (
            <button className={cls.primary} onClick={pay} disabled={!ready || busy || short}>
              {step === "approve" ? (session!.kind === "wallet" ? t("Confirm in your wallet…") : t("One moment…")) : step === "sending" ? t("Paying…") : <>{t("Approve and pay {amount}", { amount: ugx(bill.ugx) })}<InEnglish k="Approve and pay {amount}" vars={{ amount: ugx(bill.ugx) }} /></>}
            </button>
          )}
          <button className={cls.link} disabled={busy} onClick={onRemove}>{t("Don't pay, remove this bill")}</button>
        </>
      )}
      {problem && <div aria-live="polite"><Note tone={problem.cancelled ? "plain" : "bad"}>{tr(problem.message)}</Note></div>}
    </Card>
  );
}

function Suppliers({ suppliers, onChange }: { suppliers: Supplier[]; onChange: (s: Supplier[]) => void }) {
  const { t } = useText();
  const [name, setName] = useState("");
  const [account, setAccount] = useState("");
  const known = suppliers.some((s) => s.account === account.trim());
  const add = () => {
    onChange([...suppliers, { name: name.trim().slice(0, 60), account: account.trim() as Address }]);
    setName(""); setAccount("");
  };
  return (
    <Card title={t("My approved suppliers")}>
      {suppliers.length ? (
        <ul className="flex flex-col divide-y divide-[#23264a]">
          {suppliers.map((s) => (
            <li key={s.account} className="flex items-center justify-between gap-3 py-2.5">
              <span className="min-w-0"><span className="block truncate text-sm font-medium text-white">{s.name}</span><span className="text-xs text-[#94a3ad]">{shortAddr(s.account)}</span></span>
              <button className={cls.secondary} aria-label={t("Remove {name}", { name: s.name })} onClick={() => onChange(suppliers.filter((x) => x !== s))}>{t("Remove")}</button>
            </li>
          ))}
        </ul>
      ) : <p className="text-sm text-[#aab7c0]">{t("Nobody yet. You can only pay suppliers on this list.")}</p>}
      <details>
        <summary className="cursor-pointer text-sm font-medium text-[#38c8ff]">{t("Add a supplier")}</summary>
        <div className="mt-3 flex flex-col gap-3">
          <input aria-label={t("Supplier name")} placeholder={t("Supplier name")} value={name} onChange={(e) => setName(e.target.value)} className={cls.input} />
          <input aria-label={t("Their account number")} placeholder={t("Their account number")} value={account} onChange={(e) => setAccount(e.target.value)} className={cls.input} />
          {known && <Note tone="plain">{t("That account is already on your list.")}</Note>}
          <button className={cls.outline} disabled={!name.trim() || !isAddress(account.trim()) || known} onClick={add}>{t("Add supplier")}</button>
        </div>
      </details>
    </Card>
  );
}

export function Bills({ shop, usdc }: { shop: Shop; usdc: bigint }) {
  const { t, tr } = useText();
  const { session } = useSession();
  const key = `bills:${session!.address}`;
  const [book, setBook] = useState<Book | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const change = useCallback((f: (b: Book) => Book) => {
    // Read again first: another tab may have added something.
    const next = f(store.read(key) ?? EMPTY);
    store.write(key, next);
    setBook(next);
  }, [key]);

  // A bill arrives as a link. It is only saved here; nothing is paid.
  useEffect(() => {
    const open = () => {
      const bill = billFromHash(location.hash);
      if (bill) history.replaceState(null, "", location.pathname);
      if (bill && "problem" in bill) setNotice(tr(bill.problem));
      change((b) => {
        if (!bill || "problem" in bill) return b;
        const have = b.bills.find((x) => sameBill(x, bill));
        if (!have) return { ...b, bills: [bill, ...b.bills] };
        setNotice(have.paid ? t("You've already paid bill {number}.", { number: have.number }) : have.ugx === bill.ugx ? null : t("You already have bill {number} for {amount}. This link asks for {other}, so ask the supplier which is right.", { number: have.number, amount: ugx(have.ugx), other: ugx(bill.ugx) }));
        return b;
      });
    };
    open();
    window.addEventListener("hashchange", open);
    return () => window.removeEventListener("hashchange", open);
  }, [change, t, tr]);

  if (!book) return null;
  const waiting = book.bills.filter((b) => !b.paid);
  const paid = book.bills.filter((b) => b.paid);
  const update = (bill: Bill, f: (b: Saved) => Saved | null) =>
    change((b) => ({ ...b, bills: b.bills.flatMap((x) => (sameBill(x, bill) ? f(x) ?? [] : x)) }));
  return (
    <>
      {notice && <Note tone="bad">{notice}</Note>}
      {waiting.map((bill) => (
        <BillCard key={idOf(bill)} bill={bill} shop={shop} usdc={usdc} suppliers={book.suppliers}
          onApproveSupplier={() => change((b) => ({ ...b, suppliers: [...b.suppliers.filter((s) => s.account !== bill.to), { name: bill.from, account: bill.to }] }))}
          onPaid={(sig) => update(bill, (x) => ({ ...x, paid: sig }))}
          onRemove={() => update(bill, () => null)} />
      ))}
      {!waiting.length && (
        <Card title={t("No bills to pay")}>
          <p className="text-sm text-[#aab7c0]">{t("When a supplier sends you a bill link, open it on this device and it will show up here.")}</p>
        </Card>
      )}
      {paid.length > 0 && (
        <Card title={t("Paid")}>
          <ul className="flex flex-col divide-y divide-[#23264a]">
            {paid.map((b) => (
              <li key={idOf(b)} className="flex items-center justify-between gap-3 py-2.5 text-sm">
                <span className="min-w-0"><span className="block truncate font-medium text-white">{b.from}</span><span className="text-xs text-[#94a3ad]">{t("Bill {number}", { number: b.number })} · <a className="underline underline-offset-2 hover:text-[#0af0f5]" href={explorerTx(b.paid!)} target="_blank" rel="noreferrer">{t("Receipt")}</a></span></span>
                <span className="shrink-0 font-semibold text-[#d5dde2]">{ugx(b.ugx)}</span>
              </li>
            ))}
          </ul>
        </Card>
      )}
      <Suppliers suppliers={book.suppliers} onChange={(suppliers) => change((b) => ({ ...b, suppliers }))} />
      <p className="text-center text-xs text-[#94a3ad]">{t("Kept on this device only. Clearing your browser removes the list, but a paid bill still can't be paid twice.")}</p>
    </>
  );
}
