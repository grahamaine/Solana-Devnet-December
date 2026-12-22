// What the sponsor is willing to sign. Everything not explicitly allowed is refused.
// Pure functions, no secrets: see scripts/attack-sponsor.ts for the tests.
import {
  type Address, type Transaction, getAddressEncoder, getCompiledTransactionMessageDecoder, getTransactionDecoder, verifySignature,
} from "@solana/kit";
import {
  COMPUTE_BUDGET_PROGRAM_ADDRESS, getSetComputeUnitLimitInstructionDataDecoder, getSetComputeUnitPriceInstructionDataDecoder,
} from "@solana-program/compute-budget";
import {
  BUY_CREDITS_DISCRIMINATOR, SPEND_CREDITS_DISCRIMINATOR, getBuyCreditsInstructionDataDecoder, getSpendCreditsInstructionDataDecoder,
} from "@/generated/credits";
import { MIN_SPONSORED_TOP_UP } from "../config";

export class PolicyError extends Error {}
const refuse = (why: string): never => { throw new PolicyError(why); };

const MAX_BYTES = 1232;
const MAX_UNITS = 400_000;
const MAX_PRICE = 100_000n; // micro-lamports per unit: at most 0.00004 SOL of priority fee

const startsWith = (data: Uint8Array, prefix: ArrayLike<number>) =>
  data.length >= prefix.length && Array.from(prefix).every((b, i) => data[i] === b);

export type CreditsCall =
  | { kind: "top-up"; payer: Address; user: Address; usdcAmount: bigint }
  | { kind: "use"; user: Address; amount: bigint; memo: Uint8Array };

/** Reads a transaction and returns its single credits-program call. Throws on anything unexpected. */
export function readCreditsCall(bytes: Uint8Array, programId: Address) {
  if (bytes.length > MAX_BYTES) refuse("too large");
  let tx: Transaction;
  let msg: ReturnType<ReturnType<typeof getCompiledTransactionMessageDecoder>["decode"]>;
  try {
    tx = getTransactionDecoder().decode(bytes) as Transaction;
    msg = getCompiledTransactionMessageDecoder().decode(tx.messageBytes);
  } catch {
    return refuse("not a transaction");
  }
  if (msg.version !== 0 && msg.version !== "legacy") return refuse("unsupported version");
  if ("addressTableLookups" in msg && msg.addressTableLookups?.length) refuse("lookup tables are not allowed");

  const keys = msg.staticAccounts;
  let call: CreditsCall | undefined;
  for (const ix of msg.instructions) {
    const program = keys[ix.programAddressIndex];
    const data = new Uint8Array(ix.data ?? []);
    const accounts = (ix.accountIndices ?? []).map((i) => keys[i]);
    if (program === COMPUTE_BUDGET_PROGRAM_ADDRESS) {
      // Wallets add these two on their own; cap them so they can't burn our SOL.
      if (data[0] === 2 && data.length === 5) {
        if (getSetComputeUnitLimitInstructionDataDecoder().decode(data).units > MAX_UNITS) refuse("compute limit too high");
      } else if (data[0] === 3 && data.length === 9) {
        if (getSetComputeUnitPriceInstructionDataDecoder().decode(data).microLamports > MAX_PRICE) refuse("priority fee too high");
      } else refuse("compute budget instruction not allowed");
    } else if (program === programId) {
      if (call) refuse("only one action at a time");
      if (startsWith(data, BUY_CREDITS_DISCRIMINATOR) && accounts.length === 13) {
        call = { kind: "top-up", payer: accounts[0], user: accounts[1], usdcAmount: getBuyCreditsInstructionDataDecoder().decode(data).usdcAmount };
      } else if (startsWith(data, SPEND_CREDITS_DISCRIMINATOR) && accounts.length === 5) {
        const d = getSpendCreditsInstructionDataDecoder().decode(data);
        call = { kind: "use", user: accounts[0], amount: d.amount, memo: new Uint8Array(d.memo) };
      } else refuse("instruction not allowed");
    } else refuse(`program ${program} is not allowed`);
  }
  if (!call) return refuse("no credits action");
  return { tx, call, feePayer: keys[0], signers: keys.slice(0, msg.header.numSignerAccounts), keys, instructions: msg.instructions };
}

/** Full check before the sponsor signs. Returns who the user is and what they are doing. */
export async function checkSponsorable(bytes: Uint8Array, sponsor: Address, programId: Address) {
  const r = readCreditsCall(bytes, programId);
  const { call } = r;
  if (r.feePayer !== sponsor) refuse("sponsor must be the fee payer");
  if (call.user === sponsor) refuse("the sponsor cannot be the user");
  if (r.signers.length !== 2 || !r.signers.includes(call.user)) refuse("exactly the sponsor and the user must sign");

  // The sponsor may appear in one place only: as the rent payer of a top-up.
  const sponsorUses = r.instructions.flatMap((ix) => ix.accountIndices ?? []).filter((i) => r.keys[i] === sponsor).length;
  if (call.kind === "top-up") {
    if (call.payer !== sponsor || sponsorUses !== 1) refuse("sponsor used in the wrong place");
    if (call.usdcAmount < MIN_SPONSORED_TOP_UP) refuse("top-up below the sponsored minimum");
  } else if (sponsorUses !== 0) refuse("sponsor used in the wrong place");

  // The user must already have signed these exact bytes.
  const sig = r.tx.signatures[call.user];
  if (!sig) return refuse("missing user signature");
  const key = await crypto.subtle.importKey(
    "raw", new Uint8Array(getAddressEncoder().encode(call.user)), { name: "Ed25519" }, true, ["verify"]
  );
  if (!(await verifySignature(key, sig, r.tx.messageBytes))) refuse("bad user signature");
  return { tx: r.tx, call };
}
