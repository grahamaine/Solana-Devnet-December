import { type Base64EncodedBytes, isAddress } from "@solana/kit";
import { GROUP_DISCRIMINATOR } from "@/generated/savings_group";
import { loadShop } from "@/lib/chain";
import { SAVINGS_PROGRAM_ID } from "@/lib/config";
import { readGroup } from "@/lib/savings";
import { serverRpc } from "@/lib/server/env";
import { failed, fromBase64, problem } from "@/lib/server/respond";

export const dynamic = "force-dynamic";

/**
 * The groups a wallet belongs to, so people find them again on any device. Everything here is public on chain.
 * It reads every group and picks out this member's: fine for a test with a few hundred, not for thousands.
 */
export async function GET(req: Request) {
  const member = new URL(req.url).searchParams.get("member");
  if (!member || !isAddress(member)) return problem({ message: "Bad request" });
  try {
    const shop = await loadShop(serverRpc);
    if (!shop) return Response.json({ groups: [] });
    const all = await serverRpc
      .getProgramAccounts(SAVINGS_PROGRAM_ID, {
        encoding: "base64", commitment: "confirmed",
        filters: [{ memcmp: { offset: 0n, encoding: "base64", bytes: Buffer.from(Uint8Array.from(GROUP_DISCRIMINATOR)).toString("base64") as Base64EncodedBytes } }],
      })
      .send();
    const groups = all
      .map((a) => ({ data: a.account.data[0], group: readGroup(a.pubkey, fromBase64(a.account.data[0])) }))
      .filter(({ group }) => group.usdcMint === shop.usdcMint && group.members.some((m) => m.wallet === member))
      .map(({ data, group }) => ({ address: group.address, data }));
    return Response.json({ groups });
  } catch (e) {
    return failed(e);
  }
}
