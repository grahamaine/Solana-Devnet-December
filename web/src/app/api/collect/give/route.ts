import { randomUUID } from "node:crypto";
import { isAddress } from "@solana/kit";
import { loadBalances } from "@/lib/chain";
import { MAX_GIFT_UGX, MIN_GIFT_UGX, collectionLabel, validGift } from "@/lib/collections";
import { ugx, ugxToUsdc } from "@/lib/mobile-money";
import { badLink, collecting, giverLabel, isStopped, openCollection, stoppedAnswer } from "@/lib/server/collections";
import { serverRpc } from "@/lib/server/env";
import { withLimits } from "@/lib/server/limits";
import { sealOrder } from "@/lib/server/orders";
import { failed, problem, readJson } from "@/lib/server/respond";
import { buildUserPayment } from "@/lib/server/user-payment";

export const dynamic = "force-dynamic";
export const maxDuration = 30;

/** Giving from a balance: returns the payment, straight to the organiser, for the contributor to sign. */
export async function POST(req: Request) {
  try {
    const ready = await collecting();
    if (ready instanceof Response) return ready;
    const { sponsor, shop } = ready;
    const body = await readJson(req);
    const c = openCollection(body?.code);
    if (!c) return badLink();
    const user = body.address;
    if (typeof user !== "string" || !isAddress(user) || user === sponsor.address) return problem({ message: "Bad request" });
    if (user === c.to) return problem({ message: "This is your own collection. Share the link so others can give." });
    if (!validGift(body.ugx)) return problem({ message: `Choose an amount from ${ugx(MIN_GIFT_UGX)} to ${ugx(MAX_GIFT_UGX)}.` });
    const giver = await giverLabel(sponsor.address, user);
    return await withLimits(sponsor.address, user, giver, async () => {
      const [stopped, mine, theirs] = await Promise.all([
        isStopped(sponsor.address, c.ref), loadBalances(serverRpc, shop, user), loadBalances(serverRpc, shop, c.to),
      ]);
      if (stopped) return stoppedAnswer();
      if (!theirs.hasUsdcAccount) return problem({ message: "The organiser's account can't receive money right now. Nothing was charged." });
      const amount = ugxToUsdc(body.ugx, shop.usdcDecimals);
      if (mine.usdc < amount) return problem({ message: "You don't have enough for this.", action: "top-up" });
      const { transaction, payment } = await buildUserPayment(sponsor.address, shop, {
        user, to: c.to, amount, ref: randomUUID(), label: [await collectionLabel(sponsor.address, c.ref), giver],
      });
      return Response.json({ transaction, order: sealOrder("collection-action", { user, payment }) });
    });
  } catch (e) {
    return failed(e);
  }
}
