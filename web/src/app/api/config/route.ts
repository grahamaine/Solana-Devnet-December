import { RPC_URL, TEST_MONEY_ON, getSponsor } from "@/lib/server/env";
import { COLLECTIONS_ON, DISBURSEMENTS_ON } from "@/lib/server/mtn";
import { PUBLIC_RPC } from "@/lib/config";

export const dynamic = "force-dynamic";

/** Public facts the page needs. No keys and no private RPC URL. */
export async function GET() {
  const sponsor = await getSponsor();
  return Response.json({
    sponsor: sponsor?.address ?? null, rpcProxy: RPC_URL !== PUBLIC_RPC,
    testMoney: !!sponsor && TEST_MONEY_ON, mobileMoney: !!sponsor && COLLECTIONS_ON,
    sendToPhone: !!sponsor && DISBURSEMENTS_ON,
  });
}
