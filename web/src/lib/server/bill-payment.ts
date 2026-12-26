import "server-only";
import { createHmac } from "node:crypto";
import type { Address } from "@solana/kit";
import { type Bill, billKey } from "../bills";
import { countSince } from "./limits";
import { findPayout, seeded } from "./payout";

const MAX_PER_DAY = 20;
export const billLabel = (sponsor: Address, user: Address) => seeded(sponsor, `bl-${user.slice(0, 29)}`);
export const paidTooMany = async (sponsor: Address, user: Address) =>
  (await countSince(await billLabel(sponsor, user), 86_400, MAX_PER_DAY)) >= MAX_PER_DAY;

/**
 * The same owner, supplier account and bill number always give the same name, whatever the amount or device.
 * Keyed, so nobody else can work it out: the public record doesn't show which bill was paid.
 */
export const billRef = (owner: Address, bill: Pick<Bill, "to" | "number">) =>
  createHmac("sha256", process.env.SPONSOR_SECRET_KEY!).update(JSON.stringify(["bill-v1", owner, bill.to, billKey(bill.number)])).digest("hex").slice(0, 32);

/** The payment that settled this bill, or null. */
export const findBillPayment = (sponsor: Address, owner: Address, bill: Pick<Bill, "to" | "number">) => findPayout(sponsor, billRef(owner, bill));
