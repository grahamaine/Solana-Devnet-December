// Shared building blocks, styled like Universal Pay (Tailwind classes copied from it).
import type { ReactNode } from "react";

export const cls = {
  card: "flex flex-col gap-3 rounded-3xl border border-zinc-900/10 bg-white/70 p-5 backdrop-blur-sm",
  h2: "text-base font-medium text-zinc-900",
  muted: "text-xs text-zinc-500",
  input:
    "min-w-0 rounded-xl border border-zinc-900/10 bg-zinc-900/5 px-3 py-2.5 text-sm text-zinc-900 outline-none transition focus:border-indigo-500",
  primary:
    "btn-shine rounded-xl bg-indigo-600 py-3 text-sm font-semibold text-white transition hover:bg-indigo-500 disabled:opacity-50",
  secondary:
    "shrink-0 rounded-lg border border-zinc-900/10 bg-white/60 px-2.5 py-1.5 text-xs font-medium text-zinc-700 transition hover:border-zinc-900/20 disabled:opacity-40",
  link: "text-sm font-medium text-indigo-600 hover:text-indigo-500 disabled:opacity-40",
};

export function Card({ title, right, children }: { title?: ReactNode; right?: ReactNode; children: ReactNode }) {
  return (
    <section className={`${cls.card} rise-in`}>
      {(title || right) && (
        <div className="flex items-center justify-between gap-2">
          {title && <h2 className={cls.h2}>{title}</h2>}
          {right}
        </div>
      )}
      {children}
    </section>
  );
}

export function Stat({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex flex-col gap-1.5 rounded-2xl bg-white/70 p-3.5">
      <span className="text-[11px] font-medium uppercase tracking-wide text-zinc-500">{label}</span>
      <span className="text-base font-medium text-zinc-900">{children}</span>
    </div>
  );
}

/** Amount field with a unit, like the Universal Pay send row. */
export function AmountInput({
  value,
  onChange,
  unit,
  placeholder = "0.00",
  width = "w-20",
}: {
  value: string;
  onChange: (v: string) => void;
  unit: string;
  placeholder?: string;
  width?: string;
}) {
  return (
    <div className="flex items-center rounded-xl border border-zinc-900/10 bg-zinc-900/5 px-2 focus-within:border-indigo-500">
      <input
        value={value}
        onChange={(e) => onChange(e.target.value)}
        inputMode="decimal"
        placeholder={placeholder}
        className={`${width} bg-transparent px-1 py-2.5 text-right text-sm text-zinc-900 outline-none`}
      />
      <span className="text-xs text-zinc-500">{unit}</span>
    </div>
  );
}

export function Pill({ tone, children }: { tone: "green" | "red" | "indigo"; children: ReactNode }) {
  const t = {
    green: "border-emerald-500/30 bg-emerald-500/10 text-emerald-700",
    red: "border-red-500/30 bg-red-500/10 text-red-700",
    indigo: "border-indigo-400/40 bg-indigo-500/10 text-indigo-700",
  }[tone];
  return <span className={`inline-flex w-fit rounded-full border px-2.5 py-0.5 text-xs font-medium ${t}`}>{children}</span>;
}
