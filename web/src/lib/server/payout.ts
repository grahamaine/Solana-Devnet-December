import "server-only";
import { type Address, type KeyPairSigner, type Signature, AccountRole, createAddressWithSeed } from "@solana/kit";
import { SYSTEM_PROGRAM_ADDRESS, getCreateAccountWithSeedInstruction } from "@solana-program/system";
import { getCreateAssociatedTokenIdempotentInstructionAsync, getTransferCheckedInstruction } from "@solana-program/token";
import { type Shop, usdcAccount } from "../chain";
import { ugxToUsdc } from "../mobile-money";
import { serverRpc } from "./env";
import { countSince } from "./limits";
import type { Order } from "./orders";
import { sendAsSponsor } from "./send";

const MAX_PER_DAY = 2;

const seeded = (sponsor: Address, seed: string) =>
  createAddressWithSeed({ baseAddress: sponsor, programAddress: SYSTEM_PROGRAM_ADDRESS, seed });
/** Exists on-chain once an order has been paid out. Creating it twice is impossible. */
const markerFor = (sponsor: Address, ref: string) => seeded(sponsor, ref.replaceAll("-", ""));
/** A label put on each of a user's payouts so they can be counted later. Never holds anything. */
const labelFor = (sponsor: Address, user: Address) => seeded(sponsor, `mm-${user.slice(0, 29)}`);

export const reachedDailyLimit = async (sponsor: Address, user: Address) =>
  (await countSince(await labelFor(sponsor, user), 86_400, MAX_PER_DAY)) >= MAX_PER_DAY;

/** The payment that settled this order, or null if it hasn't been paid out. */
export async function findPayout(sponsor: Address, ref: string): Promise<Signature | null> {
  const [first] = await serverRpc.getSignaturesForAddress(await markerFor(sponsor, ref), { limit: 1, commitment: "confirmed" }).send();
  return first && !first.err ? first.signature : null;
}

/** Sends the dollars and leaves the marker in one transaction: both happen or neither, however often it is retried. */
export async function payOut(sponsor: KeyPairSigner, shop: Shop, order: Order): Promise<Signature> {
  const [marker, label, source, destination, rent] = await Promise.all([
    markerFor(sponsor.address, order.ref), labelFor(sponsor.address, order.user),
    usdcAccount(sponsor.address, shop.usdcMint), usdcAccount(order.user, shop.usdcMint),
    serverRpc.getMinimumBalanceForRentExemption(0n).send(),
  ]);
  const transfer = getTransferCheckedInstruction({
    source, mint: shop.usdcMint, destination, authority: sponsor,
    amount: ugxToUsdc(order.ugx, shop.usdcDecimals), decimals: shop.usdcDecimals,
  });
  return sendAsSponsor(sponsor, [
    getCreateAccountWithSeedInstruction({
      payer: sponsor, newAccount: marker, base: sponsor.address, seed: order.ref.replaceAll("-", ""),
      amount: rent, space: 0, programAddress: SYSTEM_PROGRAM_ADDRESS,
    }),
    await getCreateAssociatedTokenIdempotentInstructionAsync({ payer: sponsor, owner: order.user, mint: shop.usdcMint }),
    { ...transfer, accounts: [...transfer.accounts, { address: label, role: AccountRole.READONLY }] },
  ]);
}
