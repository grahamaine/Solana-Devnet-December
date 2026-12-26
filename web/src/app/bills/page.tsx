"use client";
import Link from "next/link";
import { Bills } from "@/components/Bills";
import { NeedsAccount } from "@/components/SignIn";
import { Note, PageTitle, cls } from "@/components/ui";
import { useData } from "@/state/data";

function Loaded() {
  const { shop, balances, status, sponsor } = useData();
  if (status === "error") return <Note tone="bad">We can&apos;t reach the network right now. Please reload in a moment.</Note>;
  if (status === "closed" || (shop && !sponsor)) return <Note tone="plain">Bills aren&apos;t switched on yet.</Note>;
  if (!shop || !balances) return <Note tone="wait">Loading your balance…</Note>;
  return <Bills shop={shop} usdc={balances.usdc} />;
}

export default function Page() {
  return (
    <div className="flex flex-col gap-5">
      <PageTitle title="Supplier bills">Nothing is paid until the account is on your list and you approve. Test money only.</PageTitle>
      <NeedsAccount why="Sign in to see your bills"><Loaded /></NeedsAccount>
      <Link href="/bills/request" className={`${cls.link} text-center`}>Are you the supplier? Ask for payment</Link>
    </div>
  );
}
