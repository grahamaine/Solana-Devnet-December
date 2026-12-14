"use client";
import { useEffect, useState } from "react";
import { useConnection } from "@solana/wallet-adapter-react";
import { PublicKey } from "@solana/web3.js";
import { TOKEN_2022_PROGRAM_ID, getAccount, getAssociatedTokenAddressSync, getMint } from "@solana/spl-token";
import { usePrograms, findCreditsConfig } from "@/lib/programs";
import { CREDITS_PROGRAM_ID, explorerAddress } from "@/lib/config";
import { formatUnits, parseUnits, shortAddr, toBN } from "@/lib/format";
import { quote } from "@/lib/quote";
import { ProgramCheck } from "./ProgramCheck";
import { TxStatus, useTx } from "./TxStatus";

type CreditsView = {
  admin: PublicKey;
  usdcMint: PublicKey;
  creditMint: PublicKey;
  treasury: PublicKey;
  usdcTokenProgram: PublicKey;
  creditsPerUsdc: bigint;
  paused: boolean;
  totalUsdcReceived: bigint;
  totalCreditsMinted: bigint;
  usdcDecimals: number;
  creditDecimals: number;
  treasuryBalance: bigint;
  myUsdc: bigint;
  myCredits: bigint;
};

/** Token balance of an account, or 0 if the account does not exist yet. */
async function balanceOf(connection: any, address: PublicKey, programId: PublicKey): Promise<bigint> {
  try {
    return (await getAccount(connection, address, "confirmed", programId)).amount;
  } catch {
    return 0n;
  }
}

/** Memo for spend_credits: up to 32 bytes of text, zero-padded. */
function memoBytes(text: string): number[] {
  const bytes = new TextEncoder().encode(text);
  if (bytes.length > 32) throw new Error("Memo is longer than 32 bytes");
  const out = new Array<number>(32).fill(0);
  bytes.forEach((b, i) => (out[i] = b));
  return out;
}

