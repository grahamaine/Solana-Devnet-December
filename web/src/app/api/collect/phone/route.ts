import { randomUUID } from "node:crypto";
import { loadBalances } from "@/lib/chain";
import { MIN_GIFT_UGX } from "@/lib/collections";
import { MAX_UGX, normalizePhone, ugx, ugxToUsdc } from "@/lib/mobile-money";
import { badLink, collecting, isStopped, openCollection, phoneLabel, phoneLimitReached, stoppedAnswer } from "@/lib/server/collections";
import { serverRpc } from "@/lib/server/env";
import { withLimits } from "@/lib/server/limits";
import { COLLECTIONS_ON, requestPayment } from "@/lib/server/mtn";
import { sealOrder } from "@/lib/server/orders";
import { failed, problem, readJson } from "@/lib/server/respond";

export const dynamic = "force-dynamic";
export const maxDuration = 30;

/** Giving by mobile money, with no account: asks the phone to pay in shillings. Check the answer with ./status. */
export async function POST(req: Request) {
  if (!COLLECTIONS_ON) return problem({ message: "Mobile money is switched off right now." }, 503);
  try {
    const ready = await collecting();
    if (ready instanceof Response) return ready;
    const { sponsor, shop } = ready;
    const body = await readJson(req);
    const c = openCollection(body?.code);
    if (!c) return badLink();
    const phone = normalizePhone(body.phone);
    if (!phone) return problem({ message: "Enter a Ugandan mobile number, like 0772 123 456." });
    const amount = body.ugx;
    if (!Number.isInteger(amount) || amount < MIN_GIFT_UGX || amount > MAX_UGX)
      return problem({ message: `By mobile money, choose from ${ugx(MIN_GIFT_UGX)} to ${ugx(MAX_UGX)}.` });
    return await withLimits(sponsor.address, `${c.ref}:${phone}`, await phoneLabel(sponsor.address, c.to), async () => {
      // Check first, so nobody pays for something we can't deliver.
      const [stopped, limited, pot, theirs] = await Promise.all([
        isStopped(sponsor.address, c.ref), phoneLimitReached(sponsor.address, c.to),
        loadBalances(serverRpc, shop, sponsor.address), loadBalances(serverRpc, shop, c.to),
      ]);
      if (stopped) return stoppedAnswer();
      if (limited) return problem({ message: "That's all the test mobile money for this organiser today. Give from a balance, or come back tomorrow." }, 429);
      if (!theirs.hasUsdcAccount) return problem({ message: "The organiser's account can't receive money right now. Nothing was charged." });
      if (pot.usdc < ugxToUsdc(amount, shop.usdcDecimals))
        return problem({ message: "The test money pot is empty, so nothing was charged. Please tell the app's owner." }, 503);
      const ref = randomUUID();
      await requestPayment(ref, phone, amount, "SolanaSpender collection"); // the cause stays with us, not MTN
      return Response.json({ order: sealOrder("phone-gift", { ref, user: c.to, ugx: amount, collection: c.ref }) });
    });
  } catch (e) {
    return failed(e);
  }
}
