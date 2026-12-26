import "server-only";
import type { Address } from "@solana/kit";
import { DAILY_LIMIT, serverRpc } from "./env";
import { FriendlyError } from "../errors";

// The chain is the record: every payment the sponsor makes is in its own history, so limits
// survive restarts and are shared by all server instances without a database.
const PER_USER_PER_HOUR = 20;

export async function countSince(account: Address, seconds: number, limit: number) {
  const list = await serverRpc.getSignaturesForAddress(account, { limit, commitment: "confirmed" }).send();
  const since = Date.now() / 1000 - seconds;
  return list.filter((s) => !s.blockTime || Number(s.blockTime) > since).length;
}

const inFlight = new Set<string>();
/** Checks the daily and per-user caps, and allows one request per user at a time on this instance. */
export async function withLimits<T>(sponsor: Address, user: Address, userAccount: Address, fn: () => Promise<T>): Promise<T> {
  if (inFlight.has(user)) throw new FriendlyError({ message: "One moment, your last request is still going through." });
  inFlight.add(user);
  try {
    const cap = Math.min(DAILY_LIMIT, 1000); // one history request returns at most 1000
    const [today, mine] = await Promise.all([
      countSince(sponsor, 86_400, cap),
      countSince(userAccount, 3_600, PER_USER_PER_HOUR),
    ]);
    if (today >= cap) throw new FriendlyError({ message: "We've reached today's limit for free fees. Please come back tomorrow." });
    if (mine >= PER_USER_PER_HOUR) throw new FriendlyError({ message: "That's a lot in one hour. Please try again a bit later." });
    return await fn();
  } finally {
    inFlight.delete(user);
  }
}
