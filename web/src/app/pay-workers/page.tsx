"use client";
import { PayWorkers } from "@/components/PayWorkers";
import { NeedsAccount } from "@/components/SignIn";
import { Note, PageTitle } from "@/components/ui";
import { useData } from "@/state/data";

function Pay() {
  const { shop, balances, status, sendToPhone } = useData();
  if (status === "error") return <Note tone="bad">We can&apos;t reach the network right now. Please reload in a moment.</Note>;
  if (status === "closed" || (shop && !sendToPhone)) return <Note tone="plain">Paying a list isn&apos;t switched on yet.</Note>;
  if (!shop || !balances) return <Note tone="wait">Loading your balance…</Note>;
  return <PayWorkers shop={shop} usdc={balances.usdc} />;
}

export default function Page() {
  return (
    <div className="flex flex-col gap-5">
      <PageTitle title="Pay your workers">One list, one approval, everyone paid. Works for casual workers and co-op members.</PageTitle>
      <NeedsAccount why="Sign in to pay a list"><Pay /></NeedsAccount>
    </div>
  );
}
