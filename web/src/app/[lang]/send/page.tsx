"use client";
import { SendToPhone } from "@/components/SendToPhone";
import { NeedsAccount } from "@/components/SignIn";
import { Note, PageTitle } from "@/components/ui";
import { useData } from "@/state/data";
import { useText } from "@/i18n/client";

function Send() {
  const { t } = useText();
  const { shop, balances, status, sendToPhone } = useData();
  if (status === "error") return <Note tone="bad">{t("We can't reach the network right now. Please reload in a moment.")}</Note>;
  if (status === "closed" || (shop && !sendToPhone)) return <Note tone="plain">{t("Sending isn't switched on yet.")}</Note>;
  if (!shop || !balances) return <Note tone="wait">{t("Loading your balance…")}</Note>;
  return <SendToPhone shop={shop} usdc={balances.usdc} />;
}

export default function Page() {
  const { t } = useText();
  return (
    <div className="flex flex-col gap-5">
      <PageTitle title={t("Send to a phone")}>{t("Pay in dollars. They get francs or shillings on mobile money.")}</PageTitle>
      <NeedsAccount why={t("Sign in to send money")}><Send /></NeedsAccount>
    </div>
  );
}
