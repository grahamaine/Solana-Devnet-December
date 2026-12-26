"use client";
import Link from "@/components/Link";
import { Card, cls } from "@/components/ui";
import { useText } from "@/i18n/client";

export default function NotFound() {
  const { t } = useText();
  return (
    <Card title={t("We can't find that page")}>
      <p className="text-sm text-[#aab7c0]">{t("Check the address, or start again from Home.")}</p>
      <Link href="/" className={cls.outline}>{t("Home")}</Link>
    </Card>
  );
}
