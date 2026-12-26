// Pays, underpays and cheats the x402 paywall against a running app on localnet. Runs its own facilitator.
// Usage: yarn local-setup, `npm run dev`, then: npm run test:x402
import { createServer } from "node:http";
import { type KeyPairSigner, address, generateKeyPairSigner, lamports, signature } from "@solana/kit";
import { x402Facilitator } from "@x402/core/facilitator";
import { decodePaymentResponseHeader, wrapFetchWithPayment, x402Client } from "@x402/fetch";
import { toFacilitatorSvmSigner } from "@x402/svm";
import { ExactSvmScheme } from "@x402/svm/exact/client";
import { registerExactSvmScheme } from "@x402/svm/exact/facilitator";
import { configPda, loadShop, loadTokenAmount, makeRpc, usdcAccount, waitForConfirmation } from "../src/lib/chain";
import { X402_NETWORK } from "../src/lib/config";

const APP = process.env.APP_URL ?? "http://localhost:3000";
const RPC_URL = "http://127.0.0.1:8899";
const rpc = makeRpc(RPC_URL);
let bad = 0;
const check = (name: string, ok: boolean, detail: unknown = "") => { if (!ok) bad++; console.log(ok ? "  ok  " : " FAIL ", name, ok ? "" : detail); };
const url = (total: string, people = "Amina,Ben,Chidi") => `${APP}/api/x402/split?${new URLSearchParams({ total, people })}`;

/** The same job as x402.org/facilitator: check a payment, co-sign for the fee, send it. */
async function startFacilitator() {
  const feePayer = await generateKeyPairSigner();
  await rpc.requestAirdrop(feePayer.address, lamports(1_000_000_000n)).send().then((s) => waitForConfirmation(rpc, s));
  const facilitator = new x402Facilitator();
  registerExactSvmScheme(facilitator, { signer: toFacilitatorSvmSigner(feePayer, { defaultRpcUrl: RPC_URL }), networks: X402_NETWORK, transactionVersions: [0] }); // this validator predates version 1
  const server = createServer(async (req, res) => {
    let raw = "";
    for await (const chunk of req) raw += chunk;
    const reply = (status: number, body: unknown) => res.writeHead(status, { "content-type": "application/json" }).end(JSON.stringify(body));
    try {
      if (req.url === "/supported") return reply(200, facilitator.getSupported());
      const { paymentPayload, paymentRequirements } = JSON.parse(raw);
      if (req.url === "/verify") {
        const checked = await facilitator.verify(paymentPayload, paymentRequirements);
        if (!checked.isValid) console.log("       refused:", checked.invalidReason, checked.invalidMessage ?? "");
        return reply(200, checked);
      }
      if (req.url === "/settle") return reply(200, await facilitator.settle(paymentPayload, paymentRequirements));
      reply(404, {});
    } catch (e) { reply(500, { error: String(e) }); }
  });
  await new Promise<void>((ok) => server.listen(4402, "127.0.0.1", ok));
  return server;
}

(async () => {
  const facilitator = await startFacilitator();
  const shop = (await loadShop(rpc))!;
  const buyer = await generateKeyPairSigner();
  const gift = await fetch(`${APP}/api/test-money`, { method: "POST", body: JSON.stringify({ address: buyer.address }) });
  await waitForConfirmation(rpc, signature((await gift.json()).signature));
  const buyerUsdc = async () => loadTokenAmount(rpc, await usdcAccount(buyer.address, shop.usdcMint));
  const treasury = () => loadTokenAmount(rpc, shop.treasury);
  const allowedAssets = [{ network: X402_NETWORK, asset: shop.usdcMint, maxAmountPerPayment: "10000" }];
  const payer = (signer: KeyPairSigner, spy?: (h: string) => void) => {
    const client = x402Client.fromConfig({ schemes: [{ network: X402_NETWORK, client: new ExactSvmScheme(signer, { rpcUrl: RPC_URL }) }], spendControls: { allowedAssets } });
    return wrapFetchWithPayment((input, init) => {
      const header = new Request(input, init).headers.get("payment-signature");
      if (header) spy?.(header);
      return fetch(input, init);
    }, client);
  };

  console.log("Without paying");
  const unpaid = await fetch(url("60"));
  const offer = JSON.parse(Buffer.from(unpaid.headers.get("payment-required") ?? "e30=", "base64").toString()).accepts?.[0];
  check("answers 402", unpaid.status === 402, unpaid.status);
  check("names the price: 0.01 USDC", offer?.amount === "10000" && offer.asset === shop.usdcMint, offer);
  check("pays the program's treasury", offer?.payTo === (await configPda()) && (await usdcAccount(address(offer.payTo), shop.usdcMint)) === shop.treasury, offer);
  check("gives no answer away", !(await unpaid.text()).includes("shares"));

  console.log("Paying");
  const [b0, t0] = [await buyerUsdc(), await treasury()];
  let used = "";
  const paid = await payer(buyer, (h) => (used = h))(url("60"));
  const body = await paid.json();
  check("answers 200 with the split", paid.status === 200 && body.result?.shares.map((s: any) => `${s.name} ${s.cents}`).join() === "Amina 2000,Ben 2000,Chidi 2000", { status: paid.status, body });
  const receipt = paid.headers.get("payment-response");
  check("returns a receipt", !!receipt && decodePaymentResponseHeader(receipt).success);
  if (receipt) await waitForConfirmation(rpc, signature(decodePaymentResponseHeader(receipt).transaction));
  const [b1, t1] = [await buyerUsdc(), await treasury()];
  check("buyer paid exactly 0.01, treasury got exactly 0.01", b0 - b1 === 10_000n && t1 - t0 === 10_000n, { b0, b1, t0, t1 });
  check("buyer never held any SOL", (await rpc.getBalance(buyer.address).send()).value === 0n);

  console.log("Cheating");
  const withHeader = (h: string, u: string) => fetch(u, { headers: { "payment-signature": h } });
  const refused = async (name: string, h: string, u = url("90")) => {
    const r = await withHeader(h, u);
    check(name, r.status >= 400 && !(await r.text()).includes("shares"), r.status);
  };
  await refused("the same payment again, for another bill", used);
  const edit = (f: (p: any) => void) => { const p = JSON.parse(Buffer.from(used, "base64").toString()); f(p); return Buffer.from(JSON.stringify(p)).toString("base64"); };
  await refused("claims a lower price", edit((p) => { p.accepted.amount = "1"; }));
  await refused("claims to have paid someone else", edit((p) => { p.accepted.payTo = buyer.address; }));
  await refused("garbage payment", Buffer.from("{}").toString("base64"));
  const poor = await generateKeyPairSigner();
  const broke = await payer(poor)(url("60")).then(async (r) => ({ status: r.status, text: await r.text() }), (e) => ({ status: 402, text: String(e) }));
  check("a buyer with no USDC gets nothing", broke.status >= 400 && !broke.text.includes("shares"), broke);

  console.log("Bad questions");
  const wrong = await payer(buyer)(url("60", "Amina"));
  check("one person is refused with a reason", wrong.status === 400 && /two people/.test(await wrong.text()), wrong.status);
  const [b2, t2] = [await buyerUsdc(), await treasury()];
  check("nobody was charged since the first payment", b2 === b1 && t2 === t1, { b1, b2, t1, t2 });

  console.log(bad ? `\n${bad} FAILED` : "\nAll good");
  facilitator.close();
  process.exit(bad ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
