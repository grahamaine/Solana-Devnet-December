"use client";
import { useState } from "react";
import { cls } from "./ui";
import { useText } from "@/i18n/client";

export function CopyNumber({ value, oneLine }: { value: string; /** For long links nobody reads. */ oneLine?: boolean }) {
  const { t } = useText();
  const [copied, setCopied] = useState(false);
  return (
    <div className="flex items-center gap-2 rounded-xl border border-[#23264a] bg-[#02020c]/80 p-2 pl-3">
      <code className={`min-w-0 flex-1 text-xs text-[#d5dde2] ${oneLine ? "truncate" : "break-all"}`}>{value}</code>
      <button type="button" className={cls.secondary} onClick={async () => {
        try { await navigator.clipboard.writeText(value); setCopied(true); setTimeout(() => setCopied(false), 1500); } catch {}
      }}>{copied ? t("Copied") : t("Copy")}</button>
    </div>
  );
}
