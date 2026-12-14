// Shared building blocks, styled like Universal Pay (Tailwind classes copied from it).
import type { ReactNode } from "react";

export const cls = {
  card: "flex flex-col gap-3 rounded-3xl border border-[#1c2b32] bg-[#0f1a1f]/85 p-5 backdrop-blur-sm",
  h2: "text-base font-medium text-white",
  muted: "text-xs text-[#7d8c96]",
  input:
    "min-w-0 rounded-xl border border-[#1c2b32] bg-[#070d10]/80 px-3 py-2.5 text-sm text-white outline-none transition focus:border-[#14f1b2]",
  primary:
    "btn-shine rounded-xl bg-gradient-to-r from-[#22d3ee] to-[#14f1b2] py-3 text-sm font-semibold text-black transition hover:brightness-110 disabled:opacity-50",
  secondary:
    "shrink-0 rounded-lg border border-[#1c2b32] bg-[#0f1a1f]/75 px-2.5 py-1.5 text-xs font-medium text-[#d5dde2] transition hover:border-[#14f1b2]/45 disabled:opacity-40",
  link: "text-sm font-medium text-[#22d3ee] hover:text-[#14f1b2] disabled:opacity-40",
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
    <div className="flex flex-col gap-1.5 rounded-2xl bg-[#0f1a1f]/85 p-3.5">
      <span className="text-[11px] font-medium uppercase tracking-wide text-[#7d8c96]">{label}</span>
      <span className="text-base font-medium text-white">{children}</span>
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
    <div className="flex items-center rounded-xl border border-[#1c2b32] bg-[#070d10]/80 px-2 focus-within:border-[#14f1b2]">
      <input
        value={value}
        onChange={(e) => onChange(e.target.value)}
        inputMode="decimal"
        placeholder={placeholder}
        className={`${width} bg-transparent px-1 py-2.5 text-right text-sm text-white outline-none`}
      />
      <span className="text-xs text-[#7d8c96]">{unit}</span>
    </div>
  );
}

export function Pill({ tone, children }: { tone: "green" | "red" | "indigo"; children: ReactNode }) {
  const t = {
    green: "border-emerald-500/30 bg-emerald-500/10 text-emerald-300",
    red: "border-red-500/30 bg-red-500/10 text-red-300",
    indigo: "border-[#8b5cf6]/40 bg-[#8b5cf6]/15 text-[#c4b5fd]",
  }[tone];
  return <span className={`inline-flex w-fit rounded-full border px-2.5 py-0.5 text-xs font-medium ${t}`}>{children}</span>;
}
