"use client";
import { useEffect, useState } from "react";
import { type Activity, loadActivity } from "@/lib/chain";
import { explorerTx } from "@/lib/config";
import { formatUnits, usd } from "@/lib/format";
import { useData } from "@/state/data";
import { useSession } from "@/state/session";
import { Note } from "./ui";
import { useText } from "@/i18n/client";

export function ActivityList({ limit }: { limit: number }) {
  const { t, when } = useText();
  const { session } = useSession();
  const { rpc, shop, version, status } = useData();
  const [items, setItems] = useState<Activity[] | null>(null);
  const [failed, setFailed] = useState(false);
  const who = session?.address;
  const open = !!shop; // shop is a new object after each refresh; version already covers that
  useEffect(() => {
    if (!rpc || !shop || !who) return;
    let live = true;
    setFailed(false);
    loadActivity(rpc, shop, who, limit).then((a) => live && setItems(a)).catch((e) => { console.warn(e); if (live) setFailed(true); });
    return () => { live = false; };
  }, [rpc, open, who, limit, version]); // eslint-disable-line react-hooks/exhaustive-deps

  if (failed) return <Note tone="bad">{t("We couldn't load your history. Please try again in a moment.")}</Note>;
  if (status === "closed") return <p className="text-sm text-[#aab7c0]">{t("Nothing here yet.")}</p>;
  if (!items) return <p className="text-sm text-[#aab7c0]">{t("Loading…")}</p>;
  if (!items.length) return <p className="text-sm text-[#aab7c0]">{t("Nothing here yet. Your top-ups and bill splits will show up here.")}</p>;
  return (
    <ul className="flex flex-col divide-y divide-[#23264a]">
      {items.map((a) => (
        <li key={a.signature} className="flex items-center justify-between gap-3 py-3">
          <div>
            <p className="text-sm font-medium text-white">{a.credits > 0n ? t("Top-up") : t("Bill split")}{a.usdc < 0n && ` · ${usd(-a.usdc, shop!.usdcDecimals)}`}</p>
            <p className="text-xs text-[#94a3ad]">
              {a.time && when(a.time)}{" "}
              <a className="underline underline-offset-2 hover:text-[#0af0f5]" href={explorerTx(a.signature)} target="_blank" rel="noreferrer">{t("Receipt")}</a>
            </p>
          </div>
          <span className={`text-sm font-semibold ${a.credits > 0n ? "text-emerald-300" : "text-[#d5dde2]"}`}>
            {t(a.credits === 1n || a.credits === -1n ? "{credits} credit" : "{credits} credits", { credits: `${a.credits > 0n ? "+" : ""}${formatUnits(a.credits, shop!.creditDecimals)}` })}
          </span>
        </li>
      ))}
    </ul>
  );
}
