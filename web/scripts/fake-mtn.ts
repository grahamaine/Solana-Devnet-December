// A stand-in for MTN's test system on this machine: the calls we use, with MTN's test numbers.
import { createServer } from "node:http";

export type Payment = { product: string; phone: string; amount: string; currency: string; status: string };
/** Everything MTN was asked to do, by reference. */
export const payments = new Map<string, Payment>();

const KEYS: Record<string, [string, string]> = {
  collection: ["local-key", "local-user:local-secret"],
  disbursement: ["payout-key", "payout-user:payout-secret"],
};

export function startMtn() {
  const server = createServer(async (req, res) => {
    let raw = "";
    for await (const chunk of req) raw += chunk;
    const reply = (status: number, body?: unknown) => res.writeHead(status, { "content-type": "application/json" }).end(body ? JSON.stringify(body) : "");
    const [, product, ...rest] = req.url!.split("/");
    const [key, login] = KEYS[product] ?? [];
    const h = req.headers;
    if (!key || h["ocp-apim-subscription-key"] !== key) return reply(401);
    if (rest[0] === "token")
      return h.authorization === `Basic ${Buffer.from(login).toString("base64")}` ? reply(200, { access_token: product, expires_in: 3600 }) : reply(401);
    if (h.authorization !== `Bearer ${product}` || h["x-target-environment"] !== "sandbox") return reply(401);
    if (rest[1] !== (product === "collection" ? "requesttopay" : "transfer")) return reply(404);
    if (req.method === "POST") {
      const ref = String(h["x-reference-id"]);
      const p = JSON.parse(raw);
      const phone = (product === "collection" ? p.payer : p.payee)?.partyId;
      if (payments.has(ref)) return reply(409, { code: "RESOURCE_ALREADY_EXIST" });
      if (p.currency !== "EUR" || !phone) return reply(400);
      const status = { "46733123450": "FAILED", "46733123454": "PENDING" }[phone as string] ?? "SUCCESSFUL";
      payments.set(ref, { product, phone, amount: p.amount, currency: p.currency, status });
      return reply(202);
    }
    const found = payments.get(rest[2]);
    return found?.product === product ? reply(200, found) : reply(404, { code: "RESOURCE_NOT_FOUND" });
  });
  return new Promise<void>((ok) => server.listen(4403, "127.0.0.1", ok));
}
