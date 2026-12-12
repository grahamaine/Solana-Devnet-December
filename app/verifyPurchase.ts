// Server-side payment verification: "check payments properly instead of trusting the client".
//
// The client only ever sends us a transaction signature. Everything else — who paid,
// how much, into which treasury, how many credits — we read back from the chain and
// cross-check two independent ways (program event + token balance deltas).
//
// Powered & rendered by thee AGENCY Consults (UG) Limited — Innovation Unleashed.
import { BorshCoder, EventParser, Idl } from "@coral-xyz/anchor";
import {
  Connection,
  PublicKey,
  TokenBalance,
  TransactionResponse,
  VersionedTransactionResponse,
} from "@solana/web3.js";

export interface VerifyParams {
  connection: Connection;
  idl: Idl;
  programId: PublicKey;
  signature: string;
  /** Values your backend already knows — never take these from the client. */
  expected: {
    buyer: PublicKey;
    treasury: PublicKey;
    usdcMint: PublicKey;
    creditMint: PublicKey;
    minUsdc?: bigint; // base units
  };
  /** Reject purchases older than this (seconds). Default 15 minutes. */
  maxAgeSeconds?: number;
  /** Replay protection: return true if this signature was already credited. Use a DB unique key in production. */
  alreadyUsed: (signature: string) => Promise<boolean> | boolean;
}

export interface VerifiedPurchase {
  signature: string;
  buyer: string;
  usdcAmount: bigint;
  creditsMinted: bigint;
  slot: number;
  blockTime: number | null;
}

export class PaymentVerificationError extends Error {}

const fail = (msg: string): never => {
  throw new PaymentVerificationError(msg);
};

function tokenDelta(
  tx: TransactionResponse | VersionedTransactionResponse,
  match: (b: { accountKey: string; mint: string; owner?: string }) => boolean
): bigint {
  const keys = tx.transaction.message.getAccountKeys({
    accountKeysFromLookups: tx.meta?.loadedAddresses ?? undefined,
  });
  const sum = (arr: TokenBalance[] | null | undefined): bigint =>
    (arr ?? [])
      .filter((b) => match({ accountKey: keys.get(b.accountIndex)?.toBase58() ?? "", mint: b.mint, owner: b.owner }))
      .reduce((acc, b) => acc + BigInt(b.uiTokenAmount.amount), 0n);
  return sum(tx.meta?.postTokenBalances) - sum(tx.meta?.preTokenBalances);
}

export async function verifyPurchase(p: VerifyParams): Promise<VerifiedPurchase> {
  const { connection, signature, expected } = p;

  if (await p.alreadyUsed(signature)) fail("signature already redeemed");

  // "confirmed" is fine for credits; use "finalized" if the thing you unlock is expensive.
  const tx = await connection.getTransaction(signature, {
    commitment: "confirmed",
    maxSupportedTransactionVersion: 0,
  });
  if (!tx) return fail("transaction not found (not yet confirmed, or wrong cluster)");
  if (tx.meta?.err) fail(`transaction failed on-chain: ${JSON.stringify(tx.meta.err)}`);

  const maxAge = p.maxAgeSeconds ?? 15 * 60;
  if (tx.blockTime && Date.now() / 1000 - tx.blockTime > maxAge) fail("purchase too old");

  // 1) The program's own event (only counted if emitted while OUR program was executing).
  const parser = new EventParser(p.programId, new BorshCoder(p.idl));
  const events = [...parser.parseLogs(tx.meta?.logMessages ?? [])].filter((e) => e.name === "creditsPurchased" || e.name === "CreditsPurchased");
  if (events.length !== 1) fail(`expected exactly one CreditsPurchased event, found ${events.length}`);
  const ev = events[0].data as any;

  const buyer = new PublicKey(ev.buyer);
  const usdcAmount = BigInt(ev.usdcAmount.toString());
  const creditsMinted = BigInt(ev.creditsMinted.toString());

  if (!buyer.equals(expected.buyer)) fail("buyer does not match the logged-in wallet");
  if (!new PublicKey(ev.treasury).equals(expected.treasury)) fail("paid into the wrong treasury");
  if (expected.minUsdc !== undefined && usdcAmount < expected.minUsdc) fail("payment below required amount");

  // 2) Independent check: actual token balance changes must agree with the event.
  const treasuryDelta = tokenDelta(tx, (b) => b.accountKey === expected.treasury.toBase58() && b.mint === expected.usdcMint.toBase58());
  if (treasuryDelta !== usdcAmount) fail(`treasury USDC delta ${treasuryDelta} != event ${usdcAmount}`);

  const creditDelta = tokenDelta(tx, (b) => b.owner === expected.buyer.toBase58() && b.mint === expected.creditMint.toBase58());
  if (creditDelta !== creditsMinted) fail(`buyer credit delta ${creditDelta} != event ${creditsMinted}`);

  return { signature, buyer: buyer.toBase58(), usdcAmount, creditsMinted, slot: tx.slot, blockTime: tx.blockTime ?? null };
}
