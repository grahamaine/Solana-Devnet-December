import "server-only";
import { HTTPFacilitatorClient, type RouteConfig } from "@x402/core/server";
import { x402ResourceServer } from "@x402/next";
import { ExactSvmScheme } from "@x402/svm/exact/server";
import { configPda, loadShop } from "../chain";
import { SPLIT_PRICE, X402_NETWORK } from "../config";
import { serverRpc } from "./env";

// Checks payments and sends them to Solana for us, and pays the network fee. Holds none of our keys.
const FACILITATOR_URL = process.env.X402_FACILITATOR_URL || "https://x402.org/facilitator";

export const x402Server = new x402ResourceServer(new HTTPFacilitatorClient({ url: FACILITATOR_URL }))
  .register(X402_NETWORK, new ExactSvmScheme());

/**
 * What one split costs a caller who has no account and no credits: the same as buying one credit.
 * The USDC goes to the credits program's treasury, which only the admin can withdraw from.
 * Returns null if the program isn't set up on this network.
 */
export async function splitPrice(): Promise<RouteConfig | null> {
  const shop = await loadShop(serverRpc);
  if (!shop) return null;
  const unit = 10n ** BigInt(shop.usdcDecimals);
  // Round up, so paying per request is never cheaper than a credit.
  const amount = (SPLIT_PRICE * unit + shop.creditsPerUsdc - 1n) / shop.creditsPerUsdc;
  return {
    accepts: {
      scheme: "exact",
      network: X402_NETWORK,
      payTo: await configPda(), // owns the treasury token account
      price: { asset: shop.usdcMint, amount: amount.toString() },
    },
    description: "Split a bill fairly, to the cent. Query: total (84.50), tip (percent, optional), people (Amina,Ben,Chidi).",
    mimeType: "application/json",
  };
}
