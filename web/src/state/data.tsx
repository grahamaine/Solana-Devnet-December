"use client";
import { type ReactNode, createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import { type Address, address } from "@solana/kit";
import { type Balances, type Rpc, type Shop, loadBalances, loadShop, makeRpc } from "@/lib/chain";
import { PUBLIC_RPC } from "@/lib/config";
import { useSession } from "./session";

type Ctx = {
  rpc: Rpc | null;
  /** Pays users' fees, or null when switched off. */
  sponsor: Address | null;
  testMoney: boolean;
  /** Mobile money top-ups are switched on. */
  mobileMoney: boolean;
  /** Sending to a phone is switched on. */
  sendToPhone: boolean;
  shop: Shop | null;
  status: "loading" | "ready" | "closed" | "error";
  balances: Balances | null;
  /** Goes up on every refresh; use it to reload anything else. */
  version: number;
  refresh: () => void;
};
const DataContext = createContext<Ctx | null>(null);
export const useData = () => useContext(DataContext)!;

export function DataProvider({ children }: { children: ReactNode }) {
  const { session } = useSession();
  const [setup, setSetup] = useState<Pick<Ctx, "rpc" | "sponsor" | "testMoney" | "mobileMoney" | "sendToPhone">>({ rpc: null, sponsor: null, testMoney: false, mobileMoney: false, sendToPhone: false });
  const [shop, setShop] = useState<Shop | null>(null);
  const [status, setStatus] = useState<Ctx["status"]>("loading");
  const [balances, setBalances] = useState<Balances | null>(null);
  const [version, setVersion] = useState(0);
  const refresh = useCallback(() => setVersion((v) => v + 1), []);

  useEffect(() => {
    fetch("/api/config")
      .then((r) => r.json())
      .then((c) => setSetup({
        rpc: makeRpc(c.rpcProxy ? `${location.origin}/api/rpc` : PUBLIC_RPC),
        sponsor: c.sponsor ? address(c.sponsor) : null, testMoney: c.testMoney, mobileMoney: c.mobileMoney, sendToPhone: c.sendToPhone,
      }))
      .catch(() => setStatus("error"));
  }, []);

  useEffect(() => {
    if (!setup.rpc) return;
    let live = true;
    loadShop(setup.rpc)
      .then((s) => { if (live) { setShop(s); setStatus(s ? "ready" : "closed"); } })
      .catch((e) => { console.warn(e); if (live) setStatus((s) => (s === "ready" ? s : "error")); });
    return () => { live = false; };
  }, [setup.rpc, version]);

  const who = session?.address;
  useEffect(() => setBalances(null), [who]);
  useEffect(() => {
    if (!setup.rpc || !shop || !who) return;
    let live = true;
    loadBalances(setup.rpc, shop, who).then((b) => live && setBalances(b)).catch(console.warn);
    return () => { live = false; };
  }, [setup.rpc, shop, who]); // shop is reloaded on refresh, so this follows

  const value = useMemo(
    () => ({ ...setup, shop, status, balances, version, refresh }),
    [setup, shop, status, balances, version, refresh]
  );
  return <DataContext.Provider value={value}>{children}</DataContext.Provider>;
}
