"use client";
import { useRouter } from "next/navigation";
import { CopyNumber } from "@/components/CopyNumber";
import { NeedsAccount } from "@/components/SignIn";
import { Card, PageTitle, cls } from "@/components/ui";
import { useSession } from "@/state/session";

function Account() {
  const { session } = useSession();
  const router = useRouter();
  if (!session) return null;
  return (
    <>
      <Card title={session.kind === "email" ? "Signed in with email" : "Connected wallet"}>
        <p className="text-sm text-white">{session.label}</p>
        <p className="text-sm text-[#aab7c0]">This is your account number. People can use it to send you money, but not to take any.</p>
        <CopyNumber value={session.address} />
      </Card>
      {session.exportKey && (
        <Card title="Take your account with you">
          <p className="text-sm text-[#aab7c0]">Export your key to use this account in another wallet. Anyone who has it controls your account, so never share it.</p>
          <button className={cls.outline} onClick={() => session.exportKey!().catch(() => {})}>Export my key</button>
        </Card>
      )}
      <button className={cls.outline} onClick={async () => { await session.signOut(); router.push("/"); }}>{session.kind === "email" ? "Sign out" : "Disconnect"}</button>
    </>
  );
}

export default function Page() {
  return (
    <div className="flex flex-col gap-5">
      <PageTitle title="Account" />
      <NeedsAccount why="Sign in"><Account /></NeedsAccount>
    </div>
  );
}
