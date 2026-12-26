import { collectionLabel } from "@/lib/collections";
import { collecting, phoneLabel, phoneLimitReached } from "@/lib/server/collections";
import { withLimits } from "@/lib/server/limits";
import { COLLECTIONS_ON, paymentStatus } from "@/lib/server/mtn";
import { openOrder } from "@/lib/server/orders";
import { findPayout, payOut } from "@/lib/server/payout";
import { failed, problem, readJson } from "@/lib/server/respond";

export const dynamic = "force-dynamic";
export const maxDuration = 30;

/** Asks MTN whether the phone paid and, the first time it has, sends the dollars to the organiser. Safe to call again and again. */
export async function POST(req: Request) {
  if (!COLLECTIONS_ON) return problem({ message: "Mobile money is switched off right now." }, 503);
  try {
    const ready = await collecting();
    if (ready instanceof Response) return ready;
    const { sponsor, shop } = ready;
    const order = openOrder("phone-gift", (await readJson(req))?.order);
    if (!order) return problem({ message: "Bad request" });
    const earlier = await findPayout(sponsor.address, order.ref);
    if (earlier) return Response.json({ status: "paid", signature: earlier });
    const status = await paymentStatus(order.ref, order.ugx);
    if (status !== "paid") return Response.json({ status });
    // Paid is paid: this goes through even if the collection stopped in between.
    const counted = await phoneLabel(sponsor.address, order.user);
    return await withLimits(sponsor.address, `phone-gifts:${order.user}`, counted, async () => {
      // Many can ask before any is paid, so the limit counts here too.
      if (await phoneLimitReached(sponsor.address, order.user))
        return problem({ message: "Your payment arrived, but today's test limit is reached. Open this page tomorrow and it will be added." }, 429);
      const labels = [await collectionLabel(sponsor.address, order.collection), counted];
      return Response.json({ status, signature: await payOut(sponsor, shop, order, labels) });
    });
  } catch (e) {
    return failed(e);
  }
}
