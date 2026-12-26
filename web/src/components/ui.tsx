// Shared building blocks, styled like Universal Pay (Tailwind classes copied from it).
import type { ReactNode } from "react";

export const cls = {
  card: "flex flex-col gap-3 rounded-3xl border border-[#23264a] bg-[#0b0c1e]/85 p-5 backdrop-blur-sm",
  h2: "text-base font-medium text-white",
  muted: "text-xs text-[#7d8c96]",
  input:
    "min-w-0 rounded-xl border border-[#23264a] bg-[#02020c]/80 px-3 py-2.5 text-sm text-white outline-none transition focus:border-[#0af0f5]",
  primary:
    "btn-shine rounded-xl bg-gradient-to-r from-[#b56bff] to-[#0af0f5] min-h-12 px-4 py-3 text-center text-sm font-semibold text-black transition hover:brightness-110 disabled:opacity-50",
  secondary:
    "shrink-0 rounded-lg border border-[#23264a] bg-[#0b0c1e]/75 px-2.5 py-1.5 text-xs font-medium text-[#d5dde2] transition hover:border-[#0af0f5]/45 disabled:opacity-40",
  outline:
    "flex min-h-12 items-center justify-center rounded-xl border border-[#23264a] bg-[#02020c]/80 px-4 py-2.5 text-sm font-medium text-white transition hover:border-[#0af0f5]/45",
  link: "text-sm font-medium text-[#38c8ff] hover:text-[#0af0f5] disabled:opacity-40",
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
    <div className="flex flex-col gap-1.5 rounded-2xl bg-[#0b0c1e]/85 p-3.5">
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
    <div className="flex items-center rounded-xl border border-[#23264a] bg-[#02020c]/80 px-2 focus-within:border-[#0af0f5]">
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

export function Note({ tone, children }: { tone: "good" | "bad" | "wait" | "plain"; children: ReactNode }) {
  const t = {
    good: "border-emerald-500/30 bg-emerald-500/10 text-emerald-200",
    bad: "border-amber-500/30 bg-amber-500/10 text-amber-200",
    wait: "border-[#38c8ff]/30 bg-[#38c8ff]/10 text-[#c5f3fb]",
    plain: "border-[#23264a] bg-[#0b0c1e] text-[#d5dde2]",
  }[tone];
  return (
    <div className={`flex items-center gap-2 rounded-xl border px-3 py-2.5 text-sm ${t}`}>
      {tone === "wait" && <span className="h-3 w-3 shrink-0 animate-spin rounded-full border-2 border-[#38c8ff] border-t-transparent" aria-hidden />}
      <span>{children}</span>
    </div>
  );
}

/** For anything that talks to a payment company's test system. */
export const TestBadge = () => (
  <span className="rounded-full border border-amber-500/30 bg-amber-500/10 px-2 py-0.5 text-xs text-amber-200">Test</span>
);

export function PageTitle({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <div>
      <h1 className="font-display text-3xl font-semibold tracking-tight text-white">{title}</h1>
      {children && <p className="mt-2 text-sm leading-relaxed text-[#aab7c0]">{children}</p>}
    </div>
  );
}
