// Pays, fails and cheats the mobile money top-up against a running app on localnet. Runs its own stand-in for MTN.
// Usage: yarn local-setup, `npm run dev`, then: npm run test:mobile-money
import { createServer } from "node:http";
import { type Address, address, generateKeyPairSigner, signature } from "@solana/kit";
import { loadShop, loadTokenAmount, makeRpc, usdcAccount, waitForConfirmation } from "../src/lib/chain";
import { ugxToUsdc } from "../src/lib/mobile-money";

const APP = process.env.APP_URL ?? "http://localhost:3000";
const rpc = makeRpc("http://127.0.0.1:8899");
let bad = 0;
const check = (name: string, ok: boolean, detail: unknown = "") => { if (!ok) bad++; console.log(ok ? "  ok  " : " FAIL ", name, ok ? "" : detail); };
const post = async (path: string, body: unknown) => {
  const r = await fetch(APP + path, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
  return { status: r.status, body: await r.json().catch(() => null) };
};

type Payment = { amount: string; currency: string; payer: { partyId: string }; status: string };
const payments = new Map<string, Payment>();
/** The three MTN calls we use, with MTN's test numbers. */
const mtn = createServer(async (req, res) => {
  let raw = "";
  for await (const chunk of req) raw += chunk;
  const reply = (status: number, body?: unknown) => res.writeHead(status, { "content-type": "application/json" }).end(body ? JSON.stringify(body) : "");
  const h = req.headers;
  if (h["ocp-apim-subscription-key"] !== "local-key") return reply(401);
  if (req.url === "/collection/token/")
    return h.authorization === `Basic ${Buffer.from("local-user:local-secret").toString("base64")}` ? reply(200, { access_token: "t" }) : reply(401);
  if (h.authorization !== "Bearer t" || h["x-target-environment"] !== "sandbox") return reply(401);
  if (req.method === "POST" && req.url === "/collection/v1_0/requesttopay") {
    const ref = String(h["x-reference-id"]);
    const p = JSON.parse(raw);
    if (payments.has(ref)) return reply(409);
    if (p.currency !== "EUR") return reply(500);
    const status = { "46733123450": "FAILED", "46733123454": "PENDING" }[p.payer.partyId as string] ?? "SUCCESSFUL";
    payments.set(ref, { ...p, status });
    return reply(202);
  }
  const p = payments.get(req.url?.split("/").pop() ?? "");
  return p ? reply(200, p) : reply(404);
});

(async () => {
  await new Promise<void>((ok) => mtn.listen(4403, "127.0.0.1", ok));
  const shop = (await loadShop(rpc))!;
  const cfg = await (await fetch(APP + "/api/config")).json();
  const usdc = async (a: Address) => loadTokenAmount(rpc, await usdcAccount(a, shop.usdcMint));
  const pot = () => usdc(address(cfg.sponsor));
  const newcomer = async () => (await generateKeyPairSigner()).address;
  const start = (user: string, ugx: unknown = 5_000, phone = "0772 123 456") => post("/api/mobile-money", { address: user, phone, ugx });
  const claim = (order: unknown) => post("/api/mobile-money/status", { order });
  check("switched on", cfg.mobileMoney === true, cfg);

  console.log("Paying");
  const user = await newcomer();
  const owed = ugxToUsdc(5_000, shop.usdcDecimals);
  const pot0 = await pot();
  const order = await start(user);
  check("MTN is asked for 5000 from 256772123456", order.status === 200 && [...payments.values()].some((p) => p.amount === "5000" && p.payer.partyId === "256772123456"), order);
  check("nothing sent before MTN is checked", (await usdc(user)) === 0n);
  const paid = await claim(order.body.order);
  check("paid", paid.status === 200 && paid.body.status === "paid", paid);
  await waitForConfirmation(rpc, signature(paid.body.signature));
  check("5,000 shillings became exactly 1.155535 USDC", (await usdc(user)) === owed && owed === 1_155_535n && pot0 - (await pot()) === owed, await usdc(user));

  console.log("Not paying");
  const other = await newcomer();
  const failed = await claim((await start(other, 5_000, "46733123450")).body.order);
  check("a refused payment gives nothing", failed.body.status === "failed", failed);
  const waiting = await claim((await start(other, 5_000, "46733123454")).body.order);
  check("a waiting payment gives nothing", waiting.body.status === "pending", waiting);
  check("no money moved", (await usdc(other)) === 0n);

  console.log("Cheating");
  const again = await claim(order.body.order);
  check("claiming twice returns the first receipt", again.body.signature === paid.body.signature, again);
  const racer = await newcomer();
  const race = (await start(racer, 10_000)).body.order;
  const all = await Promise.all(Array.from({ length: 6 }, () => claim(race)));
  await Promise.all(all.filter((r) => r.body.signature).map((r) => waitForConfirmation(rpc, signature(r.body.signature)).catch(() => {})));
  check("six claims at once pay once", (await usdc(racer)) === ugxToUsdc(10_000, shop.usdcDecimals), await usdc(racer));
  const [text, mac] = String(order.body.order).split(".");
  const edited = { ...JSON.parse(Buffer.from(text, "base64url").toString()), ugx: 10_000 };
  check("an edited order is refused", (await claim(`${Buffer.from(JSON.stringify(edited)).toString("base64url")}.${mac}`)).status === 400);
  check("a made-up order is refused", (await claim("abc.def")).status === 400 && (await claim(null)).status === 400);
  const short = (await start(other)).body.order;
  const ref = JSON.parse(Buffer.from(short.split(".")[0], "base64url").toString()).ref;
  payments.get(ref)!.amount = "1";
  check("paying less than the order gives nothing", (await claim(short)).status === 400 && (await usdc(other)) === 0n);
  for (const [name, amount] of [["too little", 100], ["too much", 1_000_000], ["negative", -5_000], ["a fraction", 5_000.5], ["text", "5000"]] as const)
    check(`refuses ${name}`, (await start(other, amount)).status === 400);
  check("refuses a number that isn't Ugandan", (await start(other, 5_000, "+1 212 555 0100")).status === 400);

  console.log("Draining the pot");
  const greedy = await newcomer();
  const orders: string[] = [];
  for (let i = 0; i < 4; i++) orders.push((await start(greedy)).body.order);
  const got: number[] = [];
  for (const o of orders) {
    const r = await claim(o);
    got.push(r.status);
    if (r.body.signature) await waitForConfirmation(rpc, signature(r.body.signature));
  }
  check("four orders opened together: two paid, two held", got.join() === "200,200,429,429" && (await usdc(greedy)) === 2n * owed, got);
  check("a third order the same day is refused before paying", (await start(greedy)).status === 429);

  console.log(bad ? `\n${bad} FAILED` : "\nAll good");
  process.exit(bad ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
