/**
 * Same maths as `quote()` in programs/credits/src/instructions/buy_credits.rs,
 * so the UI can show exactly what the program will charge and mint.
 * Returns base units. The buyer is only charged for whole credit units.
 */
export function quote(
  usdcAmount: bigint,
  creditsPerUsdc: bigint,
  usdcDecimals: number,
  creditDecimals: number
): { credits: bigint; charged: bigint } {
  const usdcUnit = 10n ** BigInt(usdcDecimals);
  const creditUnit = 10n ** BigInt(creditDecimals);
  const rate = creditsPerUsdc * creditUnit; // credit base units per 1 USDC
  const credits = (usdcAmount * rate) / usdcUnit;
  if (credits === 0n) return { credits: 0n, charged: 0n };
  const charged = (credits * usdcUnit + rate - 1n) / rate;
  return { credits, charged };
}
