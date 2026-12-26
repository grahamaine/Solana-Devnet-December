"use client";
import { useEffect, useState } from "react";
import Link from "@/components/Link";
import { KINDS, type Kind, readCollection, readShillings } from "@/lib/collections";
import { deviceStore, post } from "@/lib/client";
import { type Problem, toProblem } from "@/lib/errors";
import { ugx } from "@/lib/mobile-money";
import { useSession } from "@/state/session";
import { ShareCollection } from "./Collection";
import { Card, Note, cls } from "./ui";
import { useText } from "@/i18n/client";

/** Links made on this device, so the organiser can find them again. */
type Saved = { code: string; title: string; target: number };
const store = deviceStore<Saved[]>();

export function CollectForm() {
  const { t, tr } = useText();
  const { session } = useSession();
  const user = session!.address;
  const key = `collections:${user}`;
  const [kind, setKind] = useState<Kind>("fees");
  const [form, setForm] = useState({ title: "", by: "", target: "", note: "" });
  const [saved, setSaved] = useState<Saved[]>([]);
  const [made, setMade] = useState<(Saved & { by: string }) | null>(null);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<Problem | null>(null);
  useEffect(() => { setSaved(store.read(key) ?? []); setMade(null); }, [key]);

  const make = async () => {
    const c = readCollection({ ...form, kind, to: user, target: form.target.trim() ? readShillings(form.target) : 0 });
    if ("problem" in c) return setProblem({ message: c.problem });
    setBusy(true);
    setProblem(null);
    try {
      const { code } = await post("/api/collect", c);
      const next = { code, title: c.title, target: c.target };
      const all = [next, ...saved].slice(0, 20);
      store.write(key, all);
      setSaved(all);
      setMade({ ...next, by: c.by });
      setForm({ title: "", by: form.by, target: "", note: "" });
    } catch (e) { setProblem(toProblem(e)); } finally { setBusy(false); }
  };
  const field = (k: keyof typeof form, label: string, placeholder: string, extra?: { inputMode?: "numeric"; maxLength?: number }) => (
    <label className="flex flex-col gap-1.5 text-sm text-[#aab7c0]">{label}
      <input value={form[k]} disabled={busy} placeholder={placeholder} className={cls.input} {...extra} onChange={(e) => { setForm({ ...form, [k]: e.target.value }); setProblem(null); }} />
    </label>
  );

  return (
    <>
      {made ? (
        <Card title={t("Your link is ready")}>
          <p className="text-sm text-[#aab7c0]">{t("Share it with the people you want to ask. Money goes straight to your account.")}</p>
          <ShareCollection {...made} />
          <div className="flex justify-between">
            <Link href={`/c/${made.code}`} className={cls.link}>{t("See the page")}</Link>
            <button className={cls.link} onClick={() => setMade(null)}>{t("Start another")}</button>
          </div>
        </Card>
      ) : (
        <Card title={t("New collection")}>
          <fieldset disabled={busy}>
            <legend className="mb-1.5 text-sm text-[#aab7c0]">{t("What is it for?")}</legend>
            <div className="flex flex-wrap gap-2">
              {(Object.keys(KINDS) as Kind[]).map((k) => (
                <button key={k} type="button" aria-pressed={kind === k} onClick={() => setKind(k)}
                  className={`min-h-11 rounded-xl border px-3 text-sm ${kind === k ? "border-[#0af0f5] bg-[#0af0f5]/10 text-white" : "border-[#23264a] bg-[#02020c]/80 text-[#d5dde2]"}`}>{t(KINDS[k].name)}</button>
              ))}
            </div>
          </fieldset>
          {field("title", t("Title"), t(KINDS[kind].example), { maxLength: 60 })}
          {field("by", t("Your name, as people know you"), t("Aunt Sarah"), { maxLength: 40 })}
          {field("target", t("Target in shillings (optional)"), "500,000", { inputMode: "numeric" })}
          {field("note", t("Message (optional)"), t("Thank you for standing with us"), { maxLength: 200 })}
          <p className="text-xs text-[#94a3ad]">{t("Anyone with the link can read this and see the total. Leave out anything private.")}</p>
          <button className={cls.primary} onClick={make} disabled={busy}>{busy ? t("One moment…") : t("Make the link")}</button>
          {problem && (
            <div aria-live="polite"><Note tone="bad">{tr(problem.message)}{problem.action === "test-money" && <> <Link href="/top-up" className="underline">{t("Get test money")}</Link></>}</Note></div>
          )}
        </Card>
      )}
      {saved.length > 0 && (
        <Card title={t("Your collections")}>
          <ul className="flex flex-col divide-y divide-[#23264a]">
            {saved.map((s) => (
              <li key={s.code}>
                <Link href={`/c/${s.code}`} className="flex min-h-12 items-center justify-between gap-3 py-2 text-sm">
                  <span className="min-w-0 break-words font-medium text-white">{s.title}</span>
                  <span className="shrink-0 text-xs text-[#94a3ad]">{s.target ? ugx(s.target) : t("Open")}</span>
                </Link>
              </li>
            ))}
          </ul>
          <p className="text-xs text-[#94a3ad]">{t("This list stays on this device. On another one, open the link you shared.")}</p>
        </Card>
      )}
    </>
  );
}
