// One link to gather money for a shared cost. Used by the pages and the server.
import { type Address, type Signature, createAddressWithSeed, isAddress } from "@solana/kit";
import { SYSTEM_PROGRAM_ADDRESS } from "@solana-program/system";
import type { Rpc } from "./chain";
import { UGX_PER_USDC } from "./mobile-money";

export const KINDS = {
  fees: { name: "School fees", example: "Term 1 fees for Amina" },
  wedding: { name: "Wedding", example: "Sarah and David's wedding" },
  funeral: { name: "Funeral", example: "Burial costs for Mzee Okello" },
  medical: { name: "Hospital bill", example: "Hospital bill for Grace" },
  other: { name: "Something else", example: "New roof for the church" },
} as const;
export type Kind = keyof typeof KINDS;

/** Everything the link holds. Anyone with the link can read it. */
export type Collection = {
  ref: string; to: Address; kind: Kind; title: string; by: string; note: string;
  /** In shillings. 0 means no target. */
  target: number;
};

export const MIN_GIFT_UGX = 1_000;
export const MAX_GIFT_UGX = 1_000_000;
export const GIFT_PACKS = [2_000, 5_000, 10_000];
const MAX_TARGET_UGX = 1_000_000_000;

/** "50,000" or "50 000" is 50000. Anything else is NaN. */
export const readShillings = (s: string) => (/^[\d,\s]*\d[\d,\s]*$/.test(s) ? Number(s.replace(/[,\s]/g, "")) : NaN);

const clean = (v: unknown) => (typeof v === "string" ? v.replace(/[\p{Cc}\p{Cf}\s]+/gu, " ").trim() : "");

/** Cleans and checks what the organiser typed. Runs in the browser and again on the server. */
export function readCollection(input: unknown): Omit<Collection, "ref"> | { problem: string } {
  const r = (input ?? {}) as Record<string, unknown>;
  const [title, by, note] = [clean(r.title), clean(r.by), clean(r.note)];
  if (typeof r.kind !== "string" || !Object.hasOwn(KINDS, r.kind)) return { problem: "Choose what it's for." };
  if (!title) return { problem: "Say what you're collecting for." };
  if (title.length > 60) return { problem: "Keep the title under 60 letters." };
  if (!by) return { problem: "Add your name, so people know who is asking." };
  if (by.length > 40) return { problem: "Keep your name under 40 letters." };
  if (note.length > 200) return { problem: "Keep the message under 200 letters." };
  if (!Number.isInteger(r.target) || (r.target as number) < 0 || (r.target as number) > MAX_TARGET_UGX) return { problem: "Enter the target in shillings, like 500,000." };
  if (typeof r.to !== "string" || !isAddress(r.to)) return { problem: "Sign in again, then retry." };
  return { to: r.to, kind: r.kind as Kind, title, by, note, target: r.target as number };
}

export const collectionLink = (origin: string, code: string) => `${origin}/c/${code}`;

export const validGift = (n: unknown): n is number => Number.isInteger(n) && (n as number) >= MIN_GIFT_UGX && (n as number) <= MAX_GIFT_UGX;

/** Back to whole shillings. Dollars were rounded down by less than a hundredth of a shilling, so this gives the original amount. */
const toUgx = (units: bigint, decimals: number) => {
  const one = 10n ** BigInt(decimals);
  return Number((units * UGX_PER_USDC + one / 2n) / one);
};

/** Every contribution names this address, so they can be found again. It never holds anything. */
export const collectionLabel = (sponsor: Address, ref: string) =>
  createAddressWithSeed({ baseAddress: sponsor, programAddress: SYSTEM_PROGRAM_ADDRESS, seed: `co-${ref}` });

export type Gift = { signature: Signature; time: number | null; ugx: number };
/** How a contribution is matched to the person who made it: they send the organiser this code. */
export const giftCode = (signature: string) => signature.slice(0, 6);

/** The most we add up. Past this the page says "at least". */
export const MAX_GIFTS = 100;

/**
 * What one transaction gave the organiser, in shillings, or 0. Anyone can mention the label in a transaction of their own,
 * so only the ones our sponsor paid for count, and only for dollars that really arrived.
 */
export async function readGift(rpc: Rpc, signature: Signature, sponsor: Address, to: Address, mint: Address, decimals: number): Promise<number> {
  const tx = await rpc.getTransaction(signature, { encoding: "json", commitment: "confirmed", maxSupportedTransactionVersion: 0 }).send();
  if (!tx?.meta) throw new Error("transaction not found yet");
  if (tx.meta.err || tx.transaction.message.accountKeys[0] !== sponsor) return 0;
  const held = (l: typeof tx.meta.preTokenBalances) =>
    (l ?? []).filter((b) => b.mint === mint && b.owner === to).reduce((a, b) => a + BigInt(b.uiTokenAmount.amount), 0n);
  const units = held(tx.meta.postTokenBalances) - held(tx.meta.preTokenBalances);
  return units > 0n ? toUgx(units, decimals) : 0;
}

/** Contributions, newest first. `read` turns a signature into shillings. */
export async function loadGifts(rpc: Rpc, label: Address, read: (signature: Signature) => Promise<number>): Promise<{ gifts: Gift[]; more: boolean }> {
  const list = await rpc.getSignaturesForAddress(label, { limit: MAX_GIFTS, commitment: "confirmed" }).send();
  const landed = list.filter((s) => !s.err);
  const gifts: Gift[] = [];
  // A few at a time: public servers refuse a burst.
  for (let i = 0; i < landed.length; i += 5)
    gifts.push(...await Promise.all(landed.slice(i, i + 5).map(async (s) => ({
      signature: s.signature, time: s.blockTime ? Number(s.blockTime) : null, ugx: await read(s.signature),
    }))));
  return { gifts: gifts.filter((g) => g.ugx > 0), more: list.length === MAX_GIFTS };
}
