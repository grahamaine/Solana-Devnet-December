"use client";
import Link from "@/components/Link";
import { Card, PageTitle, TestBadge, cls } from "@/components/ui";
import { useText } from "@/i18n/client";
import { useData } from "@/state/data";

/** Every way to pay someone, in one place. Each page asks for sign-in itself. */
export default function Page() {
  const { t } = useText();
  const { sendToPhone } = useData();
  return (
    <div className="flex flex-col gap-5">
      <PageTitle title={t("Pay")}>{t("Choose who you're paying. Test money only.")}</PageTitle>
      {sendToPhone && (
        <>
          <Card title={t("Pay your workers")} right={<TestBadge />}>
            <p className="text-sm text-[#aab7c0]">{t("One list, one approval, everyone paid. In shillings, to MTN phones or accounts here.")}</p>
            <Link href="/pay-workers" className={cls.outline}>{t("Pay a list")}</Link>
          </Card>
          <Card title={t("Send money to a phone")} right={<TestBadge />}>
            <p className="text-sm text-[#aab7c0]">{t("To mobile money in Rwanda or Uganda. They don't need an account here.")}</p>
            <Link href="/send" className={cls.outline}>{t("Send money")}</Link>
          </Card>
        </>
      )}
      <Card title={t("Supplier bills")}>
        <p className="text-sm text-[#aab7c0]">{t("Check who a bill really comes from before you pay it, or ask a customer to pay you.")}</p>
        <div className="grid grid-cols-2 gap-3">
          <Link href="/bills" className={cls.outline}>{t("Pay a bill")}</Link>
          <Link href="/bills/request" className={cls.outline}>{t("Ask for payment")}</Link>
        </div>
      </Card>
    </div>
  );
}
