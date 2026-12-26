// Small helpers for pages that talk to our own server.
import { FriendlyError } from "./errors";

export const post = async (path: string, body: unknown) => {
  const res = await fetch(path, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
  const json = await res.json();
  if (!res.ok) throw new FriendlyError(json.problem);
  return json;
};
export const pause = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Remembers something on this device. The app works without storage. */
export const deviceStore = <T>() => ({
  read: (key: string): T | null => { try { return JSON.parse(localStorage.getItem(key) ?? "null"); } catch { return null; } },
  write: (key: string, value: T | null) => { try { value ? localStorage.setItem(key, JSON.stringify(value)) : localStorage.removeItem(key); } catch {} },
});
