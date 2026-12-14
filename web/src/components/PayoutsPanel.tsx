"use client";
import { useEffect, useState } from "react";
import { useConnection } from "@solana/wallet-adapter-react";
import { PublicKey, SystemProgram, type AccountMeta } from "@solana/web3.js";
import { usePrograms, findVault } from "@/lib/programs";
import { PAYOUTS_PROGRAM_ID, explorerAddress } from "@/lib/config";
import { formatUnits, parseUnits, shortAddr, toBN } from "@/lib/format";
import { ProgramCheck } from "./ProgramCheck";
import { TxStatus, useTx } from "./TxStatus";

const MAX_RECEIVERS = 10; // same as MAX_RECEIVERS in programs/payouts/src/lib.rs
const SOL_DECIMALS = 9;

type Row = { address: string; sol: string };

type VaultView = {
  address: PublicKey;
  lamports: number;
  spendable: number;
  totalDeposited: bigint;
  totalPaidOut: bigint;
} | null;

/** Validates the receiver rows. Returns either the parsed list or an error to show. */
function parseRows(rows: Row[]): { receivers: PublicKey[]; amounts: bigint[] } | { error: string } {
  const receivers: PublicKey[] = [];
  const amounts: bigint[] = [];
  for (const [i, r] of rows.entries()) {
    let pk: PublicKey;
    try {
      pk = new PublicKey(r.address.trim());
    } catch {
      return { error: `Receiver ${i + 1}: not a valid Solana address` };
    }
    const lamports = parseUnits(r.sol, SOL_DECIMALS);
    if (lamports === null || lamports === 0n) return { error: `Receiver ${i + 1}: enter an amount above 0` };
    receivers.push(pk);
    amounts.push(lamports);
  }
  return { receivers, amounts };
}

