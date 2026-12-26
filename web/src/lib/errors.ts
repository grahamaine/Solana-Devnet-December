// Turns program, network and wallet errors into plain words plus a next step.
import {
  SOLANA_ERROR__INSTRUCTION_ERROR__CUSTOM, SOLANA_ERROR__RPC__TRANSPORT_HTTP_ERROR, SOLANA_ERROR__TRANSACTION_ERROR__ACCOUNT_NOT_FOUND,
  SOLANA_ERROR__TRANSACTION_ERROR__BLOCKHASH_NOT_FOUND, SOLANA_ERROR__TRANSACTION_ERROR__INSUFFICIENT_FUNDS_FOR_FEE,
  SOLANA_ERROR__TRANSACTION_ERROR__INSUFFICIENT_FUNDS_FOR_RENT, isSolanaError,
} from "@solana/kit";

export type Problem = { message: string; action?: "top-up" | "test-money" | "retry"; cancelled?: boolean };

/** Error codes from programs/credits/src/errors.rs (6000s) and programs/savings_group/src/errors.rs (6100s), plus the few that Anchor and the Token Program can raise. */
const BY_CODE: Record<number, Problem> = {
  1: { message: "You don't have enough for this.", action: "top-up" },
  3012: { message: "You don't have enough for this.", action: "top-up" },
  6000: { message: "Top-ups are paused for a moment. Nothing was charged.", action: "retry" },
  6001: { message: "Enter an amount above zero." },
  6002: { message: "That amount is too small to buy a credit." },
  6003: { message: "The price just changed. Nothing was charged, so please check the new price.", action: "retry" },
  6101: { message: "This group is full." },
  6102: { message: "You're already in this group." },
  6103: { message: "You're not a member of this group." },
  6104: { message: "The group has moved on since you opened this page. Nothing was charged." },
  6107: { message: "The members or the order just changed. Please read them again before you agree." },
  6108: { message: "You've already paid for this round." },
  6109: { message: "You've already paid for that round." },
  6110: { message: "The pot can't be sent yet. It waits for everyone to pay, or for the due date." },
  6111: { message: "Whose turn it is just changed. Please check and try again." },
  6112: { message: "That money can't be taken back right now." },
  6113: { message: "Someone still owes money, so the group stays open." },
};

/** An error and everything that caused it. */
const chain = (e: any): any[] => { const out = []; for (let x = e; x && out.length < 8; x = x.cause) out.push(x); return out; };

/** Program error code, if a program refused. Production builds of Kit strip error text, so use codes and logs only. */
function programCode(errors: any[]): number | null {
  for (const e of errors) {
    if (isSolanaError(e, SOLANA_ERROR__INSTRUCTION_ERROR__CUSTOM)) return e.context.code;
    for (const line of [...(e.context?.logs ?? [])].reverse()) {
      const m = /custom program error: 0x([0-9a-f]+)/i.exec(line);
      if (m) return parseInt(m[1], 16);
    }
  }
  return null;
}

/** An error whose message is already safe to show. */
export class FriendlyError extends Error {
  constructor(public problem: Problem) {
    super(problem.message);
  }
}

export function toProblem(e: unknown): Problem {
  if (e instanceof FriendlyError) return e.problem;
  const errors = chain(e);
  const code = programCode(errors);
  if (code !== null) return BY_CODE[code] ?? { message: "That didn't work. Nothing was charged.", action: "retry" };
  const is = (...codes: number[]) => errors.some((x) => isSolanaError(x) && codes.includes((x.context as any).__code));
  if (is(SOLANA_ERROR__TRANSACTION_ERROR__ACCOUNT_NOT_FOUND, SOLANA_ERROR__TRANSACTION_ERROR__INSUFFICIENT_FUNDS_FOR_FEE, SOLANA_ERROR__TRANSACTION_ERROR__INSUFFICIENT_FUNDS_FOR_RENT))
    return { message: "This account has nothing to pay the small network fee with, and free fees are off right now." };
  if (is(SOLANA_ERROR__TRANSACTION_ERROR__BLOCKHASH_NOT_FOUND))
    return { message: "That took too long to confirm, so nothing was charged. Please try again.", action: "retry" };
  if (errors.some((x) => isSolanaError(x, SOLANA_ERROR__RPC__TRANSPORT_HTTP_ERROR) && x.context.statusCode === 429))
    return { message: "The network is busy. Wait a few seconds and try again.", action: "retry" };
  const text = errors.filter((x) => !isSolanaError(x)).map((x) => `${x.name} ${x.message}`).join(" ");
  if (/STILL_PROCESSING/.test(text))
    return { message: "This is taking longer than usual. Check History in a minute before trying again." };
  if (/PAYMENT_FAILED/.test(text)) return { message: "That didn't go through. Nothing was charged.", action: "retry" };
  // Wallets each word this differently when the user says no.
  if (/reject|denied|declin|cancel|closed|exited/i.test(text)) return { message: "No problem, nothing was charged.", cancelled: true };
  return { message: "Something went wrong on our side. Please try again.", action: "retry" };
}
