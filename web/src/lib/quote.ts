/**
 * Same maths as `quote()` in programs/credits/src/instructions/buy_credits.rs,
 * so the page shows exactly what the program will charge. Base units, integers only.
 */
export function quote(usdcAmount: bigint, creditsPerUsdc: bigint, usdcDecimals: number, creditDecimals: number) {
  const usdcUnit = 10n ** BigInt(usdcDecimals);
  const rate = creditsPerUsdc * 10n ** BigInt(creditDecimals);
  const credits = (usdcAmount * rate) / usdcUnit;
  if (credits === 0n) return { credits: 0n, charged: 0n };
  return { credits, charged: (credits * usdcUnit + rate - 1n) / rate };
}
