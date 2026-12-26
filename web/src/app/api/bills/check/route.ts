import { isAddress } from "@solana/kit";
import { readBill } from "@/lib/bills";
import { loadBalances, loadShop } from "@/lib/chain";
import { findBillPayment } from "@/lib/server/bill-payment";
import { getSponsor, serverRpc } from "@/lib/server/env";
import { failed, problem, readJson } from "@/lib/server/respond";

export const dynamic = "force-dynamic";

/** Has this owner already paid this bill, and can the supplier's account receive dollars? */
export async function POST(req: Request) {
  const sponsor = await getSponsor();
  if (!sponsor) return problem({ message: "Bills are switched off right now." }, 503);
  const body = await readJson(req);
  const bill = readBill(body?.bill);
  if (typeof body?.owner !== "string" || !isAddress(body.owner)) return problem({ message: "Bad request" });
  if ("problem" in bill) return problem({ message: bill.problem });
  try {
    const shop = await loadShop(serverRpc);
    if (!shop) return problem({ message: "The shop isn't open yet." }, 503);
    const [paid, theirs] = await Promise.all([findBillPayment(sponsor.address, body.owner, bill), loadBalances(serverRpc, shop, bill.to)]);
    return Response.json({ paid, canReceive: theirs.hasUsdcAccount });
  } catch (e) {
    return failed(e);
  }
}
