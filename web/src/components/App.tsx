"use client";
import { useCallback, useEffect, useState } from "react";
import { useConnection, useWallet } from "@solana/wallet-adapter-react";
import { WalletMultiButton } from "@solana/wallet-adapter-react-ui";
import { LAMPORTS_PER_SOL } from "@solana/web3.js";
import { WalletProviders } from "./WalletProviders";
import { PayReceiversPanel } from "./PayReceiversPanel";
import { CreditsPanel } from "./CreditsPanel";
import { TxStatus, useTx } from "./TxStatus";
import { shortAddr } from "@/lib/format";
import { CLUSTER, CREDITS_PROGRAM_ID, PAY_RECEIVERS_PROGRAM_ID, RPC_URL, explorerAddress } from "@/lib/config";

/** Slow-drifting blobs + faint grid behind everything (same as Universal Pay's landing). */
function AuroraBackground() {
  return (
    <div className="pointer-events-none fixed inset-0 -z-10 overflow-hidden" aria-hidden>
      <div className="aurora-grid absolute inset-0" />
      <div
        className="aurora-blob-a absolute -left-24 top-0 h-[36rem] w-[36rem] rounded-full opacity-40 blur-3xl"
        style={{ background: "radial-gradient(circle, rgba(99,102,241,0.35), transparent 65%)" }}
      />
      <div
        className="aurora-blob-b absolute right-0 top-1/3 h-[30rem] w-[30rem] rounded-full opacity-30 blur-3xl"
        style={{ background: "radial-gradient(circle, rgba(139,92,246,0.3), transparent 65%)" }}
      />
    </div>
  );
}

function Header() {
  return (
    <header className="sticky top-0 z-30 border-b border-zinc-900/10 bg-white/60 backdrop-blur">
      <div className="mx-auto flex w-full max-w-5xl items-center gap-3 px-5 py-3">
        <div className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-gradient-to-br from-indigo-500 to-violet-600 text-base font-bold text-white shadow-lg shadow-indigo-900/30">
          S
        </div>
        <span className="font-display text-xl font-semibold tracking-tight text-zinc-900">
          Solana<span className="text-indigo-600">Spender</span>
        </span>
        <span className="hidden rounded-full border border-indigo-400/40 bg-indigo-500/10 px-3 py-1 text-xs font-medium text-indigo-700 sm:inline-flex">
          Anchor · {CLUSTER}
        </span>
        <div className="ml-auto">
          <WalletMultiButton />
        </div>
      </div>
    </header>
  );
}

function Hero() {
  return (
    <section className="rise-in mx-auto max-w-2xl pt-4 text-center">
      <p className="text-[11px] font-medium uppercase tracking-[0.25em] text-indigo-600/80">
        Solana Devnet December · Encode Club bootcamp
      </p>
      <h1 className="mt-3 font-display text-4xl font-semibold leading-[1.1] tracking-tight text-zinc-900 sm:text-5xl">
        Pay many people.{" "}
        <span className="block bg-gradient-to-r from-indigo-600 to-violet-600 bg-clip-text italic text-transparent">
          One transaction.
        </span>
      </h1>
      <p className="mx-auto mt-4 max-w-lg text-sm leading-relaxed text-zinc-600">
        You are the spender. Pay up to 10 receivers in SOL in a single all-or-nothing transaction, and buy credits
        with devnet USDC. Connect Phantom or Backpack on devnet to start.
      </p>
    </section>
  );
}

function BalanceCard({ lamports, onRefresh }: { lamports: number | null; onRefresh: () => void }) {
  const { publicKey, disconnect } = useWallet();
  const addr = publicKey?.toBase58();
  return (
    <section className="rise-in relative overflow-hidden rounded-3xl bg-gradient-to-br from-indigo-600 via-indigo-600 to-violet-600 p-5 text-white shadow-xl shadow-indigo-300/50">
      <div className="absolute -right-8 -top-10 h-32 w-32 rounded-full bg-white/10 blur-2xl" />
      <div className="relative flex items-start justify-between">
        <div>
          <p className="text-xs uppercase tracking-wide text-indigo-200">Spender balance</p>
          <p className="mt-1 text-4xl font-bold">
            {!publicKey ? "—" : lamports === null ? "…" : (lamports / LAMPORTS_PER_SOL).toLocaleString(undefined, { maximumFractionDigits: 4 })}
            <span className="ml-2 text-lg font-semibold text-indigo-200">SOL</span>
          </p>
        </div>
        {publicKey && (
          <button onClick={onRefresh} className="rounded-lg bg-white/15 px-2 py-1 text-xs hover:bg-white/25">
            ↻ Refresh
          </button>
        )}
      </div>
      <div className="relative mt-5 flex items-center justify-between gap-2 text-xs text-indigo-100">
        {addr ? (
          <>
            <a href={explorerAddress(addr)} target="_blank" rel="noreferrer" title={addr} className="font-mono hover:text-white">
              {shortAddr(addr)} ↗
            </a>
            <button onClick={() => disconnect()} className="underline hover:text-white">
              Disconnect
            </button>
          </>
        ) : (
          <span>Connect a wallet to see your balance.</span>
        )}
      </div>
      <p className="relative mt-2 text-[11px] text-indigo-200/80">
        Devnet SOL only. Switch your wallet to Devnet first (Phantom: Settings → Developer Settings → Testnet Mode).
      </p>
    </section>
  );
}

