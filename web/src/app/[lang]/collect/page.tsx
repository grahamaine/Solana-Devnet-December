"use client";
import { CollectForm } from "@/components/CollectForm";
import { NeedsAccount } from "@/components/SignIn";
import { PageTitle } from "@/components/ui";
import { useText } from "@/i18n/client";

export default function Page() {
  const { t } = useText();
  return (
    <div className="flex flex-col gap-5">
      <PageTitle title={t("Collect money together")}>{t("One link for school fees, a wedding or a funeral. People give in shillings, and everyone sees the total.")}</PageTitle>
      <NeedsAccount why={t("Sign in to start a collection")}><CollectForm /></NeedsAccount>
    </div>
  );
}
