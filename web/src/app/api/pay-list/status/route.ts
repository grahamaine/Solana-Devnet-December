import { loadShop } from "@/lib/chain";
import { MAINNET_USDC } from "@/lib/config";
import type { PersonStatus } from "@/lib/pay-list";
import { getSponsor, serverRpc } from "@/lib/server/env";
import { DISBURSEMENTS_ON } from "@/lib/server/mtn";
import { openOrder } from "@/lib/server/orders";
import { settlePerson } from "@/lib/server/pay-list";
import { failed, problem, readJson } from "@/lib/server/respond";
import { findPayment } from "@/lib/server/send-to-phone";

export const dynamic = "force-dynamic";
export const maxDuration = 30;

/**
 * Step 3, safe to call again and again: once the dollars have moved, pays each phone, and gives back the share of any that fails.
 * Answers "unpaid", "expired", or "paid" with where each person has got to.
 */
export async function POST(req: Request) {
  const sponsor = await getSponsor();
  if (!sponsor || !DISBURSEMENTS_ON) return problem({ message: "Paying a list is switched off right now." }, 503);
  const order = openOrder("pay-list", (await readJson(req))?.order);
  if (!order) return problem({ message: "Bad request" });
  try {
    const shop = await loadShop(serverRpc);
    if (!shop || shop.usdcMint === MAINNET_USDC) return problem({ message: "Paying a list is switched off right now." }, 503);
    const found = await findPayment(sponsor.address, order);
    if ("expired" in found) return Response.json({ status: found.expired ? "expired" : "unpaid" });
    // One person's trouble must not hold up the others. They stay "waiting" and the next call tries again.
    const people = await Promise.all(order.people.map(async (p): Promise<{ to: string; status: PersonStatus }> => {
      try {
        return { to: p.to, status: await settlePerson(sponsor, shop, order, p) };
      } catch (e) {
        console.warn("pay list, one person:", (e as Error)?.message?.slice(0, 120));
        return { to: p.to, status: "waiting" };
      }
    }));
    return Response.json({ status: "paid", signature: found.paid, people });
  } catch (e) {
    return failed(e);
  }
}
