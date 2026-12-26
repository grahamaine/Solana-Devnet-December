// Creates the user and key this app needs for MTN's mobile money test system.
// Run it on your own computer so the keys never pass through chat. First get the "Primary key"
// of the product you need at https://momodeveloper.mtn.com, then:
//   read -rs MTN_SUBSCRIPTION_KEY && export MTN_SUBSCRIPTION_KEY   (paste the key, press Enter)
//   npm run mtn:setup              for top-ups (Collections product)
//   npm run mtn:setup -- payout    for sending to a phone (Disbursements product, which has its own key)
import { randomUUID } from "node:crypto";

const BASE = "https://sandbox.momodeveloper.mtn.com/v1_0/apiuser";
const payout = process.argv[2] === "payout";
const [product, prefix] = payout ? ["Disbursements", "MTN_PAYOUT_"] : ["Collections", "MTN_"];
const key = process.env.MTN_SUBSCRIPTION_KEY?.trim();
if (!key) {
  console.error("Set MTN_SUBSCRIPTION_KEY first. The steps are at the top of web/scripts/mtn-sandbox-setup.mjs.");
  process.exit(1);
}

const user = randomUUID();
const post = async (url, what, extra = {}) => {
  const res = await fetch(url, { method: "POST", ...extra, headers: { "Ocp-Apim-Subscription-Key": key, ...extra.headers } });
  if (res.ok) return res;
  console.error(`${what} failed (${res.status}): ${await res.text()}\nCheck that this is the ${product} product's key.`);
  process.exit(1);
};
await post(BASE, "Creating the user", {
  headers: { "X-Reference-Id": user, "Content-Type": "application/json" },
  body: JSON.stringify({ providerCallbackHost: "solana-devnet-december-spender.vercel.app" }),
});
const { apiKey } = await (await post(`${BASE}/${user}/apikey`, "Creating the key")).json();

console.log(`
Done. Add these three in Vercel (Settings, Environment Variables), then redeploy. Don't paste them in chat.

  ${prefix}SUBSCRIPTION_KEY = (the ${product} key you just used)
  ${prefix}API_USER = ${user}
  ${prefix}API_KEY = ${apiKey}

MTN won't show the last one again. If you lose it, run this again.`);
