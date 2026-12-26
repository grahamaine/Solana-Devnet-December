// Mobile money in and out, shared by the pages and the server. MTN's test system only.

/** Uganda shillings for one US dollar, checked 25 Dec 2026. Fixed while this is a test. */
export const UGX_PER_USDC = 4_327n;
export const MIN_UGX = 5_000;
/** Small on purpose: the test dollars come out of a small pot. */
export const MAX_UGX = 10_000;
export const UGX_PACKS = [5_000, 10_000];

export const ugx = (n: number) => `UGX ${n.toLocaleString("en-US")}`;

/** Rounded down, so we never hand out more than was paid. */
export const ugxToUsdc = (amount: number, usdcDecimals: number) => (BigInt(amount) * 10n ** BigInt(usdcDecimals)) / UGX_PER_USDC;

export const validUgx = (n: unknown): n is number => Number.isInteger(n) && (n as number) >= MIN_UGX && (n as number) <= MAX_UGX;

/** MTN's published test numbers: each one always gives the same answer (failed, rejected, timed out, paid, pending). */
const MTN_TEST_NUMBER = /^(4673312345[0-4]|56733123453)$/;

/** Where money can be sent. MTN has no mobile money in Kenya or Tanzania, so those need another provider. */
export const COUNTRIES = {
  RW: { name: "Rwanda", currency: "RWF", dial: "250", perUsdc: 1_479n, mobile: /^7[89]\d{7}$/, example: "0788 123 456" },
  UG: { name: "Uganda", currency: "UGX", dial: "256", perUsdc: UGX_PER_USDC, mobile: /^7\d{8}$/, example: "0772 123 456" },
} as const;
export type Country = keyof typeof COUNTRIES;
export const isCountry = (c: unknown): c is Country => typeof c === "string" && Object.hasOwn(COUNTRIES, c);

/** "0772 123 456", "+256772123456" and "772123456" are the same phone. Returns 2567XXXXXXXX, or null. */
export function normalizePhone(input: unknown, country: Country = "UG"): string | null {
  const { dial, mobile } = COUNTRIES[country];
  const digits = String(input ?? "").replace(/[\s()+-]/g, "");
  if (MTN_TEST_NUMBER.test(digits)) return digits;
  const national = digits.startsWith(dial) ? digits.slice(dial.length) : digits.startsWith("0") ? digits.slice(1) : digits;
  return mobile.test(national) ? dial + national : null;
}

/** Whole dollars someone can send. */
export const SEND_PACKS = [1, 2];
/** What arrives, in whole francs or shillings, rounded down. */
export const arrives = (dollars: number, country: Country) => dollars * Number(COUNTRIES[country].perUsdc);
export const local = (n: number, country: Country) => `${COUNTRIES[country].currency} ${n.toLocaleString("en-US")}`;
