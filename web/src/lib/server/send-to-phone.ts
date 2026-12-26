import "server-only";
import type { Address, KeyPairSigner, Signature } from "@solana/kit";
import { getCreateAssociatedTokenIdempotentInstructionAsync, getTransferCheckedInstruction } from "@solana-program/token";
import { type Shop, usdcAccount } from "../chain";
import { serverRpc } from "./env";
import { countSince } from "./limits";
import type { SendOrder } from "./orders";
import { MARKER_SIZE, findPayout, leaveMarker, markerFor, seeded } from "./payout";
import { sendAsSponsor } from "./send";
import { buildUserPayment } from "./user-payment";

const MAX_PER_DAY = 5;
export const sendUnits = (dollars: number, shop: Shop) => BigInt(dollars) * 10n ** BigInt(shop.usdcDecimals);
const labelFor = (sponsor: Address, user: Address) => seeded(sponsor, `sp-${user.slice(0, 29)}`);
/** Marks the refund of an order: same rule as the payment's own marker, under another name. */
const refundRef = (ref: string) => `r${ref.replaceAll("-", "").slice(1)}`;

export const sentTooOften = async (sponsor: Address, user: Address) =>
  (await countSince(await labelFor(sponsor, user), 86_400, MAX_PER_DAY)) >= MAX_PER_DAY;

/** The user's dollars to the sponsor, and the order's marker. */
export const buildPayment = async (sponsor: Address, shop: Shop, order: Pick<SendOrder, "ref" | "user" | "dollars">) =>
  buildUserPayment(sponsor, shop, {
    user: order.user, to: sponsor, amount: sendUnits(order.dollars, shop), ref: order.ref, label: await labelFor(sponsor, order.user),
  });

export type Paid = { paid: Signature } | { expired: boolean };
/** Only our own payment can leave the marker, so if it is there the dollars arrived. */
export async function findPayment(sponsor: Address, order: Pick<SendOrder, "ref" | "expires">): Promise<Paid> {
  // Height first: if it has passed and the marker still isn't there, it never will be. 20 blocks extra, as servers can lag.
  const height = await serverRpc.getBlockHeight({ commitment: "confirmed" }).send();
  const paid = await findPayout(sponsor, order.ref);
  return paid ? { paid } : { expired: height > BigInt(order.expires) + 20n };
}

export const findRefund = (sponsor: Address, ref: string) => findPayout(sponsor, refundRef(ref));

/** Gives the dollars back, once. */
export async function refund(sponsor: KeyPairSigner, shop: Shop, order: Pick<SendOrder, "ref" | "user">, amount: bigint): Promise<Signature> {
  const ref = refundRef(order.ref);
  const [marker, source, destination, rent] = await Promise.all([
    markerFor(sponsor.address, ref), usdcAccount(sponsor.address, shop.usdcMint), usdcAccount(order.user, shop.usdcMint),
    serverRpc.getMinimumBalanceForRentExemption(MARKER_SIZE).send(),
  ]);
  return sendAsSponsor(sponsor, [
    leaveMarker(sponsor, marker, ref, rent),
    await getCreateAssociatedTokenIdempotentInstructionAsync({ payer: sponsor, owner: order.user, mint: shop.usdcMint }),
    getTransferCheckedInstruction({
      source, mint: shop.usdcMint, destination, authority: sponsor, amount, decimals: shop.usdcDecimals,
    }),
  ]);
}
