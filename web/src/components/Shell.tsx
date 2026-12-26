"use client";
import type { ReactNode } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { SessionProvider, useSession } from "@/state/session";
import { DataProvider } from "@/state/data";
import { shortAddr } from "@/lib/format";

/** `short` fits six tabs on a small phone. `also` keeps a tab lit on the pages it leads to. */
const NAV: { href: string; label: string; short?: string; icon: string; also?: string[] }[] = [
  { href: "/", label: "Home", icon: "M3 11 12 4l9 7v9h-6v-6H9v6H3z" },
  { href: "/top-up", label: "Top up", icon: "M12 5v14M5 12h14" },
  { href: "/pay", label: "Pay", icon: "M21 3 10 14M21 3l-7 18-4-7-7-4z", also: ["/pay-workers", "/send", "/bills"] },
  { href: "/split", label: "Split a bill", short: "Split", icon: "M12 21v-8m0 0L5 5m7 8 7-8M5 10V5h5m9 5V5h-5" },
  { href: "/history", label: "History", icon: "M12 7v5l3 2M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0z" },
  { href: "/help", label: "Help", icon: "M9.5 9.5a2.5 2.5 0 1 1 3.5 2.3c-.7.3-1 .8-1 1.5v.5M12 17h.01M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0z" },
];

const isAt = (n: (typeof NAV)[number], path: string) => path === n.href || !!n.also?.some((a) => path === a || path.startsWith(`${a}/`));

function Icon({ d }: { d: string }) {
  return (
    <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d={d} />
    </svg>
  );
}

function Backdrop() {
  return (
    <div className="pointer-events-none fixed inset-0 -z-10 overflow-hidden" aria-hidden>
      <div className="brand-art absolute inset-0" />
      <div className="aurora-grid absolute inset-0" />
      <div className="aurora-blob-a absolute -left-24 top-0 h-[36rem] w-[36rem] rounded-full opacity-40 blur-3xl" style={{ background: "radial-gradient(circle, rgba(168,60,255,0.3), transparent 65%)" }} />
      <div className="aurora-blob-b absolute right-0 top-1/3 h-[30rem] w-[30rem] rounded-full opacity-30 blur-3xl" style={{ background: "radial-gradient(circle, rgba(10,240,245,0.16), transparent 65%)" }} />
    </div>
  );
}

function Frame({ children }: { children: ReactNode }) {
  const path = usePathname();
  const { session } = useSession();
  return (
    <div className="relative flex flex-1 flex-col">
      <Backdrop />
      <header className="sticky top-0 z-30 border-b border-[#23264a] bg-[#02020c]/80 backdrop-blur">
        <div className="mx-auto flex w-full max-w-5xl items-center gap-3 px-5 py-3">
          <Link href="/" className="shrink-0" aria-label="SolanaSpender home">
            {/* Signed-in phones only have room for the bars next to the account button. */}
            {session && <img src="/mark.webp" alt="" width={476} height={245} className="h-7 w-auto sm:hidden" />}
            <img src="/logo.webp" alt="" width={960} height={120} className={`h-5 w-auto min-[360px]:h-6 sm:h-7 ${session ? "hidden sm:block" : ""}`} />
          </Link>
          <nav className="ml-4 hidden items-center gap-1 lg:flex" aria-label="Main">
            {NAV.map((n) => (
              <Link key={n.href} href={n.href} aria-current={path === n.href ? "page" : isAt(n, path) ? "true" : undefined}
                className={`whitespace-nowrap rounded-lg px-3 py-2 text-sm font-medium transition ${isAt(n, path) ? "bg-[#0af0f5]/10 text-[#0af0f5]" : "text-[#aab7c0] hover:text-white"}`}>
                {n.label}
              </Link>
            ))}
          </nav>
          <div className="ml-auto">
            {session ? (
              <Link href="/account" className="flex max-w-40 items-center gap-2 rounded-xl border border-[#23264a] bg-[#0b0c1e] px-3 py-2 text-sm font-medium text-white transition hover:border-[#0af0f5]/45">
                <span className="h-2 w-2 shrink-0 rounded-full bg-emerald-400" aria-hidden />
                <span className="truncate">{session.kind === "email" ? session.label : shortAddr(session.address)}</span>
              </Link>
            ) : (
              <Link href="/#start" className="whitespace-nowrap rounded-xl bg-gradient-to-r from-[#b56bff] to-[#0af0f5] px-4 py-2 text-sm font-semibold text-black transition hover:brightness-110">Sign in</Link>
            )}
          </div>
        </div>
      </header>

      <main className={`mx-auto w-full flex-1 px-5 pb-10 pt-8 ${path === "/advanced" ? "max-w-5xl" : "max-w-xl"}`}>{children}</main>

      <footer className="mx-auto flex w-full max-w-5xl flex-col items-center gap-1.5 px-5 pb-28 text-center text-xs text-[#94a3ad] lg:pb-8">
        <span>Test version: play money only, nothing here costs real money.</span>
        <span>Powered and rendered by <span className="text-[#d5dde2]">thee AGENCY Consults (UG) Limited</span> · Innovation Unleashed</span>
        <span className="flex flex-wrap justify-center gap-x-4 gap-y-1">
          <Link href="/docs" className="underline underline-offset-2 hover:text-[#0af0f5]">How it works</Link>
          <Link href="/help#install" className="underline underline-offset-2 hover:text-[#0af0f5]">Get the app</Link>
          <Link href="/advanced" className="underline underline-offset-2 hover:text-[#0af0f5]">For crypto users</Link>
          <a href="https://github.com/grahamaine/Solana-Devnet-December" target="_blank" rel="noreferrer" className="underline underline-offset-2 hover:text-[#0af0f5]">Source code</a>
        </span>
      </footer>

      <nav className="fixed inset-x-0 bottom-0 z-30 border-t border-[#23264a] bg-[#02020c]/95 pb-[env(safe-area-inset-bottom)] backdrop-blur lg:hidden" aria-label="Main">
        <div className="mx-auto grid max-w-md grid-cols-6">
          {NAV.map((n) => (
            <Link key={n.href} href={n.href} aria-current={path === n.href ? "page" : isAt(n, path) ? "true" : undefined}
              className={`flex min-h-14 flex-col items-center justify-center gap-1 text-[11px] font-medium ${isAt(n, path) ? "text-[#0af0f5]" : "text-[#94a3ad]"}`}>
              <Icon d={n.icon} />
              {n.short ?? n.label}
            </Link>
          ))}
        </div>
      </nav>
    </div>
  );
}

export function Shell({ children }: { children: ReactNode }) {
  return (
    <SessionProvider>
      <DataProvider>
        <Frame>{children}</Frame>
      </DataProvider>
    </SessionProvider>
  );
}
