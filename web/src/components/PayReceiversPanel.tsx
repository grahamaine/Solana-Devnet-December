"use client";
import { useState } from "react";
import { PublicKey, SystemProgram, type AccountMeta } from "@solana/web3.js";
import { usePrograms } from "@/lib/programs";
import { PAY_RECEIVERS_PROGRAM_ID } from "@/lib/config";
import { formatUnits, parseUnits, toBN } from "@/lib/format";
import { ProgramCheck } from "./ProgramCheck";
import { TxStatus, useTx } from "./TxStatus";

const MAX_RECEIVERS = 10; // same as MAX_RECEIVERS in programs/pay_receivers/src/lib.rs
const SOL_DECIMALS = 9;
// A brand-new wallet must receive at least the rent-exempt minimum, or the transfer fails.
const NEW_ACCOUNT_MIN = "0.00089088";

type Row = { address: string; sol: string };

/** Validates the receiver rows. Returns either the parsed list or an error to show. */
function parseRows(rows: Row[], spender?: PublicKey): { receivers: PublicKey[]; amounts: bigint[] } | { error: string } {
  const receivers: PublicKey[] = [];
  const amounts: bigint[] = [];
  for (const [i, r] of rows.entries()) {
    let pk: PublicKey;
    try {
      pk = new PublicKey(r.address.trim());
    } catch {
      return { error: `Receiver ${i + 1}: not a valid Solana address` };
    }
    if (spender && pk.equals(spender)) return { error: `Receiver ${i + 1}: you can't pay yourself` };
    const lamports = parseUnits(r.sol, SOL_DECIMALS);
    if (lamports === null || lamports === 0n) return { error: `Receiver ${i + 1}: enter an amount above 0` };
    receivers.push(pk);
    amounts.push(lamports);
  }
  return { receivers, amounts };
}

export function PayReceiversPanel({ onChange }: { onChange: () => void }) {
  const { payReceivers, wallet } = usePrograms();
  const [rows, setRows] = useState<Row[]>([{ address: "", sol: "0.01" }]);
  const pay = useTx(onChange);

  const parsed = parseRows(rows, wallet?.publicKey);
  const total = "error" in parsed ? null : parsed.amounts.reduce((a, b) => a + b, 0n);

  const setRow = (i: number, patch: Partial<Row>) =>
    setRows((rs) => rs.map((r, j) => (j === i ? { ...r, ...patch } : r)));

  const send = () =>
    pay.run("Pay receivers", async () => {
      if (!wallet || "error" in parsed) return;
      const remaining: AccountMeta[] = parsed.receivers.map((pubkey) => ({ pubkey, isWritable: true, isSigner: false }));
      return payReceivers.methods
        .pay(parsed.amounts.map(toBN))
        .accountsPartial({ spender: wallet.publicKey, systemProgram: SystemProgram.programId })
        .remainingAccounts(remaining)
        .rpc();
    });

  return (
    <section className="card">
      <h2>Pay receivers</h2>
      <p className="muted">
        You are the spender. One transaction pays up to {MAX_RECEIVERS} wallets in SOL. It is all or nothing: if the
        total is more than you have, nobody gets paid. A brand-new wallet needs at least {NEW_ACCOUNT_MIN} SOL.
      </p>
      <ProgramCheck programId={PAY_RECEIVERS_PROGRAM_ID} name="pay_receivers" />

      <div className="receivers">
        {rows.map((r, i) => (
          <div className="row" key={i}>
            <input
              className="grow mono"
              placeholder="Receiver address"
              value={r.address}
              onChange={(e) => setRow(i, { address: e.target.value })}
            />
            <input className="amount" inputMode="decimal" value={r.sol} onChange={(e) => setRow(i, { sol: e.target.value })} />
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
        <button disabled={!wallet || "error" in parsed || pay.busy} onClick={send}>
          Pay receivers
        </button>
      </div>
      <TxStatus status={pay.status} />
    </section>
  );
}
