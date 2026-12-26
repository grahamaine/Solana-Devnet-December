import "server-only";
import { type Address, type KeyPairSigner, type Lamports, type Signature, type TransactionSigner, AccountRole, createAddressWithSeed } from "@solana/kit";
import { SYSTEM_PROGRAM_ADDRESS, getCreateAccountWithSeedInstruction } from "@solana-program/system";
import { getCreateAssociatedTokenIdempotentInstructionAsync, getTransferCheckedInstruction } from "@solana-program/token";
import { type Shop, usdcAccount } from "../chain";
import { ugxToUsdc } from "../mobile-money";
import { serverRpc } from "./env";
import { countSince } from "./limits";
import type { TopUpOrder } from "./orders";
import { sendAsSponsor } from "./send";

const MAX_PER_DAY = 2;
/** Anyone can mention an address or send SOL to it, but only its creator can give it data. So one byte proves it is ours. */
export const MARKER_SIZE = 1n;

export const seeded = (sponsor: Address, seed: string) =>
  createAddressWithSeed({ baseAddress: sponsor, programAddress: SYSTEM_PROGRAM_ADDRESS, seed });
/** Created on-chain in the same transaction as the money it stands for. Creating it twice is impossible. */
export const markerFor = (sponsor: Address, ref: string) => seeded(sponsor, ref.replaceAll("-", ""));
/** A label put on each of a user's payouts so they can be counted later. Never holds anything. */
const labelFor = (sponsor: Address, user: Address) => seeded(sponsor, `mm-${user.slice(0, 29)}`);

export const reachedDailyLimit = async (sponsor: Address, user: Address) =>
  (await countSince(await labelFor(sponsor, user), 86_400, MAX_PER_DAY)) >= MAX_PER_DAY;

/** `base` is the sponsor too, so nobody else can create these. */
export const leaveMarker = (sponsor: TransactionSigner, marker: Address, ref: string, rent: Lamports) =>
  getCreateAccountWithSeedInstruction({
    payer: sponsor, newAccount: marker, base: sponsor.address, seed: ref.replaceAll("-", ""),
    amount: rent, space: MARKER_SIZE, programAddress: SYSTEM_PROGRAM_ADDRESS,
  });

/** The payment that left this order's marker, or null if there is none. */
export async function findPayout(sponsor: Address, ref: string): Promise<Signature | null> {
  const marker = await markerFor(sponsor, ref);
  const { value } = await serverRpc.getAccountInfo(marker, { encoding: "base64", commitment: "confirmed" }).send();
  if (value?.space !== MARKER_SIZE) return null;
  const list = await serverRpc.getSignaturesForAddress(marker, { commitment: "confirmed" }).send();
  const first = list.filter((s) => !s.err).at(-1);
  if (!first) throw new Error("STILL_PROCESSING"); // the account is visible before its history
  return first.signature;
}

/**
 * Sends the dollars and leaves the marker in one transaction: both happen or neither, however often it is retried.
 * `labels` lets it be counted later; by default, against the user's own daily limit.
 */
export async function payOut(sponsor: KeyPairSigner, shop: Shop, order: TopUpOrder, labels?: Address[]): Promise<Signature> {
  const [marker, counted, source, destination, rent] = await Promise.all([
    markerFor(sponsor.address, order.ref), labels ?? labelFor(sponsor.address, order.user).then((l) => [l]),
    usdcAccount(sponsor.address, shop.usdcMint), usdcAccount(order.user, shop.usdcMint),
    serverRpc.getMinimumBalanceForRentExemption(MARKER_SIZE).send(),
  ]);
  const transfer = getTransferCheckedInstruction({
    source, mint: shop.usdcMint, destination, authority: sponsor,
    amount: ugxToUsdc(order.ugx, shop.usdcDecimals), decimals: shop.usdcDecimals,
  });
  return sendAsSponsor(sponsor, [
    leaveMarker(sponsor, marker, order.ref, rent),
    await getCreateAssociatedTokenIdempotentInstructionAsync({ payer: sponsor, owner: order.user, mint: shop.usdcMint }),
    { ...transfer, accounts: [...transfer.accounts, ...counted.map((address) => ({ address, role: AccountRole.READONLY }))] },
  ]);
}
