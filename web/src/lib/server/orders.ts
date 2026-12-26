import "server-only";
import { createHmac, timingSafeEqual } from "node:crypto";
import type { Address } from "@solana/kit";
import type { Collection } from "../collections";
import type { Country } from "../mobile-money";

export type TopUpOrder = { ref: string; user: Address; ugx: number };
export type SendOrder = {
  ref: string; user: Address; phone: string; country: Country; dollars: number;
  /** SHA-256 of the exact payment we built, and the block after which it can no longer go through. */
  payment: string; expires: string;
};
export type BillOrder = { user: Address; payment: string };
/** Shillings from a phone, for someone else's collection. `user` is the organiser, who gets the dollars. */
export type PhoneGiftOrder = TopUpOrder & { collection: string };
type Orders = {
  "top-up": TopUpOrder; send: SendOrder; bill: BillOrder;
  collection: Collection; "phone-gift": PhoneGiftOrder; "collection-action": BillOrder;
};

const sign = (kind: string, text: string) =>
  createHmac("sha256", process.env.SPONSOR_SECRET_KEY!).update(`mobile-money-v1:${kind}:${text}`).digest();

/** The browser carries the order, signed by us, so there is no database and it can't be edited. Not secret: it holds what the user typed. */
export function sealOrder<K extends keyof Orders>(kind: K, order: Orders[K]): string {
  const text = Buffer.from(JSON.stringify(order)).toString("base64url");
  return `${text}.${sign(kind, text).toString("base64url")}`;
}

/** The order, or null if we didn't sign exactly this, for this purpose. */
export function openOrder<K extends keyof Orders>(kind: K, sealed: unknown): Orders[K] | null {
  if (typeof sealed !== "string") return null;
  const [text, mac, extra] = sealed.split(".");
  if (!text || !mac || extra !== undefined) return null;
  const [given, expected] = [Buffer.from(mac, "base64url"), sign(kind, text)];
  if (given.length !== expected.length || !timingSafeEqual(given, expected)) return null;
  return JSON.parse(Buffer.from(text, "base64url").toString());
}
