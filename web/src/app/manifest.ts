import type { MetadataRoute } from "next";

/** What phones and computers need to install the site as an app. */
export default function manifest(): MetadataRoute.Manifest {
  return {
    id: "/",
    name: "SolanaSpender",
    short_name: "SolanaSpender",
    description: "Top up and split a bill to the cent. A test app on Solana devnet.",
    start_url: "/",
    scope: "/",
    display: "standalone",
    background_color: "#02020c",
    theme_color: "#02020c",
    lang: "en",
    categories: ["finance"],
    icons: [
      { src: "/app-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
      { src: "/app-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
      { src: "/app-maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
    shortcuts: [
      { name: "Split a bill", url: "/split", icons: [{ src: "/app-192.png", sizes: "192x192" }] },
      { name: "Top up", url: "/top-up", icons: [{ src: "/app-192.png", sizes: "192x192" }] },
    ],
    screenshots: [
      { src: "/screenshots/phone.jpg", sizes: "780x1688", type: "image/jpeg", form_factor: "narrow", label: "SolanaSpender on a phone" },
      { src: "/screenshots/desktop.jpg", sizes: "1280x800", type: "image/jpeg", form_factor: "wide", label: "SolanaSpender on a computer" },
    ],
  };
}
