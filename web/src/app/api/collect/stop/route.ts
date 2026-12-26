import { badLink, buildStop, collecting, isStopped, openCollection } from "@/lib/server/collections";
import { sealOrder } from "@/lib/server/orders";
import { failed, problem, readJson } from "@/lib/server/respond";

export const dynamic = "force-dynamic";
export const maxDuration = 30;

/** Returns the request to stop a collection. It does nothing until the organiser signs it. */
export async function POST(req: Request) {
  try {
    const ready = await collecting();
    if (ready instanceof Response) return ready;
    const c = openCollection((await readJson(req))?.code);
    if (!c) return badLink();
    if (await isStopped(ready.sponsor.address, c.ref)) return problem({ message: "This collection has already stopped." }, 409);
    const { transaction, payment } = await buildStop(ready.sponsor.address, c);
    return Response.json({ transaction, order: sealOrder("collection-action", { user: c.to, payment }) });
  } catch (e) {
    return failed(e);
  }
}
