import { loadShop } from "@/lib/chain";
import { MAINNET_USDC } from "@/lib/config";
import { arrives } from "@/lib/mobile-money";
import { getSponsor, serverRpc } from "@/lib/server/env";
import { DISBURSEMENTS_ON, payPhone, phonePayoutStatus } from "@/lib/server/mtn";
import { openOrder } from "@/lib/server/orders";
import { failed, problem, readJson } from "@/lib/server/respond";
import { findPayment, findRefund, refund, sendUnits } from "@/lib/server/send-to-phone";

export const dynamic = "force-dynamic";
export const maxDuration = 30;

/**
 * Step 3, safe to call again and again: once the dollars are here, tells MTN to pay the phone. If MTN can't, gives them back.
 * Answers "unpaid", "expired", "pending", "delivered" or "refunded".
 */
export async function POST(req: Request) {
  const sponsor = await getSponsor();
  if (!sponsor || !DISBURSEMENTS_ON) return problem({ message: "Sending is switched off right now." }, 503);
  const order = openOrder("send", (await readJson(req))?.order);
  if (!order) return problem({ message: "Bad request" });
  try {
    const shop = await loadShop(serverRpc);
    if (!shop || shop.usdcMint === MAINNET_USDC) return problem({ message: "Sending is switched off right now." }, 503);
    const found = await findPayment(sponsor.address, order);
    if ("expired" in found) return Response.json({ status: found.expired ? "expired" : "unpaid" });

    const amount = arrives(order.dollars, order.country);
    const status = await phonePayoutStatus(order.ref, amount);
    if (!status) await payPhone(order.ref, order.phone, amount);
    if (status === "paid") return Response.json({ status: "delivered", signature: found.paid });
    if (status !== "failed") return Response.json({ status: "pending" });
    const back = (await findRefund(sponsor.address, order.ref)) ?? (await refund(sponsor, shop, order, sendUnits(order.dollars, shop)));
    return Response.json({ status: "refunded", signature: back });
  } catch (e) {
    return failed(e);
  }
}
