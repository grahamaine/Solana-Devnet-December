import { getBase64EncodedWireTransaction, partiallySignTransaction } from "@solana/kit";
import { creditsAccount, loadShop } from "@/lib/chain";
import { CREDITS_PROGRAM_ID, SAVINGS_PROGRAM_ID } from "@/lib/config";
import { FriendlyError } from "@/lib/errors";
import { newGroupsAddress } from "@/lib/savings";
import { getSponsor, serverRpc } from "@/lib/server/env";
import { countSince, withLimits } from "@/lib/server/limits";
import { PolicyError, checkSponsorable } from "@/lib/server/policy";
import { failed, fromBase64, problem, readJson } from "@/lib/server/respond";

export const dynamic = "force-dynamic";
export const maxDuration = 30;

/** Each new group costs the sponsor a deposit of about 0.01 SOL, which it only gets back when the group is closed. */
const NEW_GROUPS_PER_DAY = 40;

/** The user has signed; we check it, add the fee payer's signature and send it. */
export async function POST(req: Request) {
  const sponsor = await getSponsor();
  if (!sponsor) return problem({ message: "Free fees are switched off right now." }, 503);
  const body = await readJson(req);
  if (typeof body?.transaction !== "string") return problem({ message: "Bad request" });
  try {
    const { tx, call } = await checkSponsorable(fromBase64(body.transaction), sponsor.address, CREDITS_PROGRAM_ID, SAVINGS_PROGRAM_ID);
    const shop = await loadShop(serverRpc);
    if (!shop) return problem({ message: "The shop isn't open yet." }, 503);
    if (call.kind === "group" && call.mint && call.mint !== shop.usdcMint) throw new PolicyError("not our USDC");
    // Group actions don't touch the credits account, so those are counted on the wallet itself.
    const counted = call.kind === "group" ? call.user : await creditsAccount(call.user, shop.creditMint);
    const signature = await withLimits(sponsor.address, call.user, counted, async () => {
      if (call.kind === "group" && call.creates && (await countSince(await newGroupsAddress(), 86_400, NEW_GROUPS_PER_DAY)) >= NEW_GROUPS_PER_DAY)
        throw new FriendlyError({ message: "We've reached today's limit for new groups. Please come back tomorrow." });
      const signed = await partiallySignTransaction([sponsor.keyPair], tx);
      // Preflight simulates first, so a payment that would fail costs us nothing.
      return serverRpc
        .sendTransaction(getBase64EncodedWireTransaction(signed), { encoding: "base64", preflightCommitment: "confirmed" })
        .send();
    });
    return Response.json({ signature });
  } catch (e) {
    if (e instanceof PolicyError) {
      console.warn("sponsor refused:", e.message);
      return problem({ message: "We can't cover the fee for that request." }, 403);
    }
    return failed(e);
  }
}
