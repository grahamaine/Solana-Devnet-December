import "server-only";
import { createHash } from "node:crypto";
import {
  type Address, type KeyPairSigner, type Signature, AccountRole, appendTransactionMessageInstructions, compileTransaction, createNoopSigner,
  createTransactionMessage, getAddressEncoder, getBase64EncodedWireTransaction, getTransactionDecoder, partiallySignTransaction, pipe,
  setTransactionMessageFeePayerSigner, setTransactionMessageLifetimeUsingBlockhash, verifySignature,
} from "@solana/kit";
import { getSetComputeUnitLimitInstruction, getSetComputeUnitPriceInstruction } from "@solana-program/compute-budget";
import { getTransferCheckedInstruction } from "@solana-program/token";
import { type Shop, usdcAccount } from "../chain";
import { serverRpc } from "./env";
import { MARKER_SIZE, leaveMarker, markerFor } from "./payout";
import { PolicyError } from "./policy";

const fingerprint = (message: ArrayLike<number>) => createHash("sha256").update(Uint8Array.from(message)).digest("hex");

/**
 * Builds a payment for a user to sign: their dollars to `to`, and a marker named `ref` in the same transaction, so the
 * same `ref` can never be paid twice. `label` lets us count them later. `more` pays other people too, all or none. Not signed by us yet.
 */
export async function buildUserPayment(
  sponsorAddress: Address, shop: Shop, p: { user: Address; to: Address; amount: bigint; ref: string; label: Address; more?: { to: Address; amount: bigint }[] }
) {
  const [sponsor, user] = [createNoopSigner(sponsorAddress), createNoopSigner(p.user)];
  const paid = [{ to: p.to, amount: p.amount }, ...(p.more ?? [])];
  const [marker, source, destinations, rent, { value: blockhash }] = await Promise.all([
    markerFor(sponsorAddress, p.ref), usdcAccount(p.user, shop.usdcMint), Promise.all(paid.map((x) => usdcAccount(x.to, shop.usdcMint))),
    serverRpc.getMinimumBalanceForRentExemption(MARKER_SIZE).send(),
    serverRpc.getLatestBlockhash({ commitment: "confirmed" }).send(),
  ]);
  const [transfer, ...others] = paid.map((x, i) => getTransferCheckedInstruction({
    source, mint: shop.usdcMint, destination: destinations[i], authority: user, amount: x.amount, decimals: shop.usdcDecimals,
  }));
  const tx = compileTransaction(pipe(
    createTransactionMessage({ version: 0 }),
    (m) => setTransactionMessageFeePayerSigner(sponsor, m),
    (m) => setTransactionMessageLifetimeUsingBlockhash(blockhash, m),
    (m) => appendTransactionMessageInstructions([
      // Already here so that wallets don't add their own and change what we built.
      getSetComputeUnitLimitInstruction({ units: 50_000 + 10_000 * paid.length }),
      getSetComputeUnitPriceInstruction({ microLamports: 1_000n }),
      leaveMarker(sponsor, marker, p.ref, rent),
      { ...transfer, accounts: [...transfer.accounts, { address: p.label, role: AccountRole.READONLY }] },
      ...others,
    ], m)
  ));
  return { transaction: getBase64EncodedWireTransaction(tx), payment: fingerprint(tx.messageBytes), expires: blockhash.lastValidBlockHeight.toString() };
}

/** Adds the sponsor's signature, only to the exact payment we built and only once the user has signed it. */
export async function submitUserPayment(sponsor: KeyPairSigner, order: { user: Address; payment: string }, bytes: Uint8Array): Promise<Signature> {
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
