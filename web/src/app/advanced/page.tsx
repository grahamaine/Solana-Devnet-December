"use client";
import { AdminPanel } from "@/components/AdminPanel";
import { PayReceiversPanel } from "@/components/PayReceiversPanel";
import { SignIn } from "@/components/SignIn";
import { Card, PageTitle } from "@/components/ui";
import { CLUSTER, CREDITS_PROGRAM_ID, PAY_RECEIVERS_PROGRAM_ID, explorerAddress } from "@/lib/config";
import { shortAddr } from "@/lib/format";
import { useData } from "@/state/data";
import { useSession } from "@/state/session";

function Row({ label, value, text }: { label: string; value?: string; text?: string }) {
  return (
    <div className="flex items-center justify-between gap-3 text-xs">
      <span className="text-[#94a3ad]">{label}</span>
      {value ? <a href={explorerAddress(value)} target="_blank" rel="noreferrer" title={value} className="font-mono text-[#d5dde2] hover:text-[#14f1b2]">{shortAddr(value)} ↗</a> : <span className="font-mono text-[#d5dde2]">{text}</span>}
    </div>
  );
}

export default function Page() {
  const { session } = useSession();
  const { status, sponsor, shop } = useData();
  return (
    <div className="flex flex-col gap-6">
      <PageTitle title="For crypto users">Pay up to 10 receivers in SOL in one all-or-nothing transaction, and see what runs behind the app.</PageTitle>
      <div className="grid gap-5 lg:grid-cols-2 lg:items-start">
        <div className="flex flex-col gap-5">{!session && <SignIn title="Connect to pay" />}<PayReceiversPanel /></div>
        <div className="flex flex-col gap-5">
          <Card title="Under the hood">
            <Row label="Cluster" text={CLUSTER} />
            <Row label="credits program" value={CREDITS_PROGRAM_ID} />
            <Row label="credits config" text={{ loading: "loading", ready: "initialized", closed: "not deployed or initialized", error: "RPC error" }[status]} />
            {shop && <Row label="Credit mint (Token-2022)" value={shop.creditMint} />}
            <Row label="pay_receivers program" value={PAY_RECEIVERS_PROGRAM_ID} />
            <Row label="Fee sponsor" value={sponsor ?? undefined} text="off, users pay" />
          </Card>
          <AdminPanel />
        </div>
      </div>
    </div>
  );
}
