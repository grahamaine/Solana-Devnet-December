import { type NextRequest, NextResponse } from "next/server";
import { withX402 } from "@x402/next";
import { parseUnits } from "@/lib/format";
import { problem } from "@/lib/server/respond";
import { splitPrice, x402Server } from "@/lib/server/x402";
import { namesFrom, normalizeSplit, splitBill } from "@/lib/split";

export const dynamic = "force-dynamic";
export const maxDuration = 30;

/** Runs only once a payment has been checked. An answer of 400 or above means the buyer is not charged. */
async function split(req: NextRequest): Promise<NextResponse> {
  const q = req.nextUrl.searchParams;
  const request = normalizeSplit({
    totalCents: Number(parseUnits(q.get("total") ?? "", 2) ?? 0n),
    tipPercent: Number(q.get("tip") ?? 0),
    people: namesFrom(q.getAll("people")),
  });
  if ("problem" in request) return NextResponse.json({ problem: { message: request.problem } }, { status: 400 });
  return NextResponse.json({ result: splitBill(request) });
}

type Paywall = (req: NextRequest) => Promise<NextResponse>;
const REFRESH_MS = 5 * 60_000; // pick up a price change by the admin
let cached: { paywall: Promise<Paywall | null>; until: number } | undefined;
function getPaywall() {
  if (!cached || Date.now() > cached.until)
    cached = { paywall: splitPrice().then((price) => price && withX402(split, price, x402Server)), until: Date.now() + REFRESH_MS };
  return cached.paywall;
}

/** Pay per request with x402: no account and no credits. Without a payment it answers 402 and the price. */
export async function GET(req: NextRequest) {
  try {
    const paywall = await getPaywall();
    if (paywall) return await paywall(req);
  } catch (e) {
    console.warn("x402 paywall unavailable:", (e as Error)?.message?.slice(0, 120));
  }
  cached = undefined; // try again on the next request
  return problem({ message: "This isn't available right now. Please try again soon." }, 503);
}
