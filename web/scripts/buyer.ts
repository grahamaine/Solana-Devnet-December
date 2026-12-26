// Your first customer is a script: asks for a split, is told the price, pays in devnet USDC, gets the answer.
// Usage: npm run buyer -- 60 "Amina,Ben,Chidi" [tip%]
// Pays from ~/.config/solana/id.json, or the keypair file in BUYER_KEYPAIR. It needs devnet USDC but no SOL.
import { readFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { type Address, address, createKeyPairSignerFromBytes } from "@solana/kit";
import { decodePaymentResponseHeader, wrapFetchWithPayment, x402Client } from "@x402/fetch";
import { ExactSvmScheme } from "@x402/svm/exact/client";
import { loadTokenAmount, makeRpc, usdcAccount } from "../src/lib/chain";
import { PUBLIC_RPC, X402_NETWORK, explorerTx } from "../src/lib/config";

const APP = process.env.APP_URL ?? "https://solana-devnet-december-spender.vercel.app";
const RPC_URL = process.env.RPC_URL ?? PUBLIC_RPC;
const KEYPAIR = process.env.BUYER_KEYPAIR ?? join(homedir(), ".config/solana/id.json");
const USDC = address("4zMMC9srt5Ri5X14GAgXhaHii3GnPAEERYPJgZJDncDU"); // Circle's devnet USDC
const MAX_PRICE = "$0.05"; // refuse to pay more than this, whatever the server asks for

(async () => {
  const [total = "60", people = "Amina,Ben,Chidi", tip = "0"] = process.argv.slice(2);
  const url = `${APP}/api/x402/split?${new URLSearchParams({ total, people, tip })}`;

  // 1. Ask without paying, to see the price.
  const unpaid = await fetch(url);
  const header = unpaid.headers.get("payment-required");
  if (unpaid.status !== 402 || !header) throw new Error(`Expected 402 with a price, got ${unpaid.status}: ${await unpaid.text()}`);
  const offer = JSON.parse(Buffer.from(header, "base64").toString()).accepts[0];
  console.log(`402 Payment Required: ${Number(offer.amount) / 1e6} USDC to ${offer.payTo}`);

  // 2. Ask again through a client that pays when it sees a 402. It only accepts devnet USDC, up to MAX_PRICE.
  const signer = await createKeyPairSignerFromBytes(Uint8Array.from(JSON.parse(readFileSync(KEYPAIR, "utf8"))));
  const client = x402Client.fromConfig({
    schemes: [{ network: X402_NETWORK, client: new ExactSvmScheme(signer, { rpcUrl: RPC_URL, transactionVersions: [0] }) }],
    spendControls: { maxAmountPerPayment: MAX_PRICE },
  });
  const rpc = makeRpc(RPC_URL);
  const balance = async (owner: Address) => loadTokenAmount(rpc, await usdcAccount(owner, USDC));
  const both = async () => [await balance(signer.address), await balance(address(offer.payTo))] as const;
  const before = await both();
  const paid = await wrapFetchWithPayment(fetch, client)(url);
  const receipt = paid.headers.get("payment-response");
  if (!paid.ok || !receipt) throw new Error(`Payment failed (${paid.status}): ${paid.headers.get("payment-required") ? "is there enough devnet USDC in this wallet? Get some at https://faucet.circle.com" : await paid.text()}`);

  // 3. The answer, and proof of payment.
  console.log("200 OK:", JSON.stringify((await paid.json()).result, null, 2));
  console.log("Payment:", explorerTx(decodePaymentResponseHeader(receipt).transaction));
  const after = await both();
  const usdc = (n: bigint) => (Number(n) / 1e6).toFixed(6);
  console.log(`Buyer  ${usdc(before[0])} -> ${usdc(after[0])} USDC`);
  console.log(`Seller ${usdc(before[1])} -> ${usdc(after[1])} USDC`);
})().catch((e) => { console.error(e instanceof Error ? e.message : e); process.exit(1); });
