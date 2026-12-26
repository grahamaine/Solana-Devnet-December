"use client";
import { ActivityList } from "@/components/ActivityList";
import { NeedsAccount } from "@/components/SignIn";
import { Card, PageTitle } from "@/components/ui";
import { useText } from "@/i18n/client";

export default function Page() {
  const { t } = useText();
  return (
    <div className="flex flex-col gap-5">
      <PageTitle title={t("History")}>{t("Your latest top-ups and bill splits, each with a public receipt.")}</PageTitle>
      <NeedsAccount why={t("Sign in to see your history")}><Card><ActivityList limit={8} /></Card></NeedsAccount>
    </div>
  );
}
