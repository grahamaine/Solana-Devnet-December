// Savings groups: reading them, the rules as people see them, and building each action.
// The program (programs/savings_group) enforces the same rules; here they only decide which button to show.
import { type Address, type TransactionSigner, getU64Decoder } from "@solana/kit";
import {
  type Group as GroupData, type Member as MemberData, Status, fetchMaybeGroup, findGroupPda, findNewGroupsPda,
  getAgreeInstruction, getCloseGroupInstructionAsync, getContributeInstructionAsync, getCreateGroupInstructionAsync, getGroupDecoder,
  getJoinGroupInstruction, getPayLateInstructionAsync, getPayOutInstructionAsync, getRemoveMemberInstruction, getSetOrderInstruction,
  getTakeBackInstructionAsync,
} from "@/generated/savings_group";
import { type Rpc, usdcAccount } from "./chain";
import { SAVINGS_PROGRAM_ID } from "./config";
import { UGX_PER_USDC, ugx } from "./mobile-money";

export { Status };
export const MAX_MEMBERS = 12;
export const MIN_CONTRIBUTION_UGX = 1_000;
export const MAX_CONTRIBUTION_UGX = 5_000_000;
export const PERIODS = [
  { seconds: 7 * 86_400, label: "Every week" },
  { seconds: 14 * 86_400, label: "Every 2 weeks" },
  { seconds: 30 * 86_400, label: "Every month" },
  { seconds: 600, label: "Every 10 minutes (to try it out)" },
];

export type Member = Omit<MemberData, "name"> & { name: string };
export type Group = Omit<GroupData, "name" | "members" | "discriminator"> & { address: Address; name: string; members: Member[] };

const program = { programAddress: SAVINGS_PROGRAM_ID };
const bytes = (text: string) => new TextEncoder().encode(text.trim());
/** Fits the fixed space the program keeps for it. */
export const fits = (text: string, size: number) => { const n = bytes(text).length; return n > 0 && n <= size; };
const pad = (text: string, size: number) => { const out = new Uint8Array(size); out.set(bytes(text)); return out; };
const unpad = (b: ArrayLike<number>) => new TextDecoder().decode(Uint8Array.from(b)).replace(/\0+$/, "");

const friendly = (at: Address, { discriminator: _, ...g }: GroupData): Group => ({
  ...g, address: at, name: unpad(g.name), members: g.members.map((m) => ({ ...m, name: unpad(m.name) })),
});
export const readGroup = (at: Address, data: Uint8Array) => friendly(at, getGroupDecoder().decode(data));

/** null = there is no such group. */
export async function loadGroup(rpc: Rpc, at: Address): Promise<Group | null> {
  const acc = await fetchMaybeGroup(rpc, at, { commitment: "confirmed" });
  return acc.exists && acc.programAddress === SAVINGS_PROGRAM_ID ? friendly(at, acc.data) : null;
}
/** False until the program has been deployed. */
export async function savingsOpen(rpc: Rpc) {
  const { value } = await rpc.getAccountInfo(SAVINGS_PROGRAM_ID, { encoding: "base64", dataSlice: { offset: 0, length: 0 } }).send();
  return !!value?.executable;
}

// ---- Money ----
export const contributionFromUgx = (n: number) => (BigInt(n) * 1_000_000n) / UGX_PER_USDC;
/** Shillings for an amount of USDC, to the nearest one, so what was typed in is what comes back. */
export const inUgx = (usdc: bigint) => ugx(Number((usdc * UGX_PER_USDC + 500_000n) / 1_000_000n));

// ---- Rules (see Group in programs/savings_group/src/state.rs) ----
export const hasPaid = (m: Member, round: number) => (m.paid & (1 << round)) !== 0;
const rounds = (n: number) => Array.from({ length: n }, (_, r) => r);
/** Rounds already paid out that this member never paid for. */
export const owes = (g: Group, m: Member) => rounds(g.round).filter((r) => !hasPaid(m, r));
const upToDate = (g: Group, m: Member) => hasPaid(m, g.round) && owes(g, m).length === 0;
export const pot = (g: Group) => BigInt(g.members.filter((m) => hasPaid(m, g.round)).length) * g.contribution;

/** Who can receive the pot right now, or null while it has to wait. */
export function receiver(g: Group, now: number): Member | null {
  if (g.status !== Status.Running) return null;
  if (now >= Number(g.dueAt)) return g.members.slice(g.round).find((m) => upToDate(g, m)) ?? null;
  const next = g.members[g.round];
  return g.members.every((m) => hasPaid(m, g.round)) && upToDate(g, next) ? next : null;
}
export const stuck = (g: Group, now: number) =>
  g.status === Status.Running && now >= Number(g.dueAt + g.period) && !receiver(g, now);
export const canClose = (g: Group) =>
  g.status === Status.Finished ? g.members.every((m) => owes(g, m).length === 0) : g.status !== Status.Running;

// ---- Actions. `payer` covers account deposits and is the sponsor when fees are free. ----
export const newGroupsAddress = async () => (await findNewGroupsPda(program))[0];

export async function createGroup(
  payer: TransactionSigner, creator: TransactionSigner, usdcMint: Address,
  t: { name: string; memberName: string; contribution: bigint; period: number }
) {
  const id = getU64Decoder().decode(crypto.getRandomValues(new Uint8Array(8)));
  const instruction = await getCreateGroupInstructionAsync(
    { payer, creator, usdcMint, id, name: pad(t.name, 32), memberName: pad(t.memberName, 24), contribution: t.contribution, period: t.period }, program
  );
  return { address: (await findGroupPda({ creator: creator.address, id }, program))[0], instruction };
}
export const joinGroup = (g: Group, member: TransactionSigner, name: string) =>
  getJoinGroupInstruction({ group: g.address, member, memberName: pad(name, 24) }, program);
export const removeMember = (g: Group, member: TransactionSigner, wallet: Address) =>
  getRemoveMemberInstruction({ group: g.address, member, wallet }, program);
/** `turns` is every member's wallet, first turn first. */
export const setOrder = (g: Group, member: TransactionSigner, turns: Address[]) =>
  getSetOrderInstruction({ group: g.address, member, order: Uint8Array.from(turns, (w) => g.members.findIndex((m) => m.wallet === w)) }, program);
export const agree = (g: Group, member: TransactionSigner) =>
  getAgreeInstruction({ group: g.address, member, version: g.version }, program);

const money = async (g: Group, member: TransactionSigner) =>
  ({ group: g.address, usdcMint: g.usdcMint, member, memberUsdc: await usdcAccount(member.address, g.usdcMint) });
export const contribute = async (g: Group, member: TransactionSigner) =>
  getContributeInstructionAsync({ ...(await money(g, member)), round: g.round }, program);
export const payLate = async (g: Group, payer: TransactionSigner, member: TransactionSigner, round: number) =>
  getPayLateInstructionAsync({ ...(await money(g, member)), payer, round, receiver: g.members[round].wallet }, program);
export const takeBack = async (g: Group, member: TransactionSigner) => getTakeBackInstructionAsync(await money(g, member), program);
export const payOut = (g: Group, payer: TransactionSigner, member: TransactionSigner, to: Address) =>
  getPayOutInstructionAsync({ group: g.address, usdcMint: g.usdcMint, payer, member, receiver: to, round: g.round }, program);
export const closeGroup = (g: Group, creator: TransactionSigner) =>
  getCloseGroupInstructionAsync({ group: g.address, usdcMint: g.usdcMint, creator, rentPayer: g.rentPayer }, program);
