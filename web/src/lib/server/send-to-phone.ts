import "server-only";
import { createHash } from "node:crypto";
import {
  type Address, type KeyPairSigner, type Signature, AccountRole, appendTransactionMessageInstructions, compileTransaction, createNoopSigner,
  createTransactionMessage, getAddressEncoder, getBase64EncodedWireTransaction, getTransactionDecoder, partiallySignTransaction, pipe,
  setTransactionMessageFeePayerSigner, setTransactionMessageLifetimeUsingBlockhash, verifySignature,
} from "@solana/kit";
import { getSetComputeUnitLimitInstruction, getSetComputeUnitPriceInstruction } from "@solana-program/compute-budget";
import { getCreateAssociatedTokenIdempotentInstructionAsync, getTransferCheckedInstruction } from "@solana-program/token";
import { type Shop, usdcAccount } from "../chain";
import { serverRpc } from "./env";
import { countSince } from "./limits";
import type { SendOrder } from "./orders";
import { MARKER_SIZE, findPayout, leaveMarker, markerFor, seeded } from "./payout";
import { PolicyError } from "./policy";
import { sendAsSponsor } from "./send";

const MAX_PER_DAY = 5;
export const sendUnits = (dollars: number, shop: Shop) => BigInt(dollars) * 10n ** BigInt(shop.usdcDecimals);
const labelFor = (sponsor: Address, user: Address) => seeded(sponsor, `sp-${user.slice(0, 29)}`);
/** Marks the refund of an order: same rule as the payment's own marker, under another name. */
const refundRef = (ref: string) => `r${ref.replaceAll("-", "").slice(1)}`;
const fingerprint = (message: ArrayLike<number>) => createHash("sha256").update(Uint8Array.from(message)).digest("hex");

export const sentTooOften = async (sponsor: Address, user: Address) =>
  (await countSince(await labelFor(sponsor, user), 86_400, MAX_PER_DAY)) >= MAX_PER_DAY;

/**
 * A payment, built here so the user can only sign exactly this: their dollars to the people we name, and a marker
 * named after the order. Not signed by us yet.
 */
export async function buildMarkedPayment(
  sponsorAddress: Address, shop: Shop, order: Pick<SendOrder, "ref" | "user">, label: Address, transfers: { to: Address; amount: bigint }[]
) {
  const [sponsor, user] = [createNoopSigner(sponsorAddress), createNoopSigner(order.user)];
  const [marker, source, destinations, rent, { value: blockhash }] = await Promise.all([
    markerFor(sponsorAddress, order.ref), usdcAccount(order.user, shop.usdcMint),
    Promise.all(transfers.map((t) => usdcAccount(t.to, shop.usdcMint))),
    serverRpc.getMinimumBalanceForRentExemption(MARKER_SIZE).send(),
    serverRpc.getLatestBlockhash({ commitment: "confirmed" }).send(),
  ]);
  const [first, ...rest] = transfers.map((t, i) => getTransferCheckedInstruction({
    source, mint: shop.usdcMint, destination: destinations[i], authority: user, amount: t.amount, decimals: shop.usdcDecimals,
  }));
  const tx = compileTransaction(pipe(
    createTransactionMessage({ version: 0 }),
    (m) => setTransactionMessageFeePayerSigner(sponsor, m),
    (m) => setTransactionMessageLifetimeUsingBlockhash(blockhash, m),
    (m) => appendTransactionMessageInstructions([
      // Already here so that wallets don't add their own and change what we built.
      getSetComputeUnitLimitInstruction({ units: 50_000 + 10_000 * transfers.length }),
      getSetComputeUnitPriceInstruction({ microLamports: 1_000n }),
      leaveMarker(sponsor, marker, order.ref, rent),
      { ...first, accounts: [...first.accounts, { address: label, role: AccountRole.READONLY }] },
      ...rest,
    ], m)
  ));
  return { transaction: getBase64EncodedWireTransaction(tx), payment: fingerprint(tx.messageBytes), expires: blockhash.lastValidBlockHeight.toString() };
}

export const buildPayment = async (sponsor: Address, shop: Shop, order: Pick<SendOrder, "ref" | "user" | "dollars">) =>
  buildMarkedPayment(sponsor, shop, order, await labelFor(sponsor, order.user), [{ to: sponsor, amount: sendUnits(order.dollars, shop) }]);

/** Adds the sponsor's signature, only to the exact payment we built and only once the user has signed it. */
export async function submitPayment(sponsor: KeyPairSigner, order: Pick<SendOrder, "user" | "payment">, bytes: Uint8Array): Promise<Signature> {
  let tx: ReturnType<ReturnType<typeof getTransactionDecoder>["decode"]>;
  try { tx = getTransactionDecoder().decode(bytes); } catch { throw new PolicyError("not a transaction"); }
  if (fingerprint(tx.messageBytes) !== order.payment) throw new PolicyError("not the payment we built");
  const sig = tx.signatures[order.user];
  const key = await crypto.subtle.importKey("raw", new Uint8Array(getAddressEncoder().encode(order.user)), { name: "Ed25519" }, true, ["verify"]);
  if (!sig || !(await verifySignature(key, sig, tx.messageBytes))) throw new PolicyError("bad user signature");
  const signed = await partiallySignTransaction([sponsor.keyPair], tx);
  return serverRpc
    .sendTransaction(getBase64EncodedWireTransaction(signed), { encoding: "base64", preflightCommitment: "confirmed" })
    .send();
}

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
