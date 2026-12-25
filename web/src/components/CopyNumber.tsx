"use client";
import { useState } from "react";
import { cls } from "./ui";

export function CopyNumber({ value }: { value: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <div className="flex items-center gap-2 rounded-xl border border-[#23264a] bg-[#02020c]/80 p-2 pl-3">
      <code className="min-w-0 flex-1 break-all text-xs text-[#d5dde2]">{value}</code>
      <button type="button" className={cls.secondary} onClick={async () => {
        try { await navigator.clipboard.writeText(value); setCopied(true); setTimeout(() => setCopied(false), 1500); } catch {}
      }}>{copied ? "Copied" : "Copy"}</button>
    </div>
  );
}
