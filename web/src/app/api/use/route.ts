import { type Signature, isSignature } from "@solana/kit";
import { CREDITS_PROGRAM_ID, SPLIT_PRICE } from "@/lib/config";
import { normalizeSplit, splitBill, splitFingerprint } from "@/lib/split";
import { serverRpc } from "@/lib/server/env";
import { PolicyError, readCreditsCall } from "@/lib/server/policy";
import { failed, fromBase64, problem, readJson } from "@/lib/server/respond";

export const dynamic = "force-dynamic";

/**
 * The paid feature. The browser says "I paid, here is the payment"; we read the payment back
 * from the chain and check it succeeded, used our program, was enough, and was for THIS request.
 */
export async function POST(req: Request) {
  const body = await readJson(req);
  const request = normalizeSplit(body?.request);
  if ("problem" in request) return problem({ message: request.problem });
  if (typeof body?.signature !== "string" || !isSignature(body.signature)) return problem({ message: "Bad request" });
  try {
    const paid = await serverRpc
      .getTransaction(body.signature as Signature, { encoding: "base64", commitment: "confirmed", maxSupportedTransactionVersion: 0 })
      .send();
    if (!paid) return problem({ message: "We can't see your payment yet. Try again in a moment.", action: "retry" }, 404);
    if (!paid.meta || paid.meta.err) return problem({ message: "That payment didn't go through.", action: "retry" }, 402);
    const { call } = readCreditsCall(fromBase64(paid.transaction[0]), CREDITS_PROGRAM_ID);
    const expected = await splitFingerprint(request);
    if (call.kind !== "use" || call.amount < SPLIT_PRICE || !expected.every((b, i) => call.memo[i] === b))
      return problem({ message: "That payment was for something else." }, 402);
    return Response.json({ result: splitBill(request) });
  } catch (e) {
    if (e instanceof PolicyError) return problem({ message: "That payment was for something else." }, 402);
    return failed(e);
  }
}
