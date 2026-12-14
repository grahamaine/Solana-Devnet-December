"use client";
import { useState } from "react";
import { PublicKey, SystemProgram, type AccountMeta } from "@solana/web3.js";
import { usePrograms } from "@/lib/programs";
import { PAY_RECEIVERS_PROGRAM_ID } from "@/lib/config";
import { formatUnits, parseUnits, toBN } from "@/lib/format";
import { ProgramCheck } from "./ProgramCheck";
import { TxStatus, useTx } from "./TxStatus";
import { AmountInput, Card, cls } from "./ui";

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

export function PayReceiversPanel({ lamports, onChange }: { lamports: number | null; onChange: () => void }) {
  const { payReceivers, wallet } = usePrograms();
  const [rows, setRows] = useState<Row[]>([{ address: "", sol: "" }]);
  const [splitTotal, setSplitTotal] = useState("");
  const pay = useTx(() => {
    setRows([{ address: "", sol: "" }]);
    setSplitTotal("");
    onChange();
  });

  const parsed = parseRows(rows, wallet?.publicKey);
  const total = "error" in parsed ? null : parsed.amounts.reduce((a, b) => a + b, 0n);
  const insufficient = total !== null && lamports !== null && total > BigInt(lamports);
  const isSplit = rows.length > 1;

  const setRow = (i: number, patch: Partial<Row>) =>
    setRows((rs) => rs.map((r, j) => (j === i ? { ...r, ...patch } : r)));

  /** Divide a total evenly in lamports; any remainder goes to the first receivers. */
  const splitEvenly = () => {
    const t = parseUnits(splitTotal, SOL_DECIMALS);
    if (!t) return;
    const n = BigInt(rows.length);
    const base = t / n;
    const rem = t % n;
    setRows((rs) => rs.map((r, i) => ({ ...r, sol: formatUnits(base + (BigInt(i) < rem ? 1n : 0n), SOL_DECIMALS) })));
  };

  const send = () =>
    pay.run(isSplit ? `Pay ${rows.length} receivers` : "Pay receiver", async () => {
      if (!wallet || "error" in parsed) return;
      const remaining: AccountMeta[] = parsed.receivers.map((pubkey) => ({ pubkey, isWritable: true, isSigner: false }));
      return payReceivers.methods
        .pay(parsed.amounts.map(toBN))
        .accountsPartial({ spender: wallet.publicKey, systemProgram: SystemProgram.programId })
        .remainingAccounts(remaining)
        .rpc();
    });

  const showError = "error" in parsed && rows.some((r) => r.address || r.sol);

  return (
    <Card
      title={isSplit ? "Split a payment" : "Pay a receiver"}
      right={<span className="text-xs text-[#7d8c96]">{rows.length}/{MAX_RECEIVERS} receivers</span>}
    >
      {isSplit && (
        <div className="flex items-center gap-2 rounded-xl border border-[#22d3ee]/30 bg-[#22d3ee]/10 px-3 py-2">
          <span className="text-xs text-[#22d3ee]">Total to split</span>
          <input
            value={splitTotal}
            onChange={(e) => setSplitTotal(e.target.value)}
            inputMode="decimal"
            placeholder="0.00"
            className="min-w-0 flex-1 bg-transparent text-right text-sm font-semibold text-white outline-none"
          />
          <span className="text-xs text-[#7d8c96]">SOL</span>
          <button onClick={splitEvenly} className="rounded-lg bg-gradient-to-r from-[#22d3ee] to-[#14f1b2] px-2.5 py-1 text-xs font-semibold text-black hover:brightness-110">
            Split evenly
          </button>
        </div>
      )}

      <div className="receivers flex flex-col gap-2">
        {rows.map((r, i) => (
          <div key={i} className="flex items-center gap-2">
            <input
              value={r.address}
              onChange={(e) => setRow(i, { address: e.target.value })}
              placeholder="Receiver address"
              className={`${cls.input} flex-1 font-mono text-xs`}
            />
            <AmountInput value={r.sol} onChange={(v) => setRow(i, { sol: v })} unit="SOL" width="w-16 sm:w-24" />
            {rows.length > 1 && (
              <button
                onClick={() => setRows((rs) => rs.filter((_, j) => j !== i))}
                className="text-[#7d8c96] hover:text-red-400"
                aria-label="Remove receiver"
              >
                ✕
              </button>
            )}
          </div>
        ))}
      </div>

      <div className="flex items-center justify-between gap-2">
        <button
          className={cls.link}
          disabled={rows.length >= MAX_RECEIVERS}
          onClick={() => setRows((rs) => [...rs, { address: "", sol: "" }])}
        >
          + Add receiver
        </button>
        <span className="text-sm text-[#aab7c0]">
          Total <strong className="text-white">{total === null ? "–" : `${formatUnits(total, SOL_DECIMALS)} SOL`}</strong>
        </span>
      </div>

      {showError && <p className="text-sm text-red-400">{(parsed as { error: string }).error}</p>}
      {insufficient && (
        <p className="rounded-xl border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-xs text-amber-300">
          That&apos;s more than your balance. Use Airdrop or the faucet above to top up.
        </p>
      )}

      <button className={cls.primary} disabled={!wallet || "error" in parsed || pay.busy || insufficient} onClick={send}>
        {!wallet ? "Connect a wallet to pay" : isSplit ? `Pay ${rows.length} receivers` : "Pay receiver"}
      </button>
      <TxStatus status={pay.status} />

      <p className="text-[11px] leading-relaxed text-[#5f6e78]">
        All or nothing: if the total is more than you have, nobody gets paid. A brand-new wallet needs at least{" "}
        {NEW_ACCOUNT_MIN} SOL.
      </p>
      <ProgramCheck programId={PAY_RECEIVERS_PROGRAM_ID} name="pay_receivers" />
    </Card>
  );
}
