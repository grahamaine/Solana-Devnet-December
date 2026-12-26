"use client";
import Link from "next/link";
import { Card, PageTitle, TestBadge, cls } from "@/components/ui";
import { useData } from "@/state/data";

/** Every way to pay someone, in one place. Each page asks for sign-in itself. */
export default function Page() {
  const { sendToPhone } = useData();
  return (
    <div className="flex flex-col gap-5">
      <PageTitle title="Pay">Choose who you&apos;re paying. Test money only.</PageTitle>
      {sendToPhone && (
        <>
          <Card title="Pay your workers" right={<TestBadge />}>
            <p className="text-sm text-[#aab7c0]">One list, one approval, everyone paid. In shillings, to MTN phones or accounts here.</p>
            <Link href="/pay-workers" className={cls.outline}>Pay a list</Link>
          </Card>
          <Card title="Send money to a phone" right={<TestBadge />}>
            <p className="text-sm text-[#aab7c0]">To mobile money in Rwanda or Uganda. They don&apos;t need an account here.</p>
            <Link href="/send" className={cls.outline}>Send money</Link>
          </Card>
        </>
      )}
      <Card title="Supplier bills">
        <p className="text-sm text-[#aab7c0]">Check who a bill really comes from before you pay it, or ask a customer to pay you.</p>
        <div className="grid grid-cols-2 gap-3">
          <Link href="/bills" className={cls.outline}>Pay a bill</Link>
          <Link href="/bills/request" className={cls.outline}>Ask for payment</Link>
        </div>
      </Card>
    </div>
  );
}
