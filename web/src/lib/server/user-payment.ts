import "server-only";
import { createHash } from "node:crypto";
import {
  type Address, type Instruction, type KeyPairSigner, type Signature, type TransactionSigner, AccountRole, appendTransactionMessageInstructions, compileTransaction, createNoopSigner,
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
 * same `ref` can never be paid twice. `label` lets us count them later. Not signed by us yet.
 */
export async function buildUserPayment(
  sponsorAddress: Address, shop: Shop, p: { user: Address; to: Address; amount: bigint; ref: string; label: Address | Address[] }
) {
  const [sponsor, user] = [createNoopSigner(sponsorAddress), createNoopSigner(p.user)];
  const [marker, source, destination, rent] = await Promise.all([
    markerFor(sponsorAddress, p.ref), usdcAccount(p.user, shop.usdcMint), usdcAccount(p.to, shop.usdcMint),
    serverRpc.getMinimumBalanceForRentExemption(MARKER_SIZE).send(),
  ]);
  const transfer = getTransferCheckedInstruction({
    source, mint: shop.usdcMint, destination, authority: user, amount: p.amount, decimals: shop.usdcDecimals,
  });
  const labels = [p.label].flat().map((address) => ({ address, role: AccountRole.READONLY }));
  return compileForUser(sponsor, [leaveMarker(sponsor, marker, p.ref, rent), { ...transfer, accounts: [...transfer.accounts, ...labels] }]);
}

/** Anything we pay the fee for and the user signs, exactly as built here. `payment` is what submitUserPayment checks it against. */
export async function compileForUser(sponsor: TransactionSigner, instructions: Instruction[]) {
  const { value: blockhash } = await serverRpc.getLatestBlockhash({ commitment: "confirmed" }).send();
  const tx = compileTransaction(pipe(
    createTransactionMessage({ version: 0 }),
    (m) => setTransactionMessageFeePayerSigner(sponsor, m),
    (m) => setTransactionMessageLifetimeUsingBlockhash(blockhash, m),
    (m) => appendTransactionMessageInstructions([
      // Already here so that wallets don't add their own and change what we built.
      getSetComputeUnitLimitInstruction({ units: 60_000 }),
      getSetComputeUnitPriceInstruction({ microLamports: 1_000n }),
      ...instructions,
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
