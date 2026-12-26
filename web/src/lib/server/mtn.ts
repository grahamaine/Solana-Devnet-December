import "server-only";

// MTN MoMo Collections: asks a phone for money, then says whether it was paid. Same calls as the Pamoja dapp.
// Test system only: it approves payments by itself, no phone rings and no real money moves.
const BASE = process.env.MTN_BASE_URL || "https://sandbox.momodeveloper.mtn.com";
const { MTN_SUBSCRIPTION_KEY, MTN_API_USER, MTN_API_KEY } = process.env;
const CURRENCY = "EUR"; // the only one the test system accepts, so 5,000 shillings is sent as "5000"

/** Off without credentials, and off for anything but the test system: real shillings must never buy test dollars. */
export const MTN_ON =
  !!MTN_SUBSCRIPTION_KEY && !!MTN_API_USER && !!MTN_API_KEY && (process.env.MTN_TARGET_ENV || "sandbox") === "sandbox";

async function call(path: string, init: RequestInit & { headers: Record<string, string> }) {
  const res = await fetch(`${BASE}/collection${path}`, {
    ...init, cache: "no-store", signal: AbortSignal.timeout(10_000),
    headers: { "Ocp-Apim-Subscription-Key": MTN_SUBSCRIPTION_KEY!, ...init.headers },
  });
  if (!res.ok) throw new Error(`MTN ${path.split("/")[1]} answered ${res.status}`); // never log the body or the keys
  return res;
}

async function authorized() {
  const basic = Buffer.from(`${MTN_API_USER}:${MTN_API_KEY}`).toString("base64");
  const res = await call("/token/", { method: "POST", headers: { Authorization: `Basic ${basic}` } });
  const { access_token } = await res.json();
  return { Authorization: `Bearer ${access_token}`, "X-Target-Environment": "sandbox" };
}

/** `ref` is a UUID we choose. MTN refuses the same one twice. */
export async function requestPayment(ref: string, phone: string, amount: number) {
  await call("/v1_0/requesttopay", {
    method: "POST",
    headers: { ...(await authorized()), "X-Reference-Id": ref, "Content-Type": "application/json" },
    body: JSON.stringify({
      amount: String(amount), currency: CURRENCY, externalId: ref, payer: { partyIdType: "MSISDN", partyId: phone },
      payerMessage: "SolanaSpender top-up", payeeNote: "SolanaSpender top-up",
    }),
  });
}

/** MTN's own word on a payment. "paid" only if it is for the full amount. */
export async function paymentStatus(ref: string, amount: number): Promise<"pending" | "paid" | "failed"> {
  const p = await (await call(`/v1_0/requesttopay/${ref}`, { headers: await authorized() })).json();
  if (p.status === "SUCCESSFUL") {
    if (Number(p.amount) !== amount || p.currency !== CURRENCY) throw new Error("MTN amount does not match the order");
    return "paid";
  }
  return p.status === "PENDING" ? "pending" : "failed";
}
