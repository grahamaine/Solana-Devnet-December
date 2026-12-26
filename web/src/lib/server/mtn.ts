import "server-only";

// MTN MoMo: Collections takes money from a phone, Disbursements sends money to one. Same calls as the Pamoja dapp.
// Test system only: it approves payments by itself, no phone rings and no real money moves.
const BASE = process.env.MTN_BASE_URL || "https://sandbox.momodeveloper.mtn.com";
const CURRENCY = "EUR"; // the only one the test system accepts, so 5,000 shillings is sent as "5000"

type Product = { path: "collection" | "disbursement"; key?: string; user?: string; secret?: string };
const env = process.env;
const COLLECTIONS: Product = { path: "collection", key: env.MTN_SUBSCRIPTION_KEY, user: env.MTN_API_USER, secret: env.MTN_API_KEY };
const DISBURSEMENTS: Product = { path: "disbursement", key: env.MTN_PAYOUT_SUBSCRIPTION_KEY, user: env.MTN_PAYOUT_API_USER, secret: env.MTN_PAYOUT_API_KEY };

/** Off without credentials, and off for anything but the test system: real money must never mix with test dollars. */
const on = (p: Product) => !!p.key && !!p.user && !!p.secret && (env.MTN_TARGET_ENV || "sandbox") === "sandbox";
export const COLLECTIONS_ON = on(COLLECTIONS);
export const DISBURSEMENTS_ON = on(DISBURSEMENTS);

const call = (p: Product, path: string, init: RequestInit & { headers: Record<string, string> }) =>
  fetch(`${BASE}/${p.path}${path}`, {
    ...init, cache: "no-store", signal: AbortSignal.timeout(10_000),
    headers: { "Ocp-Apim-Subscription-Key": p.key!, ...init.headers },
  });
// Never log the body or the keys.
const refused = (p: Product, what: string, res: Response) => new Error(`MTN ${p.path} ${what} answered ${res.status}`);

const tokens = new Map<string, { value: string; until: number }>();
async function authorized(p: Product) {
  const headers = (token: string) => ({ Authorization: `Bearer ${token}`, "X-Target-Environment": "sandbox" });
  const kept = tokens.get(p.path); // a list of people means many calls, and one token lasts an hour
  if (kept && kept.until > Date.now()) return headers(kept.value);
  const res = await call(p, "/token/", { method: "POST", headers: { Authorization: `Basic ${Buffer.from(`${p.user}:${p.secret}`).toString("base64")}` } });
  if (!res.ok) throw refused(p, "token", res);
  const { access_token, expires_in } = await res.json();
  tokens.set(p.path, { value: access_token, until: Date.now() + (Number(expires_in) || 0) * 1000 - 300_000 });
  return headers(access_token);
}

const post = async (p: Product, path: string, ref: string, body: object) =>
  call(p, path, {
    method: "POST",
    headers: { ...(await authorized(p)), "X-Reference-Id": ref, "Content-Type": "application/json" },
    body: JSON.stringify({ ...body, currency: CURRENCY, externalId: ref }),
  });

export type MoneyStatus = "pending" | "paid" | "failed";
/** MTN's own word on a payment, or null if it has never heard of it. "paid" only if it is for the full amount. */
async function status(p: Product, path: string, amount: number): Promise<MoneyStatus | null> {
  const res = await call(p, path, { headers: await authorized(p) });
  if (res.status === 404) return null;
  if (!res.ok) throw refused(p, "status", res);
  const found = await res.json();
  if (found.status === "SUCCESSFUL") {
    if (Number(found.amount) !== amount || found.currency !== CURRENCY) throw new Error("MTN amount does not match the order");
    return "paid";
  }
  if (found.status === "FAILED" || found.status === "REJECTED" || found.status === "TIMEOUT") return "failed";
  return "pending"; // anything we don't recognise is not an answer yet
}

const phoneNumber = (partyId: string) => ({ partyIdType: "MSISDN", partyId });

/** Asks a phone for money. `ref` is a UUID we choose. */
export async function requestPayment(ref: string, phone: string, amount: number) {
  const res = await post(COLLECTIONS, "/v1_0/requesttopay", ref, {
    amount: String(amount), payer: phoneNumber(phone), payerMessage: "SolanaSpender top-up", payeeNote: "SolanaSpender top-up",
  });
  if (!res.ok) throw refused(COLLECTIONS, "request", res);
}
export async function paymentStatus(ref: string, amount: number): Promise<MoneyStatus> {
  const s = await status(COLLECTIONS, `/v1_0/requesttopay/${ref}`, amount);
  if (!s) throw new Error("MTN does not know this payment");
  return s;
}

/** Sends money to a phone. MTN refuses the same `ref` twice (409), so asking again can never pay twice. */
export async function payPhone(ref: string, phone: string, amount: number) {
  const res = await post(DISBURSEMENTS, "/v1_0/transfer", ref, {
    amount: String(amount), payee: phoneNumber(phone), payerMessage: "SolanaSpender transfer", payeeNote: "Money from SolanaSpender",
  });
  if (!res.ok && res.status !== 409) throw refused(DISBURSEMENTS, "transfer", res);
}
export const phonePayoutStatus = (ref: string, amount: number) => status(DISBURSEMENTS, `/v1_0/transfer/${ref}`, amount);
