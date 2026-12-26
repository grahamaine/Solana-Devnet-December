import { collecting, giverLabel } from "@/lib/server/collections";
import { withLimits } from "@/lib/server/limits";
import { openOrder } from "@/lib/server/orders";
import { PolicyError } from "@/lib/server/policy";
import { failed, fromBase64, problem, readJson } from "@/lib/server/respond";
import { submitUserPayment } from "@/lib/server/user-payment";

export const dynamic = "force-dynamic";
export const maxDuration = 30;

/** Someone signed what /give or /stop built; we cover the fee and send it, only if it is exactly that. */
export async function POST(req: Request) {
  try {
    const ready = await collecting();
    if (ready instanceof Response) return ready;
    const { sponsor } = ready;
    const body = await readJson(req);
    const order = openOrder("collection-action", body?.order);
    if (!order || typeof body.transaction !== "string") return problem({ message: "Bad request" });
    const signature = await withLimits(sponsor.address, order.user, await giverLabel(sponsor.address, order.user), () =>
      submitUserPayment(sponsor, order, fromBase64(body.transaction)));
    return Response.json({ signature });
  } catch (e) {
    if (e instanceof PolicyError) {
      console.warn("collection refused:", e.message);
      return problem({ message: "That was changed on the way, so nothing was charged. Please try again." }, 403);
    }
    return failed(e);
  }
}
