import { BN } from "@coral-xyz/anchor";

/** "1.5" with 6 decimals -> 1500000n. Rejects bad input instead of rounding silently. */
export function parseUnits(input: string, decimals: number): bigint | null {
  const s = input.trim();
  if (!/^\d*(\.\d*)?$/.test(s) || s === "" || s === ".") return null;
  const [whole, frac = ""] = s.split(".");
  if (frac.length > decimals) return null;
  return BigInt(whole || "0") * 10n ** BigInt(decimals) + BigInt(frac.padEnd(decimals, "0") || "0");
}

/** 1500000n with 6 decimals -> "1.5" */
export function formatUnits(value: bigint | BN | number, decimals: number): string {
  const v = BigInt(value.toString());
  const neg = v < 0n;
  const abs = neg ? -v : v;
  const base = 10n ** BigInt(decimals);
  const whole = abs / base;
  const frac = (abs % base).toString().padStart(decimals, "0").replace(/0+$/, "");
  return (neg ? "-" : "") + whole.toString() + (frac ? "." + frac : "");
}

export const toBN = (v: bigint) => new BN(v.toString());

export const shortAddr = (a: string) => `${a.slice(0, 4)}…${a.slice(-4)}`;

/** Pulls the most useful message out of an Anchor / wallet / RPC error. */
export function errorMessage(e: unknown): string {
  const err = e as any;
  if (err?.error?.errorMessage) return `${err.error.errorMessage} (${err.error.errorCode?.code ?? "program error"})`;
  if (err?.message?.includes("User rejected")) return "You rejected the request in your wallet.";
  const logs: string[] | undefined = err?.logs ?? err?.transactionLogs;
  const programMsg = logs?.find((l) => l.includes("Error Message:"));
  if (programMsg) return programMsg.split("Error Message:")[1].trim();
  if (err?.message?.includes("Attempt to debit an account but found no record of a prior credit"))
    return "This wallet has no devnet SOL yet. Use the airdrop button first.";
  return err?.message ?? String(e);
}
