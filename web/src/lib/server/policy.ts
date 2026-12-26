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
import {
  AGREE_DISCRIMINATOR, CLOSE_GROUP_DISCRIMINATOR, CONTRIBUTE_DISCRIMINATOR, CREATE_GROUP_DISCRIMINATOR, JOIN_GROUP_DISCRIMINATOR,
  PAY_LATE_DISCRIMINATOR, PAY_OUT_DISCRIMINATOR, REMOVE_MEMBER_DISCRIMINATOR, SET_ORDER_DISCRIMINATOR, TAKE_BACK_DISCRIMINATOR,
} from "@/generated/savings_group";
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

/** `payer` pays an account deposit; `mint` is set whenever it does, so the caller can insist on the real USDC. */
export type GroupCall = { kind: "group"; user: Address; payer?: Address; mint?: Address; creates: boolean; closes: boolean };

/** Every savings group instruction: how many accounts it has, and where in that list the ones we check are. */
const GROUP_CALLS: { is: ArrayLike<number>; accounts: number; user: number; payer?: number; mint?: number }[] = [
  { is: CREATE_GROUP_DISCRIMINATOR, accounts: 9, payer: 0, user: 1, mint: 3 },
  { is: JOIN_GROUP_DISCRIMINATOR, accounts: 2, user: 0 },
  { is: REMOVE_MEMBER_DISCRIMINATOR, accounts: 2, user: 0 },
  { is: SET_ORDER_DISCRIMINATOR, accounts: 2, user: 0 },
  { is: AGREE_DISCRIMINATOR, accounts: 2, user: 0 },
  { is: CONTRIBUTE_DISCRIMINATOR, accounts: 6, user: 0 },
  { is: TAKE_BACK_DISCRIMINATOR, accounts: 6, user: 0 },
  { is: PAY_LATE_DISCRIMINATOR, accounts: 10, payer: 0, user: 1, mint: 3 },
  { is: PAY_OUT_DISCRIMINATOR, accounts: 10, payer: 0, user: 1, mint: 3 },
  { is: CLOSE_GROUP_DISCRIMINATOR, accounts: 7, user: 0, payer: 5 }, // here the payer gets its deposits back
];
function readGroupCall(data: Uint8Array, accounts: Address[]): GroupCall {
  const c = GROUP_CALLS.find((c) => startsWith(data, c.is) && accounts.length === c.accounts);
  if (!c) return refuse("instruction not allowed");
  const at = (i?: number) => (i === undefined ? undefined : accounts[i]);
  return {
    kind: "group", user: accounts[c.user], payer: at(c.payer), mint: at(c.mint),
    creates: c.is === CREATE_GROUP_DISCRIMINATOR, closes: c.is === CLOSE_GROUP_DISCRIMINATOR,
  };
}

/** Reads a transaction and returns its single credits-program call. Throws on anything unexpected. */
export function readCreditsCall(bytes: Uint8Array, programId: Address) {
  const { call, ...rest } = readCall(bytes, programId);
  return call.kind === "group" ? refuse("not a credits action") : { ...rest, call };
}

/** The same, for the credits program or, when its id is given, the savings group program. */
function readCall(bytes: Uint8Array, programId: Address, savingsId?: Address) {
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
  let call: CreditsCall | GroupCall | undefined;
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
    } else if (savingsId && program === savingsId) {
      if (call) refuse("only one action at a time");
      call = readGroupCall(data, accounts);
    } else refuse(`program ${program} is not allowed`);
  }
  if (!call) return refuse("no action");
  return { tx, call, feePayer: keys[0], signers: keys.slice(0, msg.header.numSignerAccounts), keys, instructions: msg.instructions };
}

/** Full check before the sponsor signs. Returns who the user is and what they are doing. */
export async function checkSponsorable(bytes: Uint8Array, sponsor: Address, programId: Address, savingsId: Address) {
  const r = readCall(bytes, programId, savingsId);
  const { call } = r;
  if (r.feePayer !== sponsor) refuse("sponsor must be the fee payer");
  if (call.user === sponsor) refuse("the sponsor cannot be the user");
  if (r.signers.length !== 2 || !r.signers.includes(call.user)) refuse("exactly the sponsor and the user must sign");

  // The sponsor may appear in one place only: as the rent payer, which only a top-up and some group actions have.
  const sponsorUses = r.instructions.flatMap((ix) => ix.accountIndices ?? []).filter((i) => r.keys[i] === sponsor).length;
  if (call.kind === "top-up") {
    if (call.payer !== sponsor || sponsorUses !== 1) refuse("sponsor used in the wrong place");
    if (call.usdcAmount < MIN_SPONSORED_TOP_UP) refuse("top-up below the sponsored minimum");
  } else if (call.kind === "group" && call.payer) {
    const paid = call.payer === sponsor; // a group its creator paid for is closed without us in it
    if (!paid && !call.closes) refuse("sponsor used in the wrong place");
    if (sponsorUses !== (paid ? 1 : 0)) refuse("sponsor used in the wrong place");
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
