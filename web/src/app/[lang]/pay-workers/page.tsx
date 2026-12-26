"use client";
import { PayWorkers } from "@/components/PayWorkers";
import { NeedsAccount } from "@/components/SignIn";
import { Note, PageTitle } from "@/components/ui";
import { useData } from "@/state/data";
import { useText } from "@/i18n/client";

function Pay() {
  const { t } = useText();
  const { shop, balances, status, sendToPhone } = useData();
  if (status === "error") return <Note tone="bad">{t("We can't reach the network right now. Please reload in a moment.")}</Note>;
  if (status === "closed" || (shop && !sendToPhone)) return <Note tone="plain">{t("Paying a list isn't switched on yet.")}</Note>;
  if (!shop || !balances) return <Note tone="wait">{t("Loading your balance…")}</Note>;
  return <PayWorkers shop={shop} usdc={balances.usdc} />;
}

export default function Page() {
  const { t } = useText();
  return (
    <div className="flex flex-col gap-5">
      <PageTitle title={t("Pay your workers")}>{t("One list, one approval, everyone paid. Works for casual workers and co-op members.")}</PageTitle>
      <NeedsAccount why={t("Sign in to pay a list")}><Pay /></NeedsAccount>
    </div>
  );
}
