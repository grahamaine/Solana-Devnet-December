"use client";
import { type FormEvent, type ReactNode, useEffect, useState } from "react";
import { type UiWallet, useConnect } from "@wallet-standard/react";
import { PRIVY_APP_ID } from "@/lib/config";
import { useSession } from "@/state/session";
import { Card, Note, cls } from "./ui";
import { useText } from "@/i18n/client";

function EmailForm() {
  const { t, rich } = useText();
  const { email: door, emailDown, wantEmail, emailWanted } = useSession();
  const [email, setEmail] = useState("");
  const [code, setCode] = useState("");
  const [sentTo, setSentTo] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (emailDown && !door?.ready) return <Note tone="bad">{t("Email sign-in isn't loading right now. Reload to try again, or use a wallet.")}</Note>;
  if (door?.settingUp) return <Note tone="wait">{t("Setting up your account…")}</Note>;

  const attempt = async (fn: () => Promise<void>, message: string) => {
    setBusy(true);
    setError(null);
    try { await fn(); } catch (e) { console.warn(e); setError(message); } finally { setBusy(false); }
  };
  const send = () => attempt(async () => { await door!.sendCode(email.trim()); setSentTo(email.trim()); }, t("We couldn't send the code. Check the address and try again."));

  return sentTo === null ? (
    <form className="flex flex-col gap-3" onSubmit={(e: FormEvent) => { e.preventDefault(); send(); }}>
      <label htmlFor="email" className="text-sm text-[#d5dde2]">{t("Your email")}</label>
      <input id="email" type="email" required autoComplete="email" placeholder="name@mail.com" className={cls.input} value={email} onFocus={wantEmail} onChange={(e) => { wantEmail(); setEmail(e.target.value); }} />
      <button className={cls.primary} disabled={busy || !door?.ready || !email}>{emailWanted && !door?.ready ? t("Loading…") : busy ? t("Sending…") : t("Email me a code")}</button>
      {error && <Note tone="bad">{error}</Note>}
    </form>
  ) : (
    <form className="flex flex-col gap-3" onSubmit={(e: FormEvent) => { e.preventDefault(); attempt(() => door!.enterCode(code), t("That code didn't work. Check it, or ask for a new one.")); }}>
      <label htmlFor="code" className="text-sm text-[#d5dde2]">{rich("Enter the 6-digit code we sent to <b>{email}</b>", { b: (c) => <strong className="text-white">{c}</strong> }, { email: sentTo })}</label>
      <input id="code" inputMode="numeric" autoComplete="one-time-code" maxLength={6} autoFocus placeholder="123456" className={`${cls.input} text-center text-xl tracking-[0.4em]`} value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, ""))} />
      <button className={cls.primary} disabled={busy || code.length !== 6}>{busy ? t("Checking…") : t("Continue")}</button>
      {error && <Note tone="bad">{error}</Note>}
      <div className="flex justify-between">
        <button type="button" className={cls.link} disabled={busy} onClick={() => { setSentTo(null); setCode(""); setError(null); }}>{t("Change email")}</button>
        <button type="button" className={cls.link} disabled={busy} onClick={send}>{t("Send a new code")}</button>
      </div>
    </form>
  );
}

function WalletButton({ wallet, onProblem }: { wallet: UiWallet; onProblem: (m: string | null) => void }) {
  const { t } = useText();
  const { chooseWallet } = useSession();
  const [connecting, connect] = useConnect(wallet);
  return (
    <button
      className="flex min-h-12 items-center gap-3 rounded-xl border border-[#23264a] bg-[#02020c]/80 px-4 py-2.5 text-left text-sm font-medium text-white transition hover:border-[#0af0f5]/45 disabled:opacity-60"
      disabled={connecting}
      onClick={async () => {
        onProblem(null);
        try {
          const accounts = await connect();
          if (accounts[0]) chooseWallet(wallet, accounts[0]);
          else onProblem(t("{wallet} didn't share an account. Open it and try again.", { wallet: wallet.name }));
        } catch (e) {
          console.warn(e);
          onProblem(t("{wallet} wasn't connected. You can try again whenever you like.", { wallet: wallet.name }));
        }
      }}
    >
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={wallet.icon} alt="" className="h-7 w-7 rounded-lg" />
      {wallet.name}
      <span className="ml-auto text-xs text-[#94a3ad]">{connecting ? t("Check your wallet…") : t("Connect")}</span>
    </button>
  );
}

function WalletList() {
  const { t, rich } = useText();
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
          <a className={cls.outline} href={phone.phantom}>{t("Open in Phantom")}</a>
          <a className={cls.outline} href={phone.solflare}>{t("Open in Solflare")}</a>
        </>
      )}
      {wallets.length === 0 && !phone && (
        <p className="text-sm leading-relaxed text-[#aab7c0]">
          {rich("We didn't find a wallet in this browser. If you want one, <a>get Phantom</a>, then reload this page.", { a: (c) => <a className={cls.link} href="https://phantom.com/download" target="_blank" rel="noreferrer">{c}</a> })}
        </p>
      )}
      {problem && <Note tone="bad">{problem}</Note>}
    </div>
  );
}

/** Two doors, one app. Email first, because it needs nothing installed. */
export function SignIn({ title }: { title?: string }) {
  const { t } = useText();
  const [showWallets, setShowWallets] = useState(false);
  if (!PRIVY_APP_ID)
    return (
      <Card title={title ?? t("Get started")}>
        <p className="text-sm text-[#aab7c0]">{t("Connect the wallet you already use.")}</p>
        <WalletList />
        <p className="text-xs text-[#94a3ad]">{t("Email sign-in is coming soon.")}</p>
      </Card>
    );
  return (
    <Card title={title ?? t("Get started")}>
      <p className="text-sm text-[#aab7c0]">{t("New here? Use your email. Nothing to install, nothing to memorise.")}</p>
      <EmailForm />
      <div className="flex items-center gap-3 text-xs text-[#94a3ad]"><span className="h-px flex-1 bg-[#23264a]" />{t("or")}<span className="h-px flex-1 bg-[#23264a]" /></div>
      {showWallets ? <WalletList /> : <button className={cls.outline} onClick={() => setShowWallets(true)}>{t("I already have a wallet")}</button>}
    </Card>
  );
}

/** Shows the page when signed in, or the two doors when not. */
export function NeedsAccount({ why, children }: { why: string; children: ReactNode }) {
  const { session } = useSession();
  return session ? <>{children}</> : <SignIn title={why} />;
}
