import type { Metadata } from "next";
import { Collection } from "@/components/Collection";
import { Card } from "@/components/ui";
import { openCollection } from "@/lib/server/collections";
import { textFor } from "@/i18n/server";
import { getSponsor } from "@/lib/server/env";

type Props = { params: Promise<{ lang: string; code: string }> };
/** Without the sponsor's key no link can be checked, so none is shown. */
const read = async ({ params }: Props) => {
  const { lang, code } = await params;
  return { ...textFor(lang), code, c: (await getSponsor()) && openCollection(code) };
};

// This is what WhatsApp shows under the link. The link holds the details, so keep it out of search and away from other sites.
export async function generateMetadata(props: Props): Promise<Metadata> {
  const { t, c } = await read(props);
  const title = c ? c.title : t("Collection");
  const description = c ? t("Organised by {by}. Practice version: no real money is collected.", { by: c.by }) : t("This link is incomplete.");
  return { title, description, openGraph: { title, description, siteName: "SolanaSpender", type: "website" }, robots: { index: false, follow: false }, referrer: "no-referrer" };
}

export default async function Page(props: Props) {
  const { t, code, c } = await read(props);
  if (!c)
    return (
      <Card title={t("We can't open this link")}>
        <p className="text-sm text-[#aab7c0]">{t("Part of it may be missing. Ask the person who sent it to share it again, and open the whole link.")}</p>
      </Card>
    );
  return <Collection c={c} code={code} />;
}
