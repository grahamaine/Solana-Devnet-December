"use client";
import { type FormEvent, type ReactNode, useEffect, useState } from "react";
import { type UiWallet, useConnect } from "@wallet-standard/react";
import { PRIVY_APP_ID } from "@/lib/config";
import { useSession } from "@/state/session";
import { Card, Note, cls } from "./ui";

function EmailForm() {
  const { email: door, emailDown } = useSession();
  const [email, setEmail] = useState("");
  const [code, setCode] = useState("");
  const [sentTo, setSentTo] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (emailDown && !door?.ready) return <Note tone="bad">Email sign-in isn&apos;t loading right now. Reload to try again, or use a wallet.</Note>;
  if (!door) return <Note tone="wait">Loading…</Note>;
  if (door.settingUp) return <Note tone="wait">Setting up your account…</Note>;

  const attempt = async (fn: () => Promise<void>, message: string) => {
    setBusy(true);
    setError(null);
    try { await fn(); } catch (e) { console.warn(e); setError(message); } finally { setBusy(false); }
  };
  const send = () => attempt(async () => { await door.sendCode(email.trim()); setSentTo(email.trim()); }, "We couldn't send the code. Check the address and try again.");

  return sentTo === null ? (
    <form className="flex flex-col gap-3" onSubmit={(e: FormEvent) => { e.preventDefault(); send(); }}>
      <label htmlFor="email" className="text-sm text-[#d5dde2]">Your email</label>
      <input id="email" type="email" required autoComplete="email" placeholder="name@mail.com" className={cls.input} value={email} onChange={(e) => setEmail(e.target.value)} />
      <button className={cls.primary} disabled={busy || !door.ready || !email}>{!door.ready ? "Loading…" : busy ? "Sending…" : "Email me a code"}</button>
      {error && <Note tone="bad">{error}</Note>}
    </form>
  ) : (
    <form className="flex flex-col gap-3" onSubmit={(e: FormEvent) => { e.preventDefault(); attempt(() => door.enterCode(code), "That code didn't work. Check it, or ask for a new one."); }}>
      <label htmlFor="code" className="text-sm text-[#d5dde2]">Enter the 6-digit code we sent to <strong className="text-white">{sentTo}</strong></label>
      <input id="code" inputMode="numeric" autoComplete="one-time-code" maxLength={6} autoFocus placeholder="123456" className={`${cls.input} text-center text-xl tracking-[0.4em]`} value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, ""))} />
      <button className={cls.primary} disabled={busy || code.length !== 6}>{busy ? "Checking…" : "Continue"}</button>
      {error && <Note tone="bad">{error}</Note>}
      <div className="flex justify-between">
        <button type="button" className={cls.link} disabled={busy} onClick={() => { setSentTo(null); setCode(""); setError(null); }}>Change email</button>
        <button type="button" className={cls.link} disabled={busy} onClick={send}>Send a new code</button>
      </div>
    </form>
  );
}

function WalletButton({ wallet, onProblem }: { wallet: UiWallet; onProblem: (m: string | null) => void }) {
  const { chooseWallet } = useSession();
  const [connecting, connect] = useConnect(wallet);
  return (
    <button
      className="flex min-h-12 items-center gap-3 rounded-xl border border-[#1c2b32] bg-[#070d10]/80 px-4 py-2.5 text-left text-sm font-medium text-white transition hover:border-[#14f1b2]/45 disabled:opacity-60"
      disabled={connecting}
      onClick={async () => {
        onProblem(null);
        try {
          const accounts = await connect();
          if (accounts[0]) chooseWallet(wallet, accounts[0]);
          else onProblem(`${wallet.name} didn't share an account. Open it and try again.`);
        } catch (e) {
          console.warn(e);
          onProblem(`${wallet.name} wasn't connected. You can try again whenever you like.`);
        }
      }}
    >
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={wallet.icon} alt="" className="h-7 w-7 rounded-lg" />
      {wallet.name}
      <span className="ml-auto text-xs text-[#94a3ad]">{connecting ? "Check your wallet…" : "Connect"}</span>
    </button>
  );
}

function WalletList() {
  const { wallets } = useSession();
  const [problem, setProblem] = useState<string | null>(null);
  const [phone, setPhone] = useState<{ phantom: string; solflare: string } | null>(null);
  // Phone browsers can't see wallet apps, so offer to reopen this page inside the wallet.
  useEffect(() => {
    if (!/Android|iPhone|iPad/i.test(navigator.userAgent)) return;
    const [url, ref] = [encodeURIComponent(location.href), encodeURIComponent(location.origin)];
    setPhone({ phantom: `https://phantom.app/ul/browse/${url}?ref=${ref}`, solflare: `https://solflare.com/ul/v1/browse/${url}?ref=${ref}` });
  }, []);
  return (
    <div className="flex flex-col gap-2">
      {wallets.map((w) => <WalletButton key={w.name} wallet={w} onProblem={setProblem} />)}
      {wallets.length === 0 && phone && (
        <>
          <a className={cls.outline} href={phone.phantom}>Open in Phantom</a>
          <a className={cls.outline} href={phone.solflare}>Open in Solflare</a>
        </>
      )}
      {wallets.length === 0 && !phone && (
        <p className="text-sm leading-relaxed text-[#aab7c0]">
          We didn&apos;t find a wallet in this browser. If you want one, <a className={cls.link} href="https://phantom.com/download" target="_blank" rel="noreferrer">get Phantom</a>, then reload this page.
        </p>
      )}
      {problem && <Note tone="bad">{problem}</Note>}
    </div>
  );
}

/** Two doors, one app. Email first, because it needs nothing installed. */
export function SignIn({ title = "Get started" }: { title?: string }) {
  const [showWallets, setShowWallets] = useState(false);
  if (!PRIVY_APP_ID)
    return (
      <Card title={title}>
        <p className="text-sm text-[#aab7c0]">Connect the wallet you already use.</p>
        <WalletList />
        <p className="text-xs text-[#94a3ad]">Email sign-in is coming soon.</p>
      </Card>
    );
  return (
    <Card title={title}>
      <p className="text-sm text-[#aab7c0]">New here? Use your email. Nothing to install, nothing to memorise.</p>
      <EmailForm />
      <div className="flex items-center gap-3 text-xs text-[#94a3ad]"><span className="h-px flex-1 bg-[#1c2b32]" />or<span className="h-px flex-1 bg-[#1c2b32]" /></div>
      {showWallets ? <WalletList /> : <button className={cls.outline} onClick={() => setShowWallets(true)}>I already have a wallet</button>}
    </Card>
  );
}

/** Shows the page when signed in, or the two doors when not. */
export function NeedsAccount({ why, children }: { why: string; children: ReactNode }) {
  const { session } = useSession();
  return session ? <>{children}</> : <SignIn title={why} />;
}