function ActionButton({
  icon,
  label,
  onClick,
  href,
  disabled,
}: {
  icon: string;
  label: string;
  onClick?: () => void;
  href?: string;
  disabled?: boolean;
}) {
  const inner = (
    <>
      <span className="grid h-8 w-8 place-items-center rounded-full bg-indigo-600/20 text-base text-indigo-600">{icon}</span>
      <span className="text-[11px] font-medium">{label}</span>
    </>
  );
  const c =
    "flex flex-col items-center gap-1.5 rounded-2xl border border-zinc-900/10 bg-white/70 py-3 text-zinc-700 transition hover:border-zinc-900/20 hover:bg-white disabled:opacity-40";
  return href ? (
    <a className={c} href={href} target="_blank" rel="noreferrer">
      {inner}
    </a>
  ) : (
    <button className={c} onClick={onClick} disabled={disabled}>
      {inner}
    </button>
  );
}

function UnderTheHood() {
  const row = (label: string, value: string, href?: string) => (
    <div className="flex items-center justify-between gap-3 text-xs">
      <span className="text-zinc-500">{label}</span>
      {href ? (
        <a href={href} target="_blank" rel="noreferrer" title={value} className="font-mono text-zinc-700 hover:text-indigo-600">
          {shortAddr(value)} ↗
        </a>
      ) : (
        <span className="truncate font-mono text-zinc-700">{value}</span>
      )}
    </div>
  );
  return (
    <section className="rise-in flex flex-col gap-2 rounded-3xl border border-zinc-900/10 bg-white/70 p-5">
      <h2 className="text-base font-medium text-zinc-900">Under the hood</h2>
      {row("pay_receivers program", PAY_RECEIVERS_PROGRAM_ID.toBase58(), explorerAddress(PAY_RECEIVERS_PROGRAM_ID.toBase58()))}
      {row("credits program", CREDITS_PROGRAM_ID.toBase58(), explorerAddress(CREDITS_PROGRAM_ID.toBase58()))}
      {row("Cluster", CLUSTER)}
      {row("RPC", RPC_URL.replace(/^https?:\/\//, ""))}
      <p className="text-[11px] text-zinc-400">
        Receivers ride along as remaining accounts; the program makes one System Program transfer per receiver.
      </p>
    </section>
  );
}

function Dapp() {
  const { connection } = useConnection();
  const { publicKey } = useWallet();
  const [lamports, setLamports] = useState<number | null>(null);
  const [refreshKey, setRefreshKey] = useState(0);
  const [copied, setCopied] = useState(false);
  const refresh = useCallback(() => setRefreshKey((k) => k + 1), []);
  const airdrop = useTx(refresh);

  useEffect(() => {
    if (!publicKey) return setLamports(null);
    connection.getBalance(publicKey).then(setLamports).catch(() => setLamports(null));
  }, [connection, publicKey, refreshKey]);

  return (
    <div className="relative flex-1">
      <AuroraBackground />
      <Header />
      <main className="mx-auto flex w-full max-w-md flex-col gap-6 px-5 pb-16 pt-8 lg:max-w-5xl">
        <Hero />
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-2 lg:items-start lg:gap-6">
          <div className="flex flex-col gap-5">
            <BalanceCard lamports={lamports} onRefresh={refresh} />
            <div className="grid grid-cols-4 gap-2">
              <ActionButton
                icon="+"
                label="Airdrop 1"
                disabled={!publicKey || airdrop.busy}
                onClick={() =>
                  publicKey &&
                  airdrop.run("Airdrop 1 SOL", async () => {
                    const sig = await connection.requestAirdrop(publicKey, LAMPORTS_PER_SOL);
                    await connection.confirmTransaction(sig, "confirmed");
                    return sig;
                  })
                }
              />
              <ActionButton icon="↓" label="Faucet" href="https://faucet.solana.com" />
              <ActionButton
                icon={copied ? "✓" : "⧉"}
                label={copied ? "Copied" : "Copy addr"}
                disabled={!publicKey}
                onClick={() => {
                  if (!publicKey) return;
                  navigator.clipboard?.writeText(publicKey.toBase58());
                  setCopied(true);
                  setTimeout(() => setCopied(false), 1500);
                }}
              />
              <ActionButton icon="↻" label="Refresh" onClick={refresh} />
            </div>
            <TxStatus status={airdrop.status} />
            <PayReceiversPanel lamports={lamports} onChange={refresh} />
          </div>
          <div className="flex flex-col gap-5">
            <CreditsPanel refreshKey={refreshKey} onChange={refresh} />
            <UnderTheHood />
          </div>
        </div>
        <footer className="mt-4 flex flex-col items-center gap-1 text-center text-[11px] text-zinc-400">
          <span>Anchor 0.32 · Solana {CLUSTER} · Phantom / Backpack via Wallet Standard</span>
          <a
            href="https://github.com/grahamaine/Solana-Devnet-December"
            target="_blank"
            rel="noreferrer"
            className="text-zinc-500 underline decoration-zinc-300 underline-offset-2 transition hover:text-indigo-600"
          >
            Source on GitHub
          </a>
        </footer>
      </main>
    </div>
  );
}

export default function App() {
  return (
    <WalletProviders>
      <Dapp />
    </WalletProviders>
  );
}
