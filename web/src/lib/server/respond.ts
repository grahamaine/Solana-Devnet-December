import "server-only";
import { type Problem, toProblem } from "../errors";

export const problem = (p: Problem, status = 400) => Response.json({ problem: p }, { status });
export const failed = (e: unknown) => {
  const p = toProblem(e);
  console.warn("request failed:", (e as Error)?.message?.slice(0, 120));
  return problem(p, 400);
};
/** Reads a small JSON body, or returns null. */
export async function readJson(req: Request, maxBytes = 8_000): Promise<any | null> {
  const text = await req.text();
  if (text.length > maxBytes) return null;
  try { return JSON.parse(text); } catch { return null; }
}
export const fromBase64 = (s: string) => new Uint8Array(Buffer.from(s, "base64"));
