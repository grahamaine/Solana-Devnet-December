import { creditsAccount, loadShop } from "@/lib/chain";
import { MAINNET_USDC } from "@/lib/config";
import { getSponsor, serverRpc } from "@/lib/server/env";
import { withLimits } from "@/lib/server/limits";
import { COLLECTIONS_ON, paymentStatus } from "@/lib/server/mtn";
import { openOrder } from "@/lib/server/orders";
import { findPayout, payOut, reachedDailyLimit } from "@/lib/server/payout";
import { failed, problem, readJson } from "@/lib/server/respond";

export const dynamic = "force-dynamic";
export const maxDuration = 30;

/** Asks MTN whether an order was paid and, the first time it was, sends the dollars. Safe to call again and again. */
export async function POST(req: Request) {
  const sponsor = await getSponsor();
  if (!sponsor || !COLLECTIONS_ON) return problem({ message: "Mobile money is switched off right now." }, 503);
  const order = openOrder("top-up", (await readJson(req))?.order);
  if (!order) return problem({ message: "Bad request" });
  try {
    const shop = await loadShop(serverRpc);
    if (!shop || shop.usdcMint === MAINNET_USDC) return problem({ message: "Mobile money is switched off right now." }, 503);
    const earlier = await findPayout(sponsor.address, order.ref);
    if (earlier) return Response.json({ status: "paid", signature: earlier });
    const status = await paymentStatus(order.ref, order.ugx);
    if (status !== "paid") return Response.json({ status });
    return await withLimits(sponsor.address, order.user, await creditsAccount(order.user, shop.creditMint), async () => {
      // Someone can open many orders before paying any, so the limit counts here too.
      if (await reachedDailyLimit(sponsor.address, order.user))
        return problem({ message: "Your payment arrived, but you've reached today's limit. Come back tomorrow and it will be added." }, 429);
      return Response.json({ status, signature: await payOut(sponsor, shop, order) });
    });
  } catch (e) {
    return failed(e);
  }
}
