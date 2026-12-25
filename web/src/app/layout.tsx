import type { Metadata } from "next";
import "@fontsource-variable/geist";
import "@fontsource-variable/geist-mono";
import "@fontsource-variable/playfair-display";
import "@fontsource-variable/playfair-display/wght-italic.css";
import { Shell } from "@/components/Shell";
import "./globals.css";

const title = "SolanaSpender: split bills with simple credits";
const description = "Sign in with your email or a wallet, top up, and split a bill to the cent. A test app on Solana devnet.";

export const metadata: Metadata = {
  metadataBase: new URL("https://solana-devnet-december-spender.vercel.app"),
  title,
  description,
  openGraph: { title, description, siteName: "SolanaSpender", type: "website" },
  twitter: { card: "summary_large_image" },
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className="h-full antialiased">
      <body className="flex min-h-full flex-col">
        <Shell>{children}</Shell>
      </body>
    </html>
  );
}
