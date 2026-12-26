"use client";
import { type ReactNode, useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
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

type Saved = Bill & { paid?: string };
type Book = { bills: Saved[]; suppliers: Supplier[] };
const store = deviceStore<Book>();
const EMPTY: Book = { bills: [], suppliers: [] };
const idOf = (b: Bill) => `${b.to}:${billKey(b.number)}`;

const Check = ({ ok, children }: { ok: boolean; children: ReactNode }) => (
  <li className="flex gap-2 text-sm text-[#d5dde2]"><span className={ok ? "text-emerald-300" : "text-amber-300"} aria-hidden>{ok ? "✓" : "!"}</span><span>{children}</span></li>
);

function BillCard({ bill, shop, usdc, suppliers, onApproveSupplier, onPaid, onRemove }: {
  bill: Saved; shop: Shop; usdc: bigint; suppliers: Supplier[];
  onApproveSupplier: () => void; onPaid: (signature: string) => void; onRemove: () => void;
}) {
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

  const busy = step !== "idle";
  const short = usdc < cost;
  const ready = check.is === "approved" && !!found && !found.paid && found.canReceive && bill.to !== owner;
  return (
    <Card title={bill.from} right={<span className="text-xs text-[#94a3ad]">Bill {bill.number}</span>}>
      <p className="text-3xl font-semibold text-white">{ugx(bill.ugx)} <span className="text-sm font-normal text-[#aab7c0]">{usd(cost, shop.usdcDecimals)}</span></p>
      {bill.note && <p className="break-words text-sm text-[#aab7c0]">{bill.note}</p>}
      {found?.paid ? (
        <>
          <Note tone="good">You&apos;ve already paid this bill. <a className="whitespace-nowrap font-medium underline underline-offset-2" href={explorerTx(found.paid)} target="_blank" rel="noreferrer">See receipt</a></Note>
          <button className={cls.outline} onClick={() => onPaid(found.paid!)}>Move to paid</button>
        </>
      ) : (
        <>
          <ul className="flex flex-col gap-1.5">
            {check.is === "approved" && <Check ok>The account belongs to <strong>{check.supplier.name}</strong>, on your approved list</Check>}
            {check.is === "new" && <Check ok={false}>This supplier isn&apos;t on your approved list</Check>}
            {check.is === "approved" && check.supplier.name.toLowerCase() !== bill.from.toLowerCase() && <Check ok={false}>The bill calls them &quot;{bill.from}&quot;</Check>}
            {found && <Check ok>You haven&apos;t paid this bill number before</Check>}
            {found && !found.canReceive && <Check ok={false}>Their account can&apos;t receive dollars yet. Ask them to add test money once.</Check>}
            {bill.to === owner && <Check ok={false}>This bill pays your own account</Check>}
          </ul>
          {check.is === "changed" && (
            <Note tone="bad">
              <strong>Stop and check.</strong> You know {check.supplier.name}, but this bill sends the money to a different account ({shortAddr(bill.to)}, not {shortAddr(check.supplier.account)}). This is a common trick. Call them on a number you already have.
            </Note>
          )}
          {check.is !== "approved" && bill.to !== owner && (
            <>
              <p className="break-all text-xs text-[#94a3ad]">Account number: {bill.to}</p>
              <label className="flex items-start gap-2 text-sm text-[#d5dde2]">
                <input type="checkbox" checked={sure} onChange={(e) => setSure(e.target.checked)} className="mt-1" />
                I called them and they confirmed this account number
              </label>
              <button className={cls.outline} disabled={!sure} onClick={onApproveSupplier}>Add to my approved suppliers</button>
            </>
          )}
          {ready && short && !busy && <Note tone="plain">That&apos;s more than you have. <Link href="/top-up" className={`${cls.link} underline`}>Top up</Link></Note>}
          {check.is === "approved" && (
            <button className={cls.primary} onClick={pay} disabled={!ready || busy || short}>
              {step === "approve" ? (session!.kind === "wallet" ? "Confirm in your wallet…" : "One moment…") : step === "sending" ? "Paying…" : `Approve and pay ${ugx(bill.ugx)}`}
            </button>
          )}
          <button className={cls.link} disabled={busy} onClick={onRemove}>Don&apos;t pay, remove this bill</button>
        </>
      )}
      {problem && <div aria-live="polite"><Note tone={problem.cancelled ? "plain" : "bad"}>{problem.message}</Note></div>}
    </Card>
  );
}

function Suppliers({ suppliers, onChange }: { suppliers: Supplier[]; onChange: (s: Supplier[]) => void }) {
  const [name, setName] = useState("");
  const [account, setAccount] = useState("");
  const known = suppliers.some((s) => s.account === account.trim());
  const add = () => {
    onChange([...suppliers, { name: name.trim().slice(0, 60), account: account.trim() as Address }]);
    setName(""); setAccount("");
  };
  return (
    <Card title="My approved suppliers">
      {suppliers.length ? (
        <ul className="flex flex-col divide-y divide-[#23264a]">
          {suppliers.map((s) => (
            <li key={s.account} className="flex items-center justify-between gap-3 py-2.5">
              <span className="min-w-0"><span className="block truncate text-sm font-medium text-white">{s.name}</span><span className="text-xs text-[#94a3ad]">{shortAddr(s.account)}</span></span>
              <button className={cls.secondary} aria-label={`Remove ${s.name}`} onClick={() => onChange(suppliers.filter((x) => x !== s))}>Remove</button>
            </li>
          ))}
        </ul>
      ) : <p className="text-sm text-[#aab7c0]">Nobody yet. You can only pay suppliers on this list.</p>}
      <details>
        <summary className="cursor-pointer text-sm font-medium text-[#38c8ff]">Add a supplier</summary>
        <div className="mt-3 flex flex-col gap-3">
          <input aria-label="Supplier name" placeholder="Supplier name" value={name} onChange={(e) => setName(e.target.value)} className={cls.input} />
          <input aria-label="Their account number" placeholder="Their account number" value={account} onChange={(e) => setAccount(e.target.value)} className={cls.input} />
          {known && <Note tone="plain">That account is already on your list.</Note>}
          <button className={cls.outline} disabled={!name.trim() || !isAddress(account.trim()) || known} onClick={add}>Add supplier</button>
        </div>
      </details>
    </Card>
  );
}

export function Bills({ shop, usdc }: { shop: Shop; usdc: bigint }) {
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
      if (bill && "problem" in bill) setNotice(bill.problem);
      change((b) => {
        if (!bill || "problem" in bill) return b;
        const have = b.bills.find((x) => sameBill(x, bill));
        if (!have) return { ...b, bills: [bill, ...b.bills] };
        setNotice(have.paid ? `You've already paid bill ${have.number}.` : have.ugx === bill.ugx ? null : `You already have bill ${have.number} for ${ugx(have.ugx)}. This link asks for ${ugx(bill.ugx)}, so ask the supplier which is right.`);
        return b;
      });
    };
    open();
    window.addEventListener("hashchange", open);
    return () => window.removeEventListener("hashchange", open);
  }, [change]);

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
        <Card title="No bills to pay">
          <p className="text-sm text-[#aab7c0]">When a supplier sends you a bill link, open it on this device and it will show up here.</p>
        </Card>
      )}
      {paid.length > 0 && (
        <Card title="Paid">
          <ul className="flex flex-col divide-y divide-[#23264a]">
            {paid.map((b) => (
              <li key={idOf(b)} className="flex items-center justify-between gap-3 py-2.5 text-sm">
                <span className="min-w-0"><span className="block truncate font-medium text-white">{b.from}</span><span className="text-xs text-[#94a3ad]">Bill {b.number} · <a className="underline underline-offset-2 hover:text-[#0af0f5]" href={explorerTx(b.paid!)} target="_blank" rel="noreferrer">Receipt</a></span></span>
                <span className="shrink-0 font-semibold text-[#d5dde2]">{ugx(b.ugx)}</span>
              </li>
            ))}
          </ul>
        </Card>
      )}
      <Suppliers suppliers={book.suppliers} onChange={(suppliers) => change((b) => ({ ...b, suppliers }))} />
      <p className="text-center text-xs text-[#94a3ad]">Kept on this device only. Clearing your browser removes the list, but a paid bill still can&apos;t be paid twice.</p>
    </>
  );
}
