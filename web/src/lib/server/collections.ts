import "server-only";
import { createHmac, randomBytes } from "node:crypto";
import { unstable_cache } from "next/cache";
import { type Address, type KeyPairSigner, type Signature, AccountRole, createNoopSigner } from "@solana/kit";
import { type Shop, loadShop } from "../chain";
import { type Collection, collectionLabel, loadGifts, readGift } from "../collections";
import { MAINNET_USDC } from "../config";
import { getSponsor, serverRpc } from "./env";
import { countSince } from "./limits";
import { openOrder } from "./orders";
import { MARKER_SIZE, leaveMarker, seeded } from "./payout";
import { problem } from "./respond";
import { compileForUser } from "./user-payment";

/** Phone contributions are paid from the shared test pot, so each organiser gets a few a day. */
const PHONE_GIFTS_PER_DAY = 5;

export const newRef = () => randomBytes(12).toString("base64url");

/** The collection behind a link, or null if we didn't make it. */
export const openCollection = (code: unknown) => (typeof code === "string" && code.length < 3_000 ? openOrder("collection", code) : null);

/** Counts what one contributor sent today, across collections. */
export const giverLabel = (sponsor: Address, user: Address) => seeded(sponsor, `cg-${user.slice(0, 29)}`);
/** Counts phone contributions to one organiser. */
export const phoneLabel = (sponsor: Address, organiser: Address) => seeded(sponsor, `cp-${organiser.slice(0, 29)}`);
export const phoneLimitReached = async (sponsor: Address, organiser: Address) =>
  (await countSince(await phoneLabel(sponsor, organiser), 86_400, PHONE_GIFTS_PER_DAY)) >= PHONE_GIFTS_PER_DAY;

/** Where "stopped" is recorded. The name is secret: an address anyone could guess could be funded early, and then never created. */
const stopSeed = (ref: string) => `cx${createHmac("sha256", process.env.SPONSOR_SECRET_KEY!).update(`collection-stop:${ref}`).digest("hex").slice(0, 30)}`;

export async function isStopped(sponsor: Address, ref: string) {
  const { value } = await serverRpc.getAccountInfo(await seeded(sponsor, stopSeed(ref)), { encoding: "base64", commitment: "confirmed" }).send();
  return value?.space === MARKER_SIZE;
}

/** For the organiser to sign. Only they can stop it, because their signature is required. */
export async function buildStop(sponsorAddress: Address, c: Collection) {
  const sponsor = createNoopSigner(sponsorAddress);
  const seed = stopSeed(c.ref);
  const [marker, rent] = await Promise.all([seeded(sponsorAddress, seed), serverRpc.getMinimumBalanceForRentExemption(MARKER_SIZE).send()]);
  const stop = leaveMarker(sponsor, marker, seed, rent);
  return compileForUser(sponsor, [{ ...stop, accounts: [...stop.accounts, { address: c.to, role: AccountRole.READONLY_SIGNER }] }]);
}

/** A finished transaction never changes, so each one is looked up once and remembered. */
const rememberedGift = unstable_cache(
  (signature: Signature, sponsor: Address, to: Address, mint: Address, decimals: number) => readGift(serverRpc, signature, sponsor, to, mint, decimals),
  ["collection-gift-v1"]
);

/** The totals everyone with the link can see. Never who gave, or how much each. */
export async function loadProgress(sponsor: Address, shop: Shop, c: Collection) {
  const label = await collectionLabel(sponsor, c.ref);
  const [{ gifts, more }, stopped] = await Promise.all([
    loadGifts(serverRpc, label, (s) => rememberedGift(s, sponsor, c.to, shop.usdcMint, shop.usdcDecimals)),
    isStopped(sponsor, c.ref),
  ]);
  return { raised: gifts.reduce((a, g) => a + g.ugx, 0), count: gifts.length, more, stopped };
}

const off = () => problem({ message: "Collections are switched off right now." }, 503);
/** What every collection route needs, or the answer to give instead. Never with real dollars. */
export async function collecting(): Promise<{ sponsor: KeyPairSigner; shop: Shop } | Response> {
  const sponsor = await getSponsor();
  if (!sponsor) return off();
  const shop = await loadShop(serverRpc);
  return !shop || shop.usdcMint === MAINNET_USDC ? off() : { sponsor, shop };
}
export const badLink = () => problem({ message: "This link is incomplete. Ask for it to be sent again." });
export const stoppedAnswer = () => problem({ message: "This collection has stopped, so nothing was charged." }, 409);
