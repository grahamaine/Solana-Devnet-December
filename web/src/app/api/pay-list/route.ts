import { isAddress } from "@solana/kit";
import { creditsAccount, loadBalances, loadShop } from "@/lib/chain";
import { MAINNET_USDC } from "@/lib/config";
import { checkList, totalCost } from "@/lib/pay-list";
import { getSponsor, serverRpc } from "@/lib/server/env";
import { withLimits } from "@/lib/server/limits";
import { DISBURSEMENTS_ON } from "@/lib/server/mtn";
import { sealOrder } from "@/lib/server/orders";
import { buildListPayment, listRef, paidTooOften, unknownAccounts } from "@/lib/server/pay-list";
import { findPayout } from "@/lib/server/payout";
import { failed, problem, readJson } from "@/lib/server/respond";

export const dynamic = "force-dynamic";
export const maxDuration = 30;

/** Step 1 of paying a list: checks it and returns one payment for everyone, for the user to sign. */
export async function POST(req: Request) {
  const sponsor = await getSponsor();
  if (!sponsor || !DISBURSEMENTS_ON) return problem({ message: "Paying a list is switched off right now." }, 503);
  const body = await readJson(req);
  const user = body?.address;
  if (typeof user !== "string" || !isAddress(user) || user === sponsor.address) return problem({ message: "Bad request" });
  const list = checkList(body.list, user);
  if ("problem" in list) return problem({ message: `${list.problem}.` });
  if (list.people.some((p) => p.to === sponsor.address)) return problem({ message: "Bad request" });
  try {
    const shop = await loadShop(serverRpc);
    if (!shop || shop.usdcMint === MAINNET_USDC) return problem({ message: "Paying a list is switched off right now." }, 503);
    return await withLimits(sponsor.address, user, await creditsAccount(user, shop.creditMint), async () => {
      const order = { ...list, ref: listRef(user, list), user };
      // Already paid: hand back the order so the page can show how it went, and finish it if it was cut short.
      if (await findPayout(sponsor.address, order.ref))
        return Response.json({ already: true, ref: order.ref, order: sealOrder("pay-list", { ...order, payment: "", expires: "0" }) });
      const [mine, limited, unknown] = await Promise.all([
        loadBalances(serverRpc, shop, user), paidTooOften(sponsor.address, user), unknownAccounts(shop, list.people),
      ]);
      if (unknown.length)
        return Response.json({ unknown, problem: { message: "One or more account numbers haven't been opened here. Check them, or pay a phone instead. Nobody was paid." } }, { status: 400 });
      if (mine.usdc < totalCost(list.people, shop.usdcDecimals)) return problem({ message: "You don't have enough to pay everyone, so nobody was paid.", action: "top-up" });
      if (limited) return problem({ message: "That's all the lists for today. Please come back tomorrow." }, 429);
      const { transaction, payment, expires } = await buildListPayment(sponsor.address, shop, order);
      return Response.json({ transaction, ref: order.ref, order: sealOrder("pay-list", { ...order, payment, expires }) });
    });
  } catch (e) {
    return failed(e);
  }
}
