"use client";
import dynamic from "next/dynamic";
import { Component, type ReactNode, createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { type UiWallet, type UiWalletAccount, useConnect, useDisconnect, useWallets } from "@wallet-standard/react";
import { address } from "@solana/kit";
import { useWalletAccountTransactionSigner } from "@solana/react";
import { CHAIN, PRIVY_APP_ID } from "@/lib/config";
import type { EmailDoor, Session } from "./types";

const PrivyIsland = PRIVY_APP_ID ? dynamic(() => import("./PrivyIsland"), { ssr: false }) : null;

// Remembering the last wallet is a convenience; the app works without storage.
const KEY = "last-wallet";
const remember = (name: string | null) => {
  try { name ? localStorage.setItem(KEY, name) : localStorage.removeItem(KEY); } catch {}
};
const remembered = () => { try { return localStorage.getItem(KEY); } catch { return null; } };

/** Someone who signed in by email before is signed in again without asking. The names are Privy's own, plus ours. */
const EMAIL_KEY = "email-account";
const usedEmail = () => { try { return [EMAIL_KEY, "privy:token", "privy:refresh_token"].some((k) => localStorage.getItem(k)) || /(^|; )privy-/.test(document.cookie); } catch { return true; } };

type Ctx = {
  session: Session | null;
  wallets: readonly UiWallet[];
  /** null until the email service has loaded, or when it is not configured. */
  email: EmailDoor | null;
  /** The email service failed to load. Wallets still work. */
  emailDown: boolean;
  /** Starts loading email sign-in. It is almost half of a first visit, so it waits until someone wants it. */
  wantEmail: () => void;
  emailWanted: boolean;
  chooseWallet: (wallet: UiWallet, account: UiWalletAccount) => void;
};
const SessionContext = createContext<Ctx | null>(null);
export const useSession = () => useContext(SessionContext)!;

/** A wrong app id or a blocked script must never take the whole page down. */
class Contain extends Component<{ onFail: () => void; children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }
  componentDidCatch(e: unknown) { console.warn("email sign-in failed to load", e); this.props.onFail(); }
  render() { return this.state.failed ? null : this.props.children; }
}

type Chosen = { wallet: UiWallet; account: UiWalletAccount };

/** Turns a connected wallet account into a Session. Its own component because the signer is a hook. */
function WalletBridge({ wallet, account, onSession }: Chosen & { onSession: (s: Session | null) => void }) {
  const signer = useWalletAccountTransactionSigner(account, CHAIN);
  const [, disconnect] = useDisconnect(wallet);
  const latest = useRef(disconnect);
  latest.current = disconnect;
  useEffect(() => {
    onSession({
      kind: "wallet", label: wallet.name, address: address(account.address), signer,
      signOut: async () => {
        remember(null);
        onSession(null);
        if (wallet.features.includes("standard:disconnect")) await latest.current().catch(() => {});
      },
    });
  }, [signer, wallet.name, account.address, onSession]); // eslint-disable-line react-hooks/exhaustive-deps
  return null;
}

/** Quietly reconnects the wallet used last time. Never opens a popup. */
function Reconnect({ wallet, onChoose }: { wallet: UiWallet; onChoose: Ctx["chooseWallet"] }) {
  const [, connect] = useConnect(wallet);
  const tried = useRef(false);
  useEffect(() => {
    if (tried.current) return;
    tried.current = true;
    connect({ silent: true }).then((a) => a[0] && onChoose(wallet, a[0])).catch(() => {});
  }, [connect, onChoose, wallet]);
  return null;
}

export function SessionProvider({ children }: { children: ReactNode }) {
  const all = useWallets();
  const wallets = useMemo(
    () => all.filter((w) => w.chains.some((c) => c.startsWith("solana:")) && w.features.includes("solana:signTransaction") && w.features.includes("standard:connect")),
    [all]
  );
  const [chosen, setChosen] = useState<Chosen | null>(null);
  const [walletSession, setWalletSession] = useState<Session | null>(null);
  const [email, setEmail] = useState<EmailDoor | null>(null);
  const [emailDown, setEmailDown] = useState(false);
  const failEmail = useCallback(() => setEmailDown(true), []);
  const emailReady = !!email?.ready;
  const [emailWanted, setEmailWanted] = useState(false);
  const wantEmail = useCallback(() => setEmailWanted(true), []);
  useEffect(() => { if (usedEmail()) wantEmail(); }, [wantEmail]);
  const emailSession = !!email?.session;
  useEffect(() => {
    if (!emailReady || email?.settingUp) return;
    try { emailSession ? localStorage.setItem(EMAIL_KEY, "1") : localStorage.removeItem(EMAIL_KEY); } catch {}
  }, [emailReady, emailSession, email?.settingUp]);
  useEffect(() => {
    if (!PRIVY_APP_ID || !emailWanted) return;
    if (emailReady) return setEmailDown(false);
    const t = setTimeout(failEmail, 30_000);
    return () => clearTimeout(t);
  }, [emailReady, emailWanted, failEmail]);
  const [last, setLast] = useState<string | null>(null);
  useEffect(() => setLast(remembered()), []);

  const chooseWallet = useCallback((wallet: UiWallet, account: UiWalletAccount) => {
    remember(wallet.name);
    setChosen({ wallet, account });
  }, []);
  const onSession = useCallback((s: Session | null) => {
    setWalletSession(s);
    if (!s) { setChosen(null); setLast(null); }
  }, []);

  const session = walletSession ?? email?.session ?? null;
  const lastWallet = !chosen && last ? wallets.find((w) => w.name === last) : undefined;
  const value = useMemo(() => ({ session, wallets, email, emailDown, wantEmail, emailWanted, chooseWallet }), [session, wallets, email, emailDown, wantEmail, emailWanted, chooseWallet]);
  return (
    <SessionContext.Provider value={value}>
      {PrivyIsland && emailWanted && <Contain onFail={failEmail}><PrivyIsland onChange={setEmail} /></Contain>}
      {lastWallet && <Reconnect wallet={lastWallet} onChoose={chooseWallet} />}
      {chosen && <WalletBridge key={chosen.account.address} {...chosen} onSession={onSession} />}
      {children}
    </SessionContext.Provider>
  );
}
