// Paying a list of people in one go, shared by the page and the server. Amounts are whole Uganda shillings.
import { isAddress } from "@solana/kit";
import { UGX_PER_USDC, normalizePhone, ugx } from "./mobile-money";

export const MAX_PEOPLE = 20;
/** Each account takes room in the one transaction everyone is paid from. Phones don't. */
export const MAX_ACCOUNTS = 10;
export const MIN_PAY = 500;
export const MAX_PAY = 1_000_000;
const MAX_NOTE = 40;

/** Someone to pay: a phone (2567XXXXXXXX) or an account number here. Names never leave the device. */
export type Payee = { to: string; ugx: number };
export type PayList = { day: string; note: string; people: Payee[] };
export type PersonStatus = "waiting" | "paid" | "returned";

/** One line of the form, exactly as typed. */
export type Row = { name: string; to: string; amount: string };
export const emptyRow = (): Row => ({ name: "", to: "", amount: "" });
export const isBlank = (r: Row) => !r.name.trim() && !r.to.trim() && !r.amount.trim();

export const isPhone = (to: string) => /^\d{11,12}$/.test(to);

/** MTN's own numbers in Uganda. Its system can't pay an Airtel phone, so say so before any money moves. */
const MTN_UGANDA = /^2567[6-9]\d{7}$/;

function readTo(input: string): { to: string } | { problem: string } {
  const text = input.trim();
  if (!text) return { problem: "Add a phone or account number" };
  if (isAddress(text)) return { to: text };
  const phone = normalizePhone(text);
  if (!phone) return { problem: "Check this number. A phone looks like 0772 123 456" };
  if (phone.startsWith("256") && !MTN_UGANDA.test(phone)) return { problem: "Not an MTN number. Only MTN phones (076 to 079) can be paid for now" };
  return { to: phone };
}

const validPay = (n: unknown): n is number => Number.isInteger(n) && (n as number) >= MIN_PAY && (n as number) <= MAX_PAY;

/** "15,000", "15 000" and "15000/=" are the same money. Null when it isn't a whole number. */
export function readUgx(input: string): number | null {
  const s = input.replace(/ugx|shs?\.?|\/=|\/-/gi, "").trim();
  return /^(\d+|\d{1,3}([, ]\d{3})+)$/.test(s) ? Number(s.replace(/[, ]/g, "")) : null;
}

/** What's wrong with each line, in order (null = fine). The same person twice is a mistake, not two wages. */
export function rowProblems(rows: Row[], self: string): (string | null)[] {
  const seen = new Map<string, number>();
  return rows.map((r, i) => {
    const found = readTo(r.to);
    if ("problem" in found) return found.problem;
    if (found.to === self) return "That's your own account";
    const first = seen.get(found.to);
    if (first !== undefined) return `Same number as line ${first + 1}`;
    seen.set(found.to, i);
    const amount = readUgx(r.amount);
    if (amount === null) return "Enter the amount in shillings, like 15,000";
    if (!validPay(amount)) return `Pay between ${ugx(MIN_PAY)} and ${ugx(MAX_PAY)}`;
    return null;
  });
}

/** Only for lines without a problem. */
export const toPayee = (r: Row): Payee => ({ to: (readTo(r.to) as { to: string }).to, ugx: readUgx(r.amount)! });

const realDay = (d: unknown): d is string =>
  typeof d === "string" && /^20\d\d-\d\d-\d\d$/.test(d) && !Number.isNaN(Date.parse(d)) && new Date(d).toISOString().startsWith(d);

/** Checks a whole list. Runs in the browser before paying and again on the server. */
export function checkList(input: unknown, self: string): PayList | { problem: string } {
  const r = (input ?? {}) as Partial<PayList>;
  if (!realDay(r.day)) return { problem: "Choose the day you're paying for" };
  if (typeof r.note !== "string" || r.note.length > MAX_NOTE) return { problem: `Keep the note under ${MAX_NOTE} letters` };
  if (!Array.isArray(r.people) || !r.people.length) return { problem: "Add at least one person" };
  if (r.people.length > MAX_PEOPLE) return { problem: `Up to ${MAX_PEOPLE} people at a time` };
  const people: Payee[] = [];
  for (const p of r.people) {
    if (typeof p?.to !== "string" || !validPay(p.ugx)) return { problem: "Check the amounts" };
    const [problem] = rowProblems([{ name: "", to: p.to, amount: String(p.ugx) }], self);
    if (problem) return { problem };
    people.push(toPayee({ name: "", to: p.to, amount: String(p.ugx) }));
  }
  if (new Set(people.map((p) => p.to)).size !== people.length) return { problem: "Someone is on the list twice" };
  if (people.filter((p) => !isPhone(p.to)).length > MAX_ACCOUNTS) return { problem: `Up to ${MAX_ACCOUNTS} account numbers at a time. Phones don't count` };
  return { day: r.day, note: r.note.trim(), people };
}

/** The same people, amounts, day and note always give the same text, whatever order they were typed in. */
export const listIdentity = (user: string, l: PayList) =>
  JSON.stringify([user, l.day, l.note.toLowerCase(), String(UGX_PER_USDC), l.people.map((p) => [p.to, p.ugx]).sort((a, b) => (a[0] < b[0] ? -1 : 1))]);

/** What one person costs, in USDC base units. Rounded up, so what we collect always covers the shillings. */
export const cost = (amount: number, usdcDecimals: number) =>
  (BigInt(amount) * 10n ** BigInt(usdcDecimals) + UGX_PER_USDC - 1n) / UGX_PER_USDC;
export const totalCost = (people: Payee[], usdcDecimals: number) => people.reduce((a, p) => a + cost(p.ugx, usdcDecimals), 0n);

const PASTED_PHONE = /(?<!\d)(?:(?:\+?256|0)[ -]?7\d(?:[ -]?\d){7}|7\d{8}|46733123\d{3}|56733123453)(?!\d)/;
const PASTED_ACCOUNT = /(?<![1-9A-HJ-NP-Za-km-z])[1-9A-HJ-NP-Za-km-z]{32,44}(?![1-9A-HJ-NP-Za-km-z])/;
/** Reads lines like "1. Okello 0772 123 456 - 15,000/=". What it can't find is left empty for the person to fill in, never guessed. */
export function readPasted(text: string): Row[] {
  return text.split(/\r?\n/).filter((l) => l.trim()).map((line) => {
    let rest = line.replace(/^\s*\d{1,2}[.)]\s+/, "");
    const to = (PASTED_ACCOUNT.exec(rest) ?? PASTED_PHONE.exec(rest))?.[0] ?? "";
    if (to) rest = rest.replace(to, " | ");
    const numbers = rest.match(/\d[\d,]*/g) ?? [];
    const amount = numbers.length === 1 && readUgx(numbers[0]) !== null ? numbers[0] : ""; // two numbers: which one is the pay?
    const name = rest.replace(/\d[\d,]*/g, " ").replace(/\b(ugx|shs?)\b\.?|\/=|\/-/gi, " ").replace(/[|:;,\t=]+|\s[-–]+(?=\s|$)/g, " ").replace(/\s+/g, " ").trim();
    return { name: name.slice(0, 40), to, amount };
  });
}

/** "Weeding (try 2)" after "Weeding": paying again on purpose needs a list that isn't the same. */
export function nextNote(note: string) {
  const m = /^(.*?)\s*\(try (\d+)\)$/.exec(note);
  return `${(m ? m[1] : note).slice(0, MAX_NOTE - 9)} (try ${m ? Number(m[2]) + 1 : 2})`.trim();
}
