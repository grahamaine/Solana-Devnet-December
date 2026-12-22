"use client";
// Email sign-in with an embedded wallet (Privy). Loaded only when NEXT_PUBLIC_PRIVY_APP_ID is set,
// next to the app rather than around it, so the page never waits for it.
import { useEffect, useMemo, useRef } from "react";
import { PrivyProvider, useLoginWithEmail, usePrivy } from "@privy-io/react-auth";
import { useCreateWallet, useExportWallet, useSignTransaction, useWallets } from "@privy-io/react-auth/solana";
import { type TransactionModifyingSigner, address, getTransactionDecoder, getTransactionEncoder } from "@solana/kit";
import { CHAIN, PRIVY_APP_ID } from "@/lib/config";
import type { EmailDoor, Session } from "./types";

function Bridge({ onChange }: { onChange: (door: EmailDoor) => void }) {
  const { ready, authenticated, user, logout } = usePrivy();
  const { sendCode, loginWithCode } = useLoginWithEmail();
  const { wallets, ready: walletsReady } = useWallets();
  const { createWallet } = useCreateWallet();
  const { signTransaction } = useSignTransaction();
  const { exportWallet } = useExportWallet();
  const wallet = authenticated ? wallets[0] : undefined;

  // Privy may hand out new function identities on each render; keep the latest without re-publishing.
  const fns = useRef({ sendCode, loginWithCode, signTransaction, exportWallet, logout, createWallet });
  fns.current = { sendCode, loginWithCode, signTransaction, exportWallet, logout, createWallet };

  // Every email user gets exactly one account, even if automatic creation was interrupted.
  const creating = useRef(false);
  useEffect(() => {
    if (!authenticated) creating.current = false;
    if (!authenticated || !walletsReady || wallet || creating.current) return;
    creating.current = true;
    const t = setTimeout(() => fns.current.createWallet().catch(() => {}), 2500); // automatic creation goes first
    return () => { clearTimeout(t); creating.current = false; };
  }, [authenticated, walletsReady, wallet]);

  const email = user?.email?.address ?? "Email account";
  const session = useMemo<Session | null>(() => {
    if (!wallet) return null;
    const owner = address(wallet.address);
    const signer: TransactionModifyingSigner = {
      address: owner,
      modifyAndSignTransactions: async (txs) =>
        (await Promise.all(
          txs.map(async (tx) => {
            const { signedTransaction } = await fns.current.signTransaction({
              transaction: new Uint8Array(getTransactionEncoder().encode(tx)),
              wallet,
              chain: CHAIN,
              // Our own button already says exactly what will be paid.
              options: { uiOptions: { showWalletUIs: false } },
            });
            const signed = getTransactionDecoder().decode(signedTransaction);
            return Object.freeze({ ...tx, messageBytes: signed.messageBytes, signatures: signed.signatures });
          })
        )) as unknown as Awaited<ReturnType<TransactionModifyingSigner["modifyAndSignTransactions"]>>,
    };
    return {
      kind: "email", label: email, address: owner, signer,
      signOut: () => fns.current.logout(),
      exportKey: () => fns.current.exportWallet({ address: wallet.address }),
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [wallet?.address, email]);

  useEffect(() => {
    onChange({
      ready, settingUp: authenticated && !session, session,
      sendCode: (e) => fns.current.sendCode({ email: e }),
      enterCode: (code) => fns.current.loginWithCode({ code }),
    });
  }, [ready, authenticated, session, onChange]);
  return null;
}

export default function PrivyIsland({ onChange }: { onChange: (door: EmailDoor) => void }) {
  return (
    <PrivyProvider
      appId={PRIVY_APP_ID}
      config={{ loginMethods: ["email"], embeddedWallets: { solana: { createOnLogin: "all-users" } }, appearance: { theme: "dark", walletChainType: "solana-only" } }}
    >
      <Bridge onChange={onChange} />
    </PrivyProvider>
  );
}
