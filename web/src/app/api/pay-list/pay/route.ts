import { creditsAccount, loadShop } from "@/lib/chain";
import { getSponsor, serverRpc } from "@/lib/server/env";
import { withLimits } from "@/lib/server/limits";
import { DISBURSEMENTS_ON } from "@/lib/server/mtn";
import { openOrder } from "@/lib/server/orders";
import { PolicyError } from "@/lib/server/policy";
import { failed, fromBase64, problem, readJson } from "@/lib/server/respond";
import { submitUserPayment } from "@/lib/server/user-payment";

export const dynamic = "force-dynamic";
export const maxDuration = 30;

/** Step 2: the user has signed the payment from step 1; we cover the fee and send it. */
export async function POST(req: Request) {
  const sponsor = await getSponsor();
  if (!sponsor || !DISBURSEMENTS_ON) return problem({ message: "Paying a list is switched off right now." }, 503);
  const body = await readJson(req);
  const order = openOrder("pay-list", body?.order);
  if (!order || typeof body.transaction !== "string") return problem({ message: "Bad request" });
  try {
    const shop = await loadShop(serverRpc);
    if (!shop) return problem({ message: "The shop isn't open yet." }, 503);
    const signature = await withLimits(sponsor.address, order.user, await creditsAccount(order.user, shop.creditMint), () =>
      submitUserPayment(sponsor, order, fromBase64(body.transaction)));
    return Response.json({ signature });
  } catch (e) {
    if (e instanceof PolicyError) {
      console.warn("pay list refused:", e.message);
      return problem({ message: "That payment was changed on the way, so nothing was charged. Please try again." }, 403);
    }
    return failed(e);
  }
}
