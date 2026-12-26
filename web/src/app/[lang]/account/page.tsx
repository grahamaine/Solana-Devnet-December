"use client";
import { useRouter } from "next/navigation";
import { CopyNumber } from "@/components/CopyNumber";
import { NeedsAccount } from "@/components/SignIn";
import { Card, PageTitle, cls } from "@/components/ui";
import { useSession } from "@/state/session";
import { InEnglish, useText } from "@/i18n/client";

const EXPORT = "Export your key to use this account in another wallet. Anyone who has it controls your account, so never share it.";

function Account() {
  const { t } = useText();
  const { session } = useSession();
  const router = useRouter();
  if (!session) return null;
  return (
    <>
      <Card title={session.kind === "email" ? t("Signed in with email") : t("Connected wallet")}>
        <p className="text-sm text-white">{session.label}</p>
        <p className="text-sm text-[#aab7c0]">{t("This is your account number. People can use it to send you money, but not to take any.")}</p>
        <CopyNumber value={session.address} />
      </Card>
      {session.exportKey && (
        <Card title={t("Take your account with you")}>
          <p className="text-sm text-[#aab7c0]">{t(EXPORT)}<InEnglish k={EXPORT} /></p>
          <button className={cls.outline} onClick={() => session.exportKey!().catch(() => {})}>{t("Export my key")}</button>
        </Card>
      )}
      <button className={cls.outline} onClick={async () => { await session.signOut(); router.push("/"); }}>{session.kind === "email" ? t("Sign out") : t("Disconnect")}</button>
    </>
  );
}

export default function Page() {
  const { t } = useText();
  return (
    <div className="flex flex-col gap-5">
      <PageTitle title={t("Account")} />
      <NeedsAccount why={t("Sign in")}><Account /></NeedsAccount>
    </div>
  );
}
