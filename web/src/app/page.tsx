"use client";
import dynamic from "next/dynamic";

// Wallets only exist in the browser, so the dapp renders client-side only.
const App = dynamic(() => import("@/components/App"), {
  ssr: false,
  loading: () => <p className="mx-auto mt-24 text-sm text-zinc-500">Loading…</p>,
});

export default function Home() {
  return <App />;
}
