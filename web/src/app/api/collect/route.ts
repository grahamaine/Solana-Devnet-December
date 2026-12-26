import { loadBalances } from "@/lib/chain";
import { readCollection } from "@/lib/collections";
import { collecting, newRef } from "@/lib/server/collections";
import { serverRpc } from "@/lib/server/env";
import { sealOrder } from "@/lib/server/orders";
import { failed, problem, readJson } from "@/lib/server/respond";

export const dynamic = "force-dynamic";
export const maxDuration = 30;

/** Makes a collection link. Nothing is stored: the link holds the details, sealed so they can't be edited. */
export async function POST(req: Request) {
  const c = readCollection(await readJson(req));
  if ("problem" in c) return problem({ message: c.problem });
  try {
    const ready = await collecting();
    if (ready instanceof Response) return ready;
    if (c.to === ready.sponsor.address) return problem({ message: "Bad request" });
    // Everything goes straight to this account, so it must be able to receive.
    if (!(await loadBalances(serverRpc, ready.shop, c.to)).hasUsdcAccount)
      return problem({ message: "Your account can't receive dollars yet. Add your free test money once, then try again.", action: "test-money" });
    return Response.json({ code: sealOrder("collection", { ref: newRef(), ...c }) });
  } catch (e) {
    return failed(e);
  }
}
