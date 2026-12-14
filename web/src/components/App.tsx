"use client";
import { useCallback, useEffect, useState } from "react";
import { useConnection, useWallet } from "@solana/wallet-adapter-react";
import { WalletMultiButton } from "@solana/wallet-adapter-react-ui";
import { LAMPORTS_PER_SOL } from "@solana/web3.js";
import { WalletProviders } from "./WalletProviders";
import { PayoutsPanel } from "./PayoutsPanel";
import { CreditsPanel } from "./CreditsPanel";
import { TxStatus, useTx } from "./TxStatus";
import { formatUnits } from "@/lib/format";
import { CLUSTER, RPC_URL } from "@/lib/config";

type Tab = "payouts" | "credits";

function Dapp() {
  const { connection } = useConnection();
  const { publicKey } = useWallet();
  const [tab, setTab] = useState<Tab>("payouts");
  const [lamports, setLamports] = useState<number | null>(null);
  const [refreshKey, setRefreshKey] = useState(0);
  const refresh = useCallback(() => setRefreshKey((k) => k + 1), []);
  const airdrop = useTx(refresh);

  useEffect(() => {
    if (!publicKey) return setLamports(null);
    connection.getBalance(publicKey).then(setLamports).catch(() => setLamports(null));
  }, [connection, publicKey, refreshKey]);

  return (
    <div className="page">
      <header className="topbar">
        <div>
          <h1>Solana Devnet December</h1>
          <p className="muted">
            Spender pays receivers · USDC credits · <span className="badge">{CLUSTER}</span>
          </p>
        </div>
        <WalletMultiButton />
      </header>

      {publicKey ? (
        <section className="card wallet-strip">
          <div>
            <span className="muted">Balance</span>{" "}
            <strong>{lamports === null ? "…" : `${formatUnits(BigInt(lamports), 9)} SOL`}</strong>
          </div>
          <div className="row">
            <button
              className="secondary"
              disabled={airdrop.busy}
              onClick={() =>
                airdrop.run("Airdrop 1 SOL", async () => {
                  const sig = await connection.requestAirdrop(publicKey, LAMPORTS_PER_SOL);
                  await connection.confirmTransaction(sig, "confirmed");
                  return sig;
                })
              }
            >
              Airdrop 1 SOL
            </button>
            <a className="button secondary" href="https://faucet.solana.com" target="_blank" rel="noreferrer">
              Faucet
            </a>
            <button className="secondary" onClick={refresh}>
              Refresh
            </button>
          </div>
          <TxStatus status={airdrop.status} />
        </section>
      ) : (
        <section className="card">
          <p>
            Connect <strong>Phantom</strong> or <strong>Backpack</strong> to start. Switch the wallet to{" "}
            <strong>Devnet</strong> first (Phantom: Settings → Developer Settings → Testnet Mode).
          </p>
        </section>
      )}

      <nav className="tabs">
        <button className={tab === "payouts" ? "active" : ""} onClick={() => setTab("payouts")}>
          Pay receivers
        </button>
        <button className={tab === "credits" ? "active" : ""} onClick={() => setTab("credits")}>
          Credits
        </button>
      </nav>

      {tab === "payouts" ? <PayoutsPanel refreshKey={refreshKey} onChange={refresh} /> : null}
      {tab === "credits" ? <CreditsPanel refreshKey={refreshKey} onChange={refresh} /> : null}

      <footer className="muted small">RPC: {RPC_URL}</footer>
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