export function PayoutsPanel({ refreshKey, onChange }: { refreshKey: number; onChange: () => void }) {
  const { connection } = useConnection();
  const { payouts, wallet } = usePrograms();
  const [rows, setRows] = useState<Row[]>([{ address: "", sol: "0.01" }]);
  const [vault, setVault] = useState<VaultView>(null);
  const [depositSol, setDepositSol] = useState("0.1");
  const [depositOwner, setDepositOwner] = useState("");
  const pay = useTx(onChange);
  const vaultTx = useTx(onChange);

  // Load the connected wallet's vault PDA (if it exists).
  useEffect(() => {
    if (!wallet) return setVault(null);
    const address = findVault(wallet.publicKey);
    (async () => {
      const [acc, info] = await Promise.all([
        payouts.account.vault.fetchNullable(address),
        connection.getAccountInfo(address),
      ]);
      if (!acc || !info) return setVault(null);
      const rent = await connection.getMinimumBalanceForRentExemption(info.data.length);
      setVault({
        address,
        lamports: info.lamports,
        spendable: Math.max(0, info.lamports - rent),
        totalDeposited: BigInt(acc.totalDeposited.toString()),
        totalPaidOut: BigInt(acc.totalPaidOut.toString()),
      });
    })().catch(() => setVault(null));
  }, [wallet, payouts, connection, refreshKey]);

  const parsed = parseRows(rows);
  const total = "error" in parsed ? null : parsed.amounts.reduce((a, b) => a + b, 0n);
  const remaining: AccountMeta[] =
    "error" in parsed ? [] : parsed.receivers.map((pubkey) => ({ pubkey, isWritable: true, isSigner: false }));

  const setRow = (i: number, patch: Partial<Row>) =>
    setRows((rs) => rs.map((r, j) => (j === i ? { ...r, ...patch } : r)));

  const payFromWallet = () =>
    pay.run("Pay receivers from wallet", async () => {
      if (!wallet || "error" in parsed) return;
      return payouts.methods
        .payReceivers(parsed.amounts.map(toBN))
        .accountsPartial({ spender: wallet.publicKey, systemProgram: SystemProgram.programId })
        .remainingAccounts(remaining)
        .rpc();
    });

  const payFromVault = () =>
    pay.run("Pay receivers from vault", async () => {
      if (!wallet || "error" in parsed) return;
      return payouts.methods
        .payout(parsed.amounts.map(toBN))
        .accountsPartial({ owner: wallet.publicKey, vault: findVault(wallet.publicKey) })
        .remainingAccounts(remaining)
        .rpc();
    });

  return (
    <>
      <section className="card">
        <h2>Pay receivers</h2>
        <p className="muted">
          One transaction pays up to {MAX_RECEIVERS} wallets. It is all or nothing: if the total is more than you
          have, nobody gets paid.
        </p>
        <ProgramCheck programId={PAYOUTS_PROGRAM_ID} name="payouts" />

        <div className="receivers">
          {rows.map((r, i) => (
            <div className="row" key={i}>
              <input
                className="grow mono"
                placeholder="Receiver address"
                value={r.address}
                onChange={(e) => setRow(i, { address: e.target.value })}
              />
              <input
                className="amount"
                inputMode="decimal"
                value={r.sol}
                onChange={(e) => setRow(i, { sol: e.target.value })}
              />
              <span className="muted">SOL</span>
              <button
                className="icon"
                title="Remove"
                disabled={rows.length === 1}
                onClick={() => setRows((rs) => rs.filter((_, j) => j !== i))}
              >
                ✕
              </button>
            </div>
          ))}
        </div>

        <div className="row spread">
          <button
            className="secondary"
            disabled={rows.length >= MAX_RECEIVERS}
            onClick={() => setRows((rs) => [...rs, { address: "", sol: "0.01" }])}
          >
            + Add receiver
          </button>
          <span>
            Total: <strong>{total === null ? "–" : `${formatUnits(total, SOL_DECIMALS)} SOL`}</strong>
          </span>
        </div>
        {"error" in parsed && rows.some((r) => r.address) && <p className="status error">{parsed.error}</p>}

        <div className="row">
          <button disabled={!wallet || "error" in parsed || pay.busy} onClick={payFromWallet}>
            Pay from my wallet
          </button>
          <button
            className="secondary"
            disabled={!wallet || !vault || "error" in parsed || pay.busy}
            onClick={payFromVault}
            title={vault ? "" : "Open a vault first"}
          >
            Pay from my vault
          </button>
        </div>
        <TxStatus status={pay.status} />
      </section>

      <section className="card">
        <h2>My vault</h2>
        <p className="muted">
          A tip jar owned by the program at the PDA <code>[&quot;vault&quot;, your wallet]</code>. Anyone can deposit;
          only you can pay out or close it. The rent deposit always stays behind.
        </p>

        {!wallet ? (
          <p>Connect a wallet to see your vault.</p>
        ) : vault ? (
          <div className="stats">
            <div>
              <span className="muted">Address</span>
              <a href={explorerAddress(vault.address.toBase58())} target="_blank" rel="noreferrer">
                {shortAddr(vault.address.toBase58())}
              </a>
            </div>
            <div>
              <span className="muted">Spendable</span>
              <strong>{formatUnits(BigInt(vault.spendable), SOL_DECIMALS)} SOL</strong>
            </div>
            <div>
              <span className="muted">Deposited (all time)</span>
              {formatUnits(vault.totalDeposited, SOL_DECIMALS)} SOL
            </div>
            <div>
              <span className="muted">Paid out (all time)</span>
              {formatUnits(vault.totalPaidOut, SOL_DECIMALS)} SOL
            </div>
          </div>
        ) : (
          <button
            disabled={vaultTx.busy}
            onClick={() =>
              vaultTx.run("Open vault", () =>
                payouts.methods.openVault().accountsPartial({ owner: wallet.publicKey }).rpc()
              )
            }
          >
            Open my vault
          </button>
        )}

        {wallet && (
          <>
            <h3>Deposit</h3>
            <div className="row">
              <input
                className="grow mono"
                placeholder="Vault owner (leave empty for your own vault)"
                value={depositOwner}
                onChange={(e) => setDepositOwner(e.target.value)}
              />
              <input
                className="amount"
                inputMode="decimal"
                value={depositSol}
                onChange={(e) => setDepositSol(e.target.value)}
              />
              <span className="muted">SOL</span>
              <button
                disabled={vaultTx.busy}
                onClick={() =>
                  vaultTx.run("Deposit", async () => {
                    const lamports = parseUnits(depositSol, SOL_DECIMALS);
                    if (!lamports) throw new Error("Enter an amount above 0");
                    let owner = wallet.publicKey;
                    if (depositOwner.trim()) {
                      try {
                        owner = new PublicKey(depositOwner.trim());
                      } catch {
                        throw new Error("Vault owner is not a valid address");
                      }
                    }
                    return payouts.methods
                      .deposit(toBN(lamports))
                      .accountsPartial({ depositor: wallet.publicKey, vault: findVault(owner) })
                      .rpc();
                  })
                }
              >
                Deposit
              </button>
            </div>
            {vault && (
              <button
                className="danger"
                disabled={vaultTx.busy}
                onClick={() =>
                  vaultTx.run("Close vault", () =>
                    payouts.methods
                      .closeVault()
                      .accountsPartial({ owner: wallet.publicKey, vault: vault.address })
                      .rpc()
                  )
                }
              >
                Close vault (everything returns to you)
              </button>
            )}
          </>
        )}
        <TxStatus status={vaultTx.status} />
      </section>
    </>
  );
}
