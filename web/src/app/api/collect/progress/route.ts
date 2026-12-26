import { badLink, collecting, loadProgress, openCollection } from "@/lib/server/collections";
import { failed, readJson } from "@/lib/server/respond";

export const dynamic = "force-dynamic";
export const maxDuration = 30;

/** How much has come in, added up from the network. */
export async function POST(req: Request) {
  try {
    const ready = await collecting();
    if (ready instanceof Response) return ready;
    const c = openCollection((await readJson(req))?.code);
    if (!c) return badLink();
    return Response.json(await loadProgress(ready.sponsor.address, ready.shop, c));
  } catch (e) {
    return failed(e);
  }
}
