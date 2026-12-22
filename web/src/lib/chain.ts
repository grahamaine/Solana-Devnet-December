// Reading and building with Solana Kit. Used by the browser and by the server routes.
import {
  type Address, type Signature, type TransactionSigner, createSolanaRpc, devnet, getProgramDerivedAddress, getU64Decoder,
} from "@solana/kit";
import { TOKEN_PROGRAM_ADDRESS, findAssociatedTokenPda } from "@solana-program/token";
import { TOKEN_2022_PROGRAM_ADDRESS } from "@solana-program/token-2022";
import { fetchMaybeConfig, getBuyCreditsInstructionAsync, getSpendCreditsInstructionAsync } from "@/generated/credits";
import { CREDITS_PROGRAM_ID } from "./config";

export const makeRpc = (url: string) => createSolanaRpc(devnet(url));
export type Rpc = ReturnType<typeof makeRpc>;

const program = { programAddress: CREDITS_PROGRAM_ID };
const pda = async (seed: string) =>
  (await getProgramDerivedAddress({ programAddress: CREDITS_PROGRAM_ID, seeds: [seed] }))[0];

/** Same seeds as Rust: [b"config"] and [b"mint_authority"]. */
export const configPda = () => pda("config");
const mintAuthorityPda = () => pda("mint_authority");

export const usdcAccount = async (owner: Address, mint: Address) =>
  (await findAssociatedTokenPda({ owner, mint, tokenProgram: TOKEN_PROGRAM_ADDRESS }))[0];
export const creditsAccount = async (owner: Address, mint: Address) =>
  (await findAssociatedTokenPda({ owner, mint, tokenProgram: TOKEN_2022_PROGRAM_ADDRESS }))[0];

const b64 = (s: string) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));

/** Raw account data for several accounts in one request (null = the account does not exist). */
async function accountsData(rpc: Rpc, addresses: Address[]): Promise<(Uint8Array | null)[]> {
  const { value } = await rpc.getMultipleAccounts(addresses, { encoding: "base64", commitment: "confirmed" }).send();
  return value.map((a) => (a ? b64(a.data[0]) : null));
}
// Both token programs share this layout: mint decimals at byte 44, token account amount at byte 64.
const tokenAmount = (d: Uint8Array | null) => (d ? getU64Decoder().decode(d, 64) : 0n);

export type Shop = {
  admin: Address; usdcMint: Address; creditMint: Address; treasury: Address;
  creditsPerUsdc: bigint; paused: boolean; totalUsdcReceived: bigint; totalCreditsMinted: bigint;
  usdcDecimals: number; creditDecimals: number;
};

/** The on-chain price list, or null when the program is not deployed / not initialized. */
export async function loadShop(rpc: Rpc): Promise<Shop | null> {
  const acc = await fetchMaybeConfig(rpc, await configPda(), { commitment: "confirmed" });
  if (!acc.exists) return null;
  const c = acc.data;
  const [usdc, credit] = await accountsData(rpc, [c.usdcMint, c.creditMint]);
  if (!usdc || !credit) throw new Error("The money or credit token is missing on this network");
  return {
    admin: c.admin, usdcMint: c.usdcMint, creditMint: c.creditMint, treasury: c.treasury,
    creditsPerUsdc: c.creditsPerUsdc, paused: c.paused,
    totalUsdcReceived: c.totalUsdcReceived, totalCreditsMinted: c.totalCreditsMinted,
    usdcDecimals: usdc[44], creditDecimals: credit[44],
  };
}

export type Balances = { usdc: bigint; credits: bigint; hasUsdcAccount: boolean };
export async function loadBalances(rpc: Rpc, shop: Shop, owner: Address): Promise<Balances> {
  const [usdc, credits] = await accountsData(rpc, [
    await usdcAccount(owner, shop.usdcMint),
    await creditsAccount(owner, shop.creditMint),
  ]);
  return { usdc: tokenAmount(usdc), credits: tokenAmount(credits), hasUsdcAccount: !!usdc };
}
export const loadTokenAmount = async (rpc: Rpc, account: Address) => tokenAmount((await accountsData(rpc, [account]))[0]);

/** Pay USDC, get credits. `payer` covers the deposit for a first-time credit account. */
export const topUpInstruction = async (
  shop: Shop, payer: TransactionSigner, buyer: TransactionSigner, usdcAmount: bigint, minCreditsOut: bigint
) =>
  getBuyCreditsInstructionAsync({
    payer, buyer, usdcAmount, minCreditsOut,
    config: await configPda(), mintAuthority: await mintAuthorityPda(),
    usdcMint: shop.usdcMint, creditMint: shop.creditMint, treasury: shop.treasury,
    buyerUsdc: await usdcAccount(buyer.address, shop.usdcMint),
    buyerCredits: await creditsAccount(buyer.address, shop.creditMint),
    usdcTokenProgram: TOKEN_PROGRAM_ADDRESS,
  }, program);

export const spendInstruction = async (shop: Shop, owner: TransactionSigner, amount: bigint, memo: Uint8Array) =>
  getSpendCreditsInstructionAsync({
    owner, amount, memo,
    config: await configPda(), creditMint: shop.creditMint,
    ownerCredits: await creditsAccount(owner.address, shop.creditMint),
  }, program);

export type Activity = { signature: Signature; time: number | null; credits: bigint; usdc: bigint };

/** The last few top-ups and uses, worked out from real balance changes. */
export async function loadActivity(rpc: Rpc, shop: Shop, owner: Address, limit = 8): Promise<Activity[]> {
  const account = await creditsAccount(owner, shop.creditMint);
  const sigs = await rpc.getSignaturesForAddress(account, { limit, commitment: "confirmed" }).send();
  const out: Activity[] = [];
  for (const s of sigs) {
    if (s.err) continue;
    const tx = await rpc
      .getTransaction(s.signature, { encoding: "json", commitment: "confirmed", maxSupportedTransactionVersion: 0 })
      .send();
    if (!tx?.meta) continue;
    const { preTokenBalances, postTokenBalances } = tx.meta;
    const delta = (mint: Address) => {
      const sum = (l: typeof preTokenBalances) =>
        (l ?? []).filter((b) => b.mint === mint && b.owner === owner).reduce((a, b) => a + BigInt(b.uiTokenAmount.amount), 0n);
      return sum(postTokenBalances) - sum(preTokenBalances);
    };
    const credits = delta(shop.creditMint);
    if (credits !== 0n)
      out.push({ signature: s.signature, time: s.blockTime ? Number(s.blockTime) : null, credits, usdc: delta(shop.usdcMint) });
  }
  return out;
}

/** Resolves when the network has confirmed it; throws if it failed or never landed. */
export async function waitForConfirmation(rpc: Rpc, signature: Signature, timeoutMs = 45_000) {
  const end = Date.now() + timeoutMs;
  while (Date.now() < end) {
    const { value } = await rpc.getSignatureStatuses([signature]).send();
    const st = value[0];
    if (st?.err) throw new Error("PAYMENT_FAILED");
    if (st?.confirmationStatus === "confirmed" || st?.confirmationStatus === "finalized") return;
    await new Promise((r) => setTimeout(r, 700));
  }
  throw new Error("STILL_PROCESSING");
}
