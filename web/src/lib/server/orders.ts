import "server-only";
import { createHmac, timingSafeEqual } from "node:crypto";
import { type Address, isAddress } from "@solana/kit";
import { validUgx } from "../mobile-money";

/** What the user is paying for. The browser carries it, signed by us, so there is no database and it can't be edited. */
export type Order = { ref: string; user: Address; ugx: number };

const sign = (text: string) => createHmac("sha256", process.env.SPONSOR_SECRET_KEY!).update(`mobile-money-order-v1:${text}`).digest();

export function sealOrder(order: Order): string {
  const text = Buffer.from(JSON.stringify(order)).toString("base64url");
  return `${text}.${sign(text).toString("base64url")}`;
}

/** The order, or null if we didn't sign exactly this. */
export function openOrder(sealed: unknown): Order | null {
  if (typeof sealed !== "string") return null;
  const [text, mac, extra] = sealed.split(".");
  if (!text || !mac || extra !== undefined) return null;
  const [given, expected] = [Buffer.from(mac, "base64url"), sign(text)];
  if (given.length !== expected.length || !timingSafeEqual(given, expected)) return null;
  const o = JSON.parse(Buffer.from(text, "base64url").toString()) as Order;
  return isAddress(o.user) && validUgx(o.ugx) ? o : null;
}
