import { randomUUID } from "node:crypto";
import { isAddress } from "@solana/kit";
import { creditsAccount, loadBalances, loadShop } from "@/lib/chain";
import { MAINNET_USDC } from "@/lib/config";
import { MAX_UGX, MIN_UGX, normalizePhone, ugx, ugxToUsdc, validUgx } from "@/lib/mobile-money";
import { getSponsor, serverRpc } from "@/lib/server/env";
import { withLimits } from "@/lib/server/limits";
import { COLLECTIONS_ON, requestPayment } from "@/lib/server/mtn";
import { type TopUpOrder, sealOrder } from "@/lib/server/orders";
import { reachedDailyLimit } from "@/lib/server/payout";
import { failed, problem, readJson } from "@/lib/server/respond";

export const dynamic = "force-dynamic";
export const maxDuration = 30;

/** Asks a phone to pay in shillings. The answer is a sealed order to check with /api/mobile-money/status. */
export async function POST(req: Request) {
  const sponsor = await getSponsor();
  if (!sponsor || !COLLECTIONS_ON) return problem({ message: "Mobile money is switched off right now." }, 503);
  const body = await readJson(req);
  const user = body?.address;
  if (typeof user !== "string" || !isAddress(user) || user === sponsor.address) return problem({ message: "Bad request" });
  const phone = normalizePhone(body.phone);
  if (!phone) return problem({ message: "Enter a Ugandan mobile number, like 0772 123 456." });
  const amount = body.ugx;
  if (!validUgx(amount)) return problem({ message: `Choose an amount from ${ugx(MIN_UGX)} to ${ugx(MAX_UGX)}.` });
  try {
    const shop = await loadShop(serverRpc);
    if (!shop || shop.usdcMint === MAINNET_USDC) return problem({ message: "Mobile money is switched off right now." }, 503);
    return await withLimits(sponsor.address, user, await creditsAccount(user, shop.creditMint), async () => {
      // Check first, so nobody pays for something we can't deliver.
      const [pot, limited] = await Promise.all([loadBalances(serverRpc, shop, sponsor.address), reachedDailyLimit(sponsor.address, user)]);
      if (limited) return problem({ message: "That's all the mobile money top-ups for today. Please come back tomorrow." }, 429);
      if (pot.usdc < ugxToUsdc(amount, shop.usdcDecimals))
        return problem({ message: "The test money pot is empty, so nothing was charged. Please tell the app's owner." }, 503);
      const order: TopUpOrder = { ref: randomUUID(), user, ugx: amount };
      await requestPayment(order.ref, phone, amount);
      return Response.json({ order: sealOrder("top-up", order) });
    });
  } catch (e) {
    return failed(e);
  }
}
