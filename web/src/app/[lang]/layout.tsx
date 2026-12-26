import type { Metadata, Viewport } from "next";
import "@fontsource-variable/geist";
import "@fontsource-variable/geist-mono";
import "@fontsource-variable/playfair-display";
import "@fontsource-variable/playfair-display/wght-italic.css";
import { InstallListener, OfflinePage } from "@/components/InstallApp";
import { Shell } from "@/components/Shell";
import { notFound } from "next/navigation";
import { TextProvider } from "@/i18n/client";
import { LANGUAGES, isLang } from "@/i18n/languages";
import { LIGHT_SCRIPT } from "@/state/light-script";
import "../globals.css";

const title = "SolanaSpender: split bills with simple credits";
const description = "Sign in with your email or a wallet, top up, and split a bill to the cent. A test app on Solana devnet.";

export const metadata: Metadata = {
  metadataBase: new URL("https://solana-devnet-december-spender.vercel.app"),
  title,
  description,
  openGraph: { title, description, siteName: "SolanaSpender", type: "website" },
  twitter: { card: "summary_large_image" },
  appleWebApp: { capable: true, title: "SolanaSpender", statusBarStyle: "black" },
};

// "cover" lets the bottom menu clear the bar at the foot of an iPhone screen.
export const viewport: Viewport = { themeColor: "#02020c", viewportFit: "cover" };

export const generateStaticParams = () => Object.keys(LANGUAGES).map((lang) => ({ lang }));

export default async function RootLayout({ children, params }: { children: React.ReactNode; params: Promise<{ lang: string }> }) {
  const { lang } = await params;
  if (!isLang(lang)) notFound();
  return (
    <html lang={lang} className="h-full antialiased" suppressHydrationWarning>
      <body className="flex min-h-full flex-col">
        <script dangerouslySetInnerHTML={{ __html: LIGHT_SCRIPT }} />
        <InstallListener />
        <OfflinePage />
        <TextProvider lang={lang}><Shell>{children}</Shell></TextProvider>
      </body>
    </html>
  );
}
