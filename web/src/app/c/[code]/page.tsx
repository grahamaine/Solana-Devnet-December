import type { Metadata } from "next";
import { Collection } from "@/components/Collection";
import { Card } from "@/components/ui";
import { openCollection } from "@/lib/server/collections";
import { getSponsor } from "@/lib/server/env";

type Props = { params: Promise<{ code: string }> };
/** Without the sponsor's key no link can be checked, so none is shown. */
const read = async ({ params }: Props) => {
  const { code } = await params;
  return { code, c: (await getSponsor()) && openCollection(code) };
};

// This is what WhatsApp shows under the link. The link holds the details, so keep it out of search and away from other sites.
export async function generateMetadata(props: Props): Promise<Metadata> {
  const { c } = await read(props);
  const title = c ? c.title : "Collection";
  const description = c ? `Organised by ${c.by}. Practice version: no real money is collected.` : "This link is incomplete.";
  return { title, description, openGraph: { title, description, siteName: "SolanaSpender", type: "website" }, robots: { index: false, follow: false }, referrer: "no-referrer" };
}

export default async function Page(props: Props) {
  const { code, c } = await read(props);
  if (!c)
    return (
      <Card title="We can't open this link">
        <p className="text-sm text-[#aab7c0]">Part of it may be missing. Ask the person who sent it to share it again, and open the whole link.</p>
      </Card>
    );
  return <Collection c={c} code={code} />;
}
