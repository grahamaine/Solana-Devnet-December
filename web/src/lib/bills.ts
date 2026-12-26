// Supplier bills. A bill travels as a link, so it can come from anyone and claim any name: always check it against the
// owner's own list of suppliers before paying.
import { type Address, isAddress } from "@solana/kit";
import { UGX_PER_USDC, ugx } from "./mobile-money";

export type Bill = { from: string; to: Address; number: string; ugx: number; note: string };
export type Supplier = { name: string; account: Address };

/** Bills are in shillings, the money people here think in. The dollars are worked out when paying. */
export const MIN_BILL = 500;
export const MAX_BILL = 20_000_000;
/** What a bill costs in USDC, rounded up so the supplier is never short. */
export const billUsdc = (amount: number, usdcDecimals: number) =>
  (BigInt(amount) * 10n ** BigInt(usdcDecimals) + UGX_PER_USDC - 1n) / UGX_PER_USDC;
const clean = (v: unknown, max: number) => (typeof v === "string" ? v.replace(/\s+/g, " ").trim().slice(0, max) : "");

/** "inv 7", "INV-7" and "Inv7" are the same bill, so a small change can't get it paid twice. */
export const billKey = (number: string) => number.toUpperCase().replace(/[^\p{L}\p{N}]/gu, "");
export const sameBill = (a: Pick<Bill, "to" | "number">, b: Pick<Bill, "to" | "number">) => a.to === b.to && billKey(a.number) === billKey(b.number);

/** Checks a bill from anywhere. Returns a clean copy, or what's wrong with it in plain words. */
export function readBill(input: unknown): Bill | { problem: string } {
  const b = (input ?? {}) as Record<string, unknown>;
  const [from, number, note] = [clean(b.from, 60), clean(b.number, 30), clean(b.note, 120)];
  if (!from) return { problem: "Enter the business name." };
  if (!billKey(number)) return { problem: "Enter a bill number, like INV-001." };
  if (!Number.isInteger(b.ugx) || (b.ugx as number) < MIN_BILL || (b.ugx as number) > MAX_BILL) return { problem: `Enter an amount from ${ugx(MIN_BILL)} to ${ugx(MAX_BILL)}.` };
  if (typeof b.to !== "string" || !isAddress(b.to)) return { problem: "That account number isn't valid." };
  return { from, to: b.to, number, ugx: b.ugx as number, note };
}

/** The bill sits after the #, which browsers never send to a server. */
export function billLink(origin: string, bill: Bill): string {
  const bytes = new TextEncoder().encode(JSON.stringify(bill));
  return `${origin}/bills#bill=${btoa(String.fromCharCode(...bytes)).replaceAll("+", "-").replaceAll("/", "_").replace(/=+$/, "")}`;
}
export function billFromHash(hash: string): Bill | { problem: string } | null {
  if (!hash.startsWith("#bill=")) return null;
  try {
    const raw = atob(hash.slice(6).replaceAll("-", "+").replaceAll("_", "/"));
    return readBill(JSON.parse(new TextDecoder().decode(Uint8Array.from(raw, (c) => c.charCodeAt(0)))));
  } catch {
    return { problem: "This bill link is damaged. Ask the supplier to send it again." };
  }
}

const sameName = (a: string, b: string) => a.toLowerCase().replace(/[^\p{L}\p{N}]/gu, "") === b.toLowerCase().replace(/[^\p{L}\p{N}]/gu, "");
/**
 * "changed" is the one to fear: a supplier you know, asking for the money to go to an account you don't.
 * The account decides, never the name.
 */
export function checkSupplier(bill: Bill, suppliers: Supplier[]): { is: "approved"; supplier: Supplier } | { is: "changed"; supplier: Supplier } | { is: "new" } {
  const known = suppliers.find((s) => s.account === bill.to);
  if (known) return { is: "approved", supplier: known };
  const namesake = suppliers.find((s) => sameName(s.name, bill.from));
  return namesake ? { is: "changed", supplier: namesake } : { is: "new" };
}
