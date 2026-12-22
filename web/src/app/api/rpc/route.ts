import { RPC_URL } from "@/lib/server/env";
import { PUBLIC_RPC } from "@/lib/config";
import { readJson } from "@/lib/server/respond";

export const dynamic = "force-dynamic";

// Lets the page use your RPC provider without shipping its key. Only what the page needs.
const ALLOWED = new Set([
  "getAccountInfo", "getMultipleAccounts", "getBalance", "getLatestBlockhash", "getSignaturesForAddress",
  "getTransaction", "getSignatureStatuses", "sendTransaction",
]);

export async function POST(req: Request) {
  if (RPC_URL === PUBLIC_RPC) return new Response(null, { status: 404 });
  const body = await readJson(req);
  if (!body || Array.isArray(body) || !ALLOWED.has(body.method)) return new Response("method not allowed", { status: 403 });
  const res = await fetch(RPC_URL, {
    method: "POST", headers: { "content-type": "application/json" },
    body: JSON.stringify({ jsonrpc: "2.0", id: body.id, method: body.method, params: body.params }),
  });
  return new Response(res.body, { status: res.status, headers: { "content-type": "application/json" } });
}
