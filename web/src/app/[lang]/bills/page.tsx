"use client";
import Link from "@/components/Link";
import { Bills } from "@/components/Bills";
import { NeedsAccount } from "@/components/SignIn";
import { Note, PageTitle, cls } from "@/components/ui";
import { useData } from "@/state/data";
import { useText } from "@/i18n/client";

function Loaded() {
  const { t } = useText();
  const { shop, balances, status, sponsor } = useData();
  if (status === "error") return <Note tone="bad">{t("We can't reach the network right now. Please reload in a moment.")}</Note>;
  if (status === "closed" || (shop && !sponsor)) return <Note tone="plain">{t("Bills aren't switched on yet.")}</Note>;
  if (!shop || !balances) return <Note tone="wait">{t("Loading your balance…")}</Note>;
  return <Bills shop={shop} usdc={balances.usdc} />;
}

export default function Page() {
  const { t } = useText();
  return (
    <div className="flex flex-col gap-5">
      <PageTitle title={t("Supplier bills")}>{t("Nothing is paid until the account is on your list and you approve. Test money only.")}</PageTitle>
      <NeedsAccount why={t("Sign in to see your bills")}><Loaded /></NeedsAccount>
      <Link href="/bills/request" className={`${cls.link} text-center`}>{t("Are you the supplier? Ask for payment")}</Link>
    </div>
  );
}
