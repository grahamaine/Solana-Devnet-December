import "server-only";
import type { Address, KeyPairSigner } from "@solana/kit";
import { type Shop, usdcAccount } from "../chain";
import { type PayList, type Payee, type PersonStatus, cost, isPhone, listIdentity } from "../pay-list";
import { serverRpc } from "./env";
import { countSince } from "./limits";
import { payPhone, phonePayoutStatus } from "./mtn";
import { type PayListOrder, stableRef } from "./orders";
import { seeded } from "./payout";
import { findRefund, refund } from "./send-to-phone";
import { buildUserPayment } from "./user-payment";

const MAX_PER_DAY = 5;
const labelFor = (sponsor: Address, user: Address) => seeded(sponsor, `pl-${user.slice(0, 29)}`);
export const paidTooOften = async (sponsor: Address, user: Address) =>
  (await countSince(await labelFor(sponsor, user), 86_400, MAX_PER_DAY)) >= MAX_PER_DAY;

/** The same list always gets the same reference, and the chain takes each reference once. So it can't be paid twice, from any device. */
export const listRef = (user: Address, list: PayList) => stableRef("pay-list", listIdentity(user, list));
/** MTN takes each of these once too. */
const personRef = (order: Pick<PayListOrder, "ref">, p: Payee) => stableRef("pay-list-person", `${order.ref}:${p.to}`);

/** Accounts that have never held dollars here: mistyped, or not opened yet. Paying them could lose the money for good. */
export async function unknownAccounts(shop: Shop, people: Payee[]): Promise<string[]> {
  const accounts = people.filter((p) => !isPhone(p.to)).map((p) => p.to as Address);
  if (!accounts.length) return [];
  const { value } = await serverRpc.getMultipleAccounts(
    await Promise.all(accounts.map((a) => usdcAccount(a, shop.usdcMint))), { encoding: "base64", commitment: "confirmed" }).send();
  return accounts.filter((_, i) => !value[i]);
}

/** One payment for everyone: straight to each account, and one sum to the sponsor for all the phones. */
export async function buildListPayment(sponsor: Address, shop: Shop, order: Pick<PayListOrder, "ref" | "user" | "people">) {
  const phones = order.people.filter((p) => isPhone(p.to));
  const transfers = order.people.filter((p) => !isPhone(p.to)).map((p) => ({ to: p.to as Address, amount: cost(p.ugx, shop.usdcDecimals) }));
  if (phones.length) transfers.push({ to: sponsor, amount: phones.reduce((a, p) => a + cost(p.ugx, shop.usdcDecimals), 0n) });
  const [first, ...more] = transfers;
  return buildUserPayment(sponsor, shop, { ...first, more, user: order.user, ref: order.ref, label: await labelFor(sponsor, order.user) });
}

/** Call only once the list's payment is on-chain. Pays this person's phone, or gives their share back if MTN can't. */
export async function settlePerson(sponsor: KeyPairSigner, shop: Shop, order: PayListOrder, p: Payee): Promise<PersonStatus> {
  if (!isPhone(p.to)) return "paid"; // same transaction as the marker
  const ref = personRef(order, p);
  const status = await phonePayoutStatus(ref, p.ugx);
  if (status === "paid") return "paid";
  if (status === "failed") {
    if (!(await findRefund(sponsor.address, ref))) await refund(sponsor, shop, { ref, user: order.user }, cost(p.ugx, shop.usdcDecimals));
    return "returned";
  }
  if (!status) await payPhone(ref, p.to, p.ugx);
  return "waiting";
}
