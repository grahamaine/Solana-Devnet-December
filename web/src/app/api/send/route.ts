import { randomUUID } from "node:crypto";
import { isAddress } from "@solana/kit";
import { creditsAccount, loadBalances, loadShop } from "@/lib/chain";
import { MAINNET_USDC } from "@/lib/config";
import { COUNTRIES, SEND_PACKS, isCountry, normalizePhone } from "@/lib/mobile-money";
import { getSponsor, serverRpc } from "@/lib/server/env";
import { withLimits } from "@/lib/server/limits";
import { DISBURSEMENTS_ON } from "@/lib/server/mtn";
import { sealOrder } from "@/lib/server/orders";
import { failed, problem, readJson } from "@/lib/server/respond";
import { buildPayment, sendUnits, sentTooOften } from "@/lib/server/send-to-phone";

export const dynamic = "force-dynamic";
export const maxDuration = 30;

/** Step 1 of sending to a phone: checks the request and returns the payment for the user to sign. */
export async function POST(req: Request) {
  const sponsor = await getSponsor();
  if (!sponsor || !DISBURSEMENTS_ON) return problem({ message: "Sending is switched off right now." }, 503);
  const body = await readJson(req);
  const { address: user, country, dollars } = body ?? {};
  if (typeof user !== "string" || !isAddress(user) || user === sponsor.address || !isCountry(country)) return problem({ message: "Bad request" });
  const phone = normalizePhone(body.phone, country);
  if (!phone) return problem({ message: `Enter a mobile number in ${COUNTRIES[country].name}, like ${COUNTRIES[country].example}.` });
  if (!SEND_PACKS.includes(dollars)) return problem({ message: "Choose one of the amounts." });
  try {
    const shop = await loadShop(serverRpc);
    if (!shop || shop.usdcMint === MAINNET_USDC) return problem({ message: "Sending is switched off right now." }, 503);
    return await withLimits(sponsor.address, user, await creditsAccount(user, shop.creditMint), async () => {
      const [mine, limited] = await Promise.all([loadBalances(serverRpc, shop, user), sentTooOften(sponsor.address, user)]);
      if (limited) return problem({ message: "That's all the sending for today. Please come back tomorrow." }, 429);
      if (mine.usdc < sendUnits(dollars, shop)) return problem({ message: "You don't have enough for this.", action: "top-up" });
      const order = { ref: randomUUID(), user, phone, country, dollars };
      const { transaction, payment, expires } = await buildPayment(sponsor.address, shop, order);
      return Response.json({ transaction, order: sealOrder("send", { ...order, payment, expires }) });
    });
  } catch (e) {
    return failed(e);
  }
}
