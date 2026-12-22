/** "1.5" with 6 decimals -> 1500000n. Rejects bad input instead of rounding silently. */
export function parseUnits(input: string, decimals: number): bigint | null {
  const s = input.trim();
  if (!/^\d*(\.\d*)?$/.test(s) || s === "" || s === ".") return null;
  const [whole, frac = ""] = s.split(".");
  if (frac.length > decimals) return null;
  return BigInt(whole || "0") * 10n ** BigInt(decimals) + BigInt(frac.padEnd(decimals, "0") || "0");
}

/** 1500000n with 6 decimals -> "1.5" */
export function formatUnits(value: bigint, decimals: number): string {
  const abs = value < 0n ? -value : value;
  const base = 10n ** BigInt(decimals);
  const frac = (abs % base).toString().padStart(decimals, "0").replace(/0+$/, "");
  return (value < 0n ? "-" : "") + (abs / base).toString() + (decimals && frac ? "." + frac : "");
}

/** 1500000n -> "$1.50". Rounds down, so we never show more money than there is. */
export function usd(value: bigint, decimals = 6): string {
  const cents = value / 10n ** BigInt(decimals - 2);
  return `$${cents / 100n}.${(cents % 100n).toString().padStart(2, "0")}`;
}

export const shortAddr = (a: string) => `${a.slice(0, 4)}…${a.slice(-4)}`;
