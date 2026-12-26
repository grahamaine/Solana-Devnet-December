import { isAddress } from "@solana/kit";
import { billUsdc, readBill } from "@/lib/bills";
import { creditsAccount, loadBalances, loadShop } from "@/lib/chain";
import { MAINNET_USDC } from "@/lib/config";
import { billLabel, billRef, findBillPayment, paidTooMany } from "@/lib/server/bill-payment";
import { getSponsor, serverRpc } from "@/lib/server/env";
import { withLimits } from "@/lib/server/limits";
import { sealOrder } from "@/lib/server/orders";
import { failed, problem, readJson } from "@/lib/server/respond";
import { buildUserPayment } from "@/lib/server/user-payment";

export const dynamic = "force-dynamic";
export const maxDuration = 30;

/** The owner approved a bill: returns the payment for them to sign. Nothing moves until they do. */
export async function POST(req: Request) {
  const sponsor = await getSponsor();
  if (!sponsor) return problem({ message: "Bills are switched off right now." }, 503);
  const body = await readJson(req);
  const owner = body?.owner;
  const bill = readBill(body?.bill);
  if (typeof owner !== "string" || !isAddress(owner) || owner === sponsor.address) return problem({ message: "Bad request" });
  if ("problem" in bill) return problem({ message: bill.problem });
  if (bill.to === owner) return problem({ message: "This bill pays your own account." });
  try {
    const shop = await loadShop(serverRpc);
    if (!shop || shop.usdcMint === MAINNET_USDC) return problem({ message: "Bills are switched off right now." }, 503);
    return await withLimits(sponsor.address, owner, await creditsAccount(owner, shop.creditMint), async () => {
      const [paid, limited, mine, theirs] = await Promise.all([
        findBillPayment(sponsor.address, owner, bill), paidTooMany(sponsor.address, owner),
        loadBalances(serverRpc, shop, owner), loadBalances(serverRpc, shop, bill.to),
      ]);
      if (paid) return problem({ message: "You've already paid this bill. Nothing was charged." }, 409);
      if (limited) return problem({ message: "That's all the bills for today. Please come back tomorrow." }, 429);
      // We don't open accounts for strangers: the deposit would be ours and they could take it.
      if (!theirs.hasUsdcAccount) return problem({ message: "This supplier can't receive dollars yet. Ask them to add test money to their account once." });
      const amount = billUsdc(bill.ugx, shop.usdcDecimals);
      if (mine.usdc < amount) return problem({ message: "You don't have enough for this.", action: "top-up" });
      const { transaction, payment } = await buildUserPayment(sponsor.address, shop, {
        user: owner, to: bill.to, amount, ref: billRef(owner, bill), label: await billLabel(sponsor.address, owner),
      });
      return Response.json({ transaction, order: sealOrder("bill", { user: owner, payment }) });
    });
  } catch (e) {
    return failed(e);
  }
}
