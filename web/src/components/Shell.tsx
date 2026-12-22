"use client";
import type { ReactNode } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { SessionProvider, useSession } from "@/state/session";
import { DataProvider } from "@/state/data";
import { shortAddr } from "@/lib/format";

const NAV = [
  { href: "/", label: "Home", icon: "M3 11 12 4l9 7v9h-6v-6H9v6H3z" },
  { href: "/top-up", label: "Top up", icon: "M12 5v14M5 12h14" },
  { href: "/split", label: "Split a bill", icon: "M12 21v-8m0 0L5 5m7 8 7-8M5 10V5h5m9 5V5h-5" },
  { href: "/history", label: "History", icon: "M12 7v5l3 2M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0z" },
  { href: "/help", label: "Help", icon: "M9.5 9.5a2.5 2.5 0 1 1 3.5 2.3c-.7.3-1 .8-1 1.5v.5M12 17h.01M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0z" },
];

function Icon({ d }: { d: string }) {
  return (
    <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d={d} />
    </svg>
  );
}

function Backdrop({ art }: { art: boolean }) {
  return (
    <div className="pointer-events-none fixed inset-0 -z-10 overflow-hidden" aria-hidden>
      {art && <div className="solana-art absolute inset-0" />}
      <div className="aurora-grid absolute inset-0" />
      <div className="aurora-blob-a absolute -left-24 top-0 h-[36rem] w-[36rem] rounded-full opacity-40 blur-3xl" style={{ background: "radial-gradient(circle, rgba(99,102,241,0.35), transparent 65%)" }} />
      <div className="aurora-blob-b absolute right-0 top-1/3 h-[30rem] w-[30rem] rounded-full opacity-30 blur-3xl" style={{ background: "radial-gradient(circle, rgba(139,92,246,0.3), transparent 65%)" }} />
    </div>
  );
}

function Frame({ children }: { children: ReactNode }) {
  const path = usePathname();
  const { session } = useSession();
  return (
    <div className="relative flex flex-1 flex-col">
      <Backdrop art={path === "/advanced"} />
      <header className="sticky top-0 z-30 border-b border-[#1c2b32] bg-[#070d10]/80 backdrop-blur">
        <div className="mx-auto flex w-full max-w-5xl items-center gap-3 px-5 py-3">
          <Link href="/" className="flex items-center gap-3" aria-label="SolanaSpender home">
            <span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-gradient-to-br from-indigo-500 to-violet-600 text-base font-bold text-white shadow-lg shadow-indigo-900/30">S</span>
            <span className="font-display text-xl font-semibold tracking-tight text-white">Solana<span className="text-[#22d3ee]">Spender</span></span>
          </Link>
          <nav className="ml-4 hidden items-center gap-1 md:flex" aria-label="Main">
            {NAV.map((n) => (
              <Link key={n.href} href={n.href} aria-current={path === n.href ? "page" : undefined}
                className={`rounded-lg px-3 py-2 text-sm font-medium transition ${path === n.href ? "bg-[#14f1b2]/10 text-[#14f1b2]" : "text-[#aab7c0] hover:text-white"}`}>
                {n.label}
              </Link>
            ))}
          </nav>
          <div className="ml-auto">
            {session ? (
              <Link href="/account" className="flex max-w-40 items-center gap-2 rounded-xl border border-[#1c2b32] bg-[#0f1a1f] px-3 py-2 text-sm font-medium text-white transition hover:border-[#14f1b2]/45">
                <span className="h-2 w-2 shrink-0 rounded-full bg-emerald-400" aria-hidden />
                <span className="truncate">{session.kind === "email" ? session.label : shortAddr(session.address)}</span>
              </Link>
            ) : (
              <Link href="/#start" className="rounded-xl bg-gradient-to-r from-[#22d3ee] to-[#14f1b2] px-4 py-2 text-sm font-semibold text-black transition hover:brightness-110">Sign in</Link>
            )}
          </div>
        </div>
      </header>

      <main className={`mx-auto w-full flex-1 px-5 pb-10 pt-8 ${path === "/advanced" ? "max-w-5xl" : "max-w-xl"}`}>{children}</main>

      <footer className="mx-auto flex w-full max-w-5xl flex-col items-center gap-1.5 px-5 pb-28 text-center text-xs text-[#94a3ad] md:pb-8">
        <span>Test version: play money only, nothing here costs real money.</span>
        <span>Powered and rendered by <span className="text-[#d5dde2]">thee AGENCY Consults (UG) Limited</span> · Innovation Unleashed</span>
        <span className="flex gap-4">
          <Link href="/advanced" className="underline underline-offset-2 hover:text-[#14f1b2]">For crypto users</Link>
          <a href="https://github.com/grahamaine/Solana-Devnet-December" target="_blank" rel="noreferrer" className="underline underline-offset-2 hover:text-[#14f1b2]">Source code</a>
        </span>
      </footer>

      <nav className="fixed inset-x-0 bottom-0 z-30 border-t border-[#1c2b32] bg-[#070d10]/95 pb-[env(safe-area-inset-bottom)] backdrop-blur md:hidden" aria-label="Main">
        <div className="mx-auto grid max-w-md grid-cols-5">
          {NAV.map((n) => (
            <Link key={n.href} href={n.href} aria-current={path === n.href ? "page" : undefined}
              className={`flex min-h-14 flex-col items-center justify-center gap-1 text-[11px] font-medium ${path === n.href ? "text-[#14f1b2]" : "text-[#94a3ad]"}`}>
              <Icon d={n.icon} />
              {n.label}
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