export function CreditsPanel({ refreshKey, onChange }: { refreshKey: number; onChange: () => void }) {
  const { connection } = useConnection();
  const { credits, wallet } = usePrograms();
  const [view, setView] = useState<CreditsView | null>(null);
  const [state, setState] = useState<"loading" | "ready" | "missing" | "error">("loading");
  const [usdcInput, setUsdcInput] = useState("1");
  const [spendInput, setSpendInput] = useState("1");
  const [memo, setMemo] = useState("premium feature");
  const [priceInput, setPriceInput] = useState("");
  const [withdrawInput, setWithdrawInput] = useState("");
  const buy = useTx(onChange);
  const spend = useTx(onChange);
  const admin = useTx(onChange);

  const configPda = findCreditsConfig();

  useEffect(() => {
    (async () => {
      const cfg = await credits.account.config.fetchNullable(configPda);
      if (!cfg) return setState("missing");
      const usdcInfo = await connection.getAccountInfo(cfg.usdcMint);
      if (!usdcInfo) throw new Error("USDC mint not found");
      const usdcTokenProgram = usdcInfo.owner; // classic Token for real USDC, Token-2022 for test USDC
      const [usdcMint, creditMint, treasuryBalance] = await Promise.all([
        getMint(connection, cfg.usdcMint, "confirmed", usdcTokenProgram),
        getMint(connection, cfg.creditMint, "confirmed", TOKEN_2022_PROGRAM_ID),
        balanceOf(connection, cfg.treasury, usdcTokenProgram),
      ]);
      let myUsdc = 0n;
      let myCredits = 0n;
      if (wallet) {
        [myUsdc, myCredits] = await Promise.all([
          balanceOf(
            connection,
            getAssociatedTokenAddressSync(cfg.usdcMint, wallet.publicKey, false, usdcTokenProgram),
            usdcTokenProgram
          ),
          balanceOf(
            connection,
            getAssociatedTokenAddressSync(cfg.creditMint, wallet.publicKey, false, TOKEN_2022_PROGRAM_ID),
            TOKEN_2022_PROGRAM_ID
          ),
        ]);
      }
      setView({
        admin: cfg.admin,
        usdcMint: cfg.usdcMint,
        creditMint: cfg.creditMint,
        treasury: cfg.treasury,
        usdcTokenProgram,
        creditsPerUsdc: BigInt(cfg.creditsPerUsdc.toString()),
        paused: cfg.paused,
        totalUsdcReceived: BigInt(cfg.totalUsdcReceived.toString()),
        totalCreditsMinted: BigInt(cfg.totalCreditsMinted.toString()),
        usdcDecimals: usdcMint.decimals,
        creditDecimals: creditMint.decimals,
        treasuryBalance,
        myUsdc,
        myCredits,
      });
      setState("ready");
    })().catch((e) => {
      console.error(e);
      setState("error");
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [credits, wallet, connection, refreshKey]);

  if (state !== "ready" || !view)
    return (
      <section className="card">
        <h2>Credits</h2>
        <ProgramCheck programId={CREDITS_PROGRAM_ID} name="credits" />
        {state === "loading" && <p>Loading…</p>}
        {state === "error" && <p className="status error">Could not load the credits config. Check the RPC and try Refresh.</p>}
        {state === "missing" && (
          <p>
            Credits are not set up on devnet yet. From the repo root run <code>yarn create-mint</code> and then{" "}
            <code>yarn init-config</code> (see the main README).
          </p>
        )}
      </section>
    );

  const usd = (v: bigint) => formatUnits(v, view.usdcDecimals);
  const cr = (v: bigint) => formatUnits(v, view.creditDecimals);
  const usdcAmount = parseUnits(usdcInput, view.usdcDecimals);
  const q = usdcAmount ? quote(usdcAmount, view.creditsPerUsdc, view.usdcDecimals, view.creditDecimals) : null;
  const isAdmin = !!wallet && wallet.publicKey.equals(view.admin);

  const buyCredits = () =>
    buy.run("Buy credits", async () => {
      if (!wallet || !usdcAmount || !q || q.credits === 0n) throw new Error("Amount too small to buy one credit");
      if (usdcAmount > view.myUsdc) throw new Error("Not enough devnet USDC. Get some at faucet.circle.com");
      return credits.methods
        .buyCredits(toBN(usdcAmount), toBN(q.credits)) // min_credits_out = the quote, so a price change can't short you
        .accountsPartial({
          buyer: wallet.publicKey,
          usdcMint: view.usdcMint,
          creditMint: view.creditMint,
          buyerUsdc: getAssociatedTokenAddressSync(view.usdcMint, wallet.publicKey, false, view.usdcTokenProgram),
          treasury: view.treasury,
          buyerCredits: getAssociatedTokenAddressSync(view.creditMint, wallet.publicKey, false, TOKEN_2022_PROGRAM_ID),
          usdcTokenProgram: view.usdcTokenProgram,
          creditTokenProgram: TOKEN_2022_PROGRAM_ID,
        })
        .rpc();
    });

  const spendCredits = () =>
    spend.run("Spend credits", async () => {
      if (!wallet) return;
      const amount = parseUnits(spendInput, view.creditDecimals);
      if (!amount) throw new Error("Enter an amount above 0");
      if (amount > view.myCredits) throw new Error("You don't have that many credits");
      return credits.methods
        .spendCredits(toBN(amount), memoBytes(memo))
        .accountsPartial({
          owner: wallet.publicKey,
          creditMint: view.creditMint,
          ownerCredits: getAssociatedTokenAddressSync(view.creditMint, wallet.publicKey, false, TOKEN_2022_PROGRAM_ID),
          creditTokenProgram: TOKEN_2022_PROGRAM_ID,
        })
        .rpc();
    });

  return (
    <>
      <section className="card">
        <h2>Credits</h2>
        <p className="muted">
          Pay devnet USDC, get non-transferable credits in the same transaction. Credits are minted by a program PDA,
          so nobody can create them for free.
        </p>
        <ProgramCheck programId={CREDITS_PROGRAM_ID} name="credits" />
        <div className="stats">
          <div>
            <span className="muted">Price</span>
            <strong>{view.creditsPerUsdc.toString()} credits / USDC</strong>
          </div>
          <div>
            <span className="muted">Sales</span>
            {view.paused ? <span className="badge red">paused</span> : <span className="badge green">open</span>}
          </div>
          <div>
            <span className="muted">Your USDC</span>
            <strong>{usd(view.myUsdc)}</strong>
          </div>
          <div>
            <span className="muted">Your credits</span>
            <strong>{cr(view.myCredits)}</strong>
          </div>
        </div>
      </section>

      <section className="card">
        <h2>Buy credits</h2>
        <div className="row">
          <input className="amount" inputMode="decimal" value={usdcInput} onChange={(e) => setUsdcInput(e.target.value)} />
          <span className="muted">USDC</span>
          <button disabled={!wallet || view.paused || buy.busy || !q || q.credits === 0n} onClick={buyCredits}>
            Buy
          </button>
          <a className="button secondary" href="https://faucet.circle.com" target="_blank" rel="noreferrer">
            Get devnet USDC
          </a>
        </div>
        {usdcAmount === null ? (
          <p className="status error">Enter a USDC amount (up to {view.usdcDecimals} decimals).</p>
        ) : q && q.credits > 0n ? (
          <p className="muted">
            You pay <strong>{usd(q.charged)} USDC</strong> and get <strong>{cr(q.credits)} credits</strong>
            {q.charged < usdcAmount && <> ({usd(usdcAmount - q.charged)} USDC dust stays in your wallet)</>}.
          </p>
        ) : (
          <p className="status error">Too small to buy a single credit.</p>
        )}
        <TxStatus status={buy.status} />
      </section>

      <section className="card">
        <h2>Spend credits</h2>
        <p className="muted">Burns your credits to use the premium feature. The memo is stored in the event (max 32 bytes).</p>
        <div className="row">
          <input className="amount" inputMode="decimal" value={spendInput} onChange={(e) => setSpendInput(e.target.value)} />
          <span className="muted">credits</span>
          <input className="grow" maxLength={32} placeholder="Memo" value={memo} onChange={(e) => setMemo(e.target.value)} />
          <button disabled={!wallet || spend.busy || view.myCredits === 0n} onClick={spendCredits}>
            Spend
          </button>
        </div>
        <TxStatus status={spend.status} />
      </section>

      {isAdmin && (
        <section className="card admin">
          <h2>Admin</h2>
          <div className="stats">
            <div>
              <span className="muted">Treasury</span>
              <a href={explorerAddress(view.treasury.toBase58())} target="_blank" rel="noreferrer">
                {shortAddr(view.treasury.toBase58())}
              </a>
            </div>
            <div>
              <span className="muted">Treasury balance</span>
              <strong>{usd(view.treasuryBalance)} USDC</strong>
            </div>
            <div>
              <span className="muted">USDC received (all time)</span>
              {usd(view.totalUsdcReceived)}
            </div>
            <div>
              <span className="muted">Credits minted (all time)</span>
              {cr(view.totalCreditsMinted)}
            </div>
          </div>

          <div className="row">
            <input
              className="amount"
              inputMode="numeric"
              placeholder={view.creditsPerUsdc.toString()}
              value={priceInput}
              onChange={(e) => setPriceInput(e.target.value)}
            />
            <span className="muted">credits / USDC</span>
            <button
              className="secondary"
              disabled={admin.busy || !/^\d+$/.test(priceInput)}
              onClick={() =>
                admin.run("Update price", () =>
                  credits.methods
                    .updateConfig(toBN(BigInt(priceInput)), null)
                    .accountsPartial({ admin: wallet!.publicKey })
                    .rpc()
                )
              }
            >
              Set price
            </button>
            <button
              className="secondary"
              disabled={admin.busy}
              onClick={() =>
                admin.run(view.paused ? "Resume sales" : "Pause sales", () =>
                  credits.methods
                    .updateConfig(null, !view.paused)
                    .accountsPartial({ admin: wallet!.publicKey })
                    .rpc()
                )
              }
            >
              {view.paused ? "Resume sales" : "Pause sales"}
            </button>
          </div>

          <div className="row">
            <input
              className="amount"
              inputMode="decimal"
              placeholder="0"
              value={withdrawInput}
              onChange={(e) => setWithdrawInput(e.target.value)}
            />
            <span className="muted">USDC</span>
            <button
              className="secondary"
              disabled={admin.busy}
              onClick={() =>
                admin.run("Withdraw", async () => {
                  const amount = parseUnits(withdrawInput, view.usdcDecimals);
                  if (!amount) throw new Error("Enter an amount above 0");
                  if (amount > view.treasuryBalance) throw new Error("The treasury doesn't hold that much");
                  return credits.methods
                    .withdraw(toBN(amount))
                    .accountsPartial({
                      admin: wallet!.publicKey,
                      usdcMint: view.usdcMint,
                      treasury: view.treasury,
                      adminUsdc: getAssociatedTokenAddressSync(
                        view.usdcMint,
                        wallet!.publicKey,
                        false,
                        view.usdcTokenProgram
                      ),
                      usdcTokenProgram: view.usdcTokenProgram,
                    })
                    .rpc();
                })
              }
            >
              Withdraw to my wallet
            </button>
          </div>
          <TxStatus status={admin.status} />
        </section>
      )}
    </>
  );
}
