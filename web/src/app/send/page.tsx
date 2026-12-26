"use client";
import { SendToPhone } from "@/components/SendToPhone";
import { NeedsAccount } from "@/components/SignIn";
import { Note, PageTitle } from "@/components/ui";
import { useData } from "@/state/data";

function Send() {
  const { shop, balances, status, sendToPhone } = useData();
  if (status === "error") return <Note tone="bad">We can&apos;t reach the network right now. Please reload in a moment.</Note>;
  if (status === "closed" || (shop && !sendToPhone)) return <Note tone="plain">Sending isn&apos;t switched on yet.</Note>;
  if (!shop || !balances) return <Note tone="wait">Loading your balance…</Note>;
  return <SendToPhone shop={shop} usdc={balances.usdc} />;
}

export default function Page() {
  return (
    <div className="flex flex-col gap-5">
      <PageTitle title="Send to a phone">Pay in dollars. They get francs or shillings on mobile money.</PageTitle>
      <NeedsAccount why="Sign in to send money"><Send /></NeedsAccount>
    </div>
  );
}
