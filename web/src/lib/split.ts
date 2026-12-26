// The thing a credit pays for: split a bill fairly, to the cent. Swap this for your own paid feature.
export type SplitRequest = { totalCents: number; tipPercent: number; people: string[] };
export type SplitResult = { totalCents: number; tipCents: number; shares: { name: string; cents: number }[] };

/** "Amina, Ben" typed into one box means two people, not one person with a long name. */
export const namesFrom = (boxes: string[]) => boxes.flatMap((b) => b.split(",")).map((n) => n.trim()).filter(Boolean);

/** Cleans and checks user input. Runs in the browser before paying and again on the server. */
export function normalizeSplit(input: unknown): SplitRequest | { problem: string } {
  const r = (input ?? {}) as Partial<SplitRequest>;
  const people = Array.isArray(r.people) ? r.people.map((p) => String(p).trim()).filter(Boolean) : [];
  if (!Number.isSafeInteger(r.totalCents) || r.totalCents! <= 0 || r.totalCents! > 100_000_000)
    return { problem: "Enter the bill total" };
  if (!Number.isInteger(r.tipPercent) || r.tipPercent! < 0 || r.tipPercent! > 100) return { problem: "Tip must be 0 to 100%" };
  if (people.length < 2) return { problem: "Add at least two people" };
  if (people.length > 20) return { problem: "Up to 20 people" };
  if (people.some((p) => p.length > 30)) return { problem: "Keep names under 30 letters" };
  return { totalCents: r.totalCents!, tipPercent: r.tipPercent!, people };
}

/**
 * The payment carries this fingerprint in its 32-byte memo, so one payment unlocks exactly one
 * request. Sending the same payment again only returns the same answer: nothing extra to steal.
 */
export async function splitFingerprint(r: SplitRequest): Promise<Uint8Array> {
  const canonical = JSON.stringify(["split-v1", r.totalCents, r.tipPercent, r.people]);
  return new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(canonical)));
}

export function splitBill(r: SplitRequest): SplitResult {
  const tipCents = Math.round((r.totalCents * r.tipPercent) / 100);
  const totalCents = r.totalCents + tipCents;
  const base = Math.floor(totalCents / r.people.length);
  const extra = totalCents % r.people.length; // the first few people cover the odd cents
  return { totalCents, tipCents, shares: r.people.map((name, i) => ({ name, cents: base + (i < extra ? 1 : 0) })) };
}
