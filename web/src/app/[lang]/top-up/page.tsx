"use client";
import { useState } from "react";
import Link from "@/components/Link";
import { signature } from "@solana/kit";
import { CopyNumber } from "@/components/CopyNumber";
import { MobileMoney } from "@/components/MobileMoney";
import { MoveStatus } from "@/components/MoveStatus";
import { NeedsAccount } from "@/components/SignIn";
import { Card, Note, PageTitle, cls } from "@/components/ui";
import { topUpInstruction, waitForConfirmation } from "@/lib/chain";
import { MIN_SPONSORED_TOP_UP } from "@/lib/config";
import { FriendlyError, toProblem } from "@/lib/errors";
import { formatUnits, parseUnits, usd } from "@/lib/format";
import { quote } from "@/lib/quote";
import { useData } from "@/state/data";
import { useSession } from "@/state/session";
import { useMove } from "@/state/useMove";
import { useText } from "@/i18n/client";

const PACKS = ["1", "2", "5"];

function GetTestMoney() {
  const { t, rich, tr } = useText();
  const { session } = useSession();
  const { rpc, testMoney, balances, refresh } = useData();
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const ask = async () => {
    if (!rpc || !session) return;
    setBusy(true);
    setProblem(null);
    try {
      const res = await fetch("/api/test-money", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ address: session.address }) });
      const body = await res.json();
      if (!res.ok) throw new FriendlyError(body.problem);
      await waitForConfirmation(rpc, signature(body.signature));
      refresh();
    } catch (e) {
      setProblem(toProblem(e).message);
      setBusy(false);
    }
  };
  return (
    <Card title={t("First, get some test money")}>
      {testMoney && balances && !balances.hasUsdcAccount ? (
        <>
          <p className="text-sm text-[#aab7c0]">{t("This is a test version, so we give you $2 of play money to try it with.")}</p>
          <button className={cls.primary} disabled={busy} onClick={ask}>{busy ? t("Adding your money…") : t("Give me $2 of test money")}</button>
        </>
      ) : (
        <ol className="flex list-decimal flex-col gap-3 pl-5 text-sm text-[#d5dde2]">
          <li>{t("Copy your account number.")}<div className="mt-2"><CopyNumber value={session!.address} /></div></li>
          <li>{rich("<a>Open the free test money page</a>, choose <b>USDC</b> and <b>Solana Devnet</b>, paste your number and send.", {
            a: (c) => <a className={cls.link} href="https://faucet.circle.com" target="_blank" rel="noreferrer">{c}</a>, b: (c) => <strong>{c}</strong>,
          })}</li>
          <li>{rich("Come back here and <a>check again</a>.", { a: (c) => <button className={cls.link} onClick={refresh}>{c}</button> })}</li>
        </ol>
      )}
      {problem && <Note tone="bad">{tr(problem)}</Note>}
    </Card>
  );
}

function TopUp() {
  const { t, rich } = useText();
  const { shop, balances, status, sponsor, mobileMoney } = useData();
  const [amount, setAmount] = useState("1");
  const [bought, setBought] = useState("");
  const move = useMove();

  if (status === "closed") return <Note tone="bad">{t("The shop isn't open yet. Please come back soon.")}</Note>;
  if (status === "error") return <Note tone="bad">{t("We can't reach the network right now. Please reload in a moment.")}</Note>;
  if (!shop || !balances) return <Note tone="wait">{t("Loading your balance…")}</Note>;

  const quoteFor = (units: bigint) => quote(units, shop.creditsPerUsdc, shop.usdcDecimals, shop.creditDecimals);
  const credits = (v: bigint) => formatUnits(v, shop.creditDecimals);
  const units = parseUnits(amount, shop.usdcDecimals);
  const q = units ? quoteFor(units) : null;
  const finished = move.state.step === "done";
  const short = units !== null && units > balances.usdc;
  const tooSmall = !!sponsor && units !== null && units < MIN_SPONSORED_TOP_UP;

  const pay = async () => {
    if (!units || !q) return;
    setBought(credits(q.credits));
    // The quote is sent as the minimum, so a price change can never short the buyer.
    await move.run((payer, user) => topUpInstruction(shop, payer, user, units, q.credits));
  };

  return (
    <>
      {balances.usdc < MIN_SPONSORED_TOP_UP && !finished && !move.busy && <GetTestMoney />}
      {mobileMoney && <MobileMoney shop={shop} />}
      <Card title={t("Choose an amount")} right={<span className="text-sm text-[#aab7c0]">{rich("You have <b>{dollars}</b>", { b: (c) => <strong className="text-white">{c}</strong> }, { dollars: usd(balances.usdc, shop.usdcDecimals) })}</span>}>
        <div className="grid grid-cols-3 gap-2" role="group" aria-label={t("Amount")}>
          {PACKS.map((p) => (
            <button key={p} aria-pressed={amount === p} disabled={move.busy} onClick={() => { setAmount(p); move.reset(); }}
              className={`flex flex-col items-center rounded-2xl border py-3 transition ${amount === p ? "border-[#0af0f5] bg-[#0af0f5]/10" : "border-[#23264a] bg-[#02020c]/80 hover:border-[#0af0f5]/45"}`}>
              <span className="text-xl font-semibold text-white">${p}</span>
              <span className="text-xs text-[#aab7c0]">{t("{credits} credits", { credits: credits(quoteFor(parseUnits(p, shop.usdcDecimals)!).credits) })}</span>
            </button>
          ))}
        </div>
        <label className="flex items-center gap-3 text-sm text-[#aab7c0]">{t("Other amount")}
          <span className="flex flex-1 items-center rounded-xl border border-[#23264a] bg-[#02020c]/80 px-3 focus-within:border-[#0af0f5]">$
            <input inputMode="decimal" value={amount} disabled={move.busy} onChange={(e) => { setAmount(e.target.value); move.reset(); }} className="w-full bg-transparent px-1 py-2.5 text-white outline-none" />
          </span>
        </label>
        {!q || q.credits === 0n ? <Note tone="bad">{t("Enter an amount like 1 or 2.50.")}</Note>
          : tooSmall ? <Note tone="bad">{t("The smallest top-up is $1.")}</Note>
          : short && !finished && !move.busy ? <Note tone="plain">{t("That's more than you have.")}</Note> : null}
        {shop.paused && <Note tone="bad">{t("Top-ups are paused for a moment. Please come back soon.")}</Note>}
        <button className={cls.primary} onClick={pay} disabled={move.busy || !q || q.credits === 0n || short || tooSmall || shop.paused}>
          {move.busy ? t("One moment…") : q && q.credits > 0n ? t("Pay {dollars} for {credits} credits", { dollars: usd(q.charged, shop.usdcDecimals), credits: credits(q.credits) }) : t("Pay")}
        </button>
        {sponsor && <p className="text-center text-xs text-[#94a3ad]">{t("No extra fees. We cover them.")}</p>}
        <MoveStatus state={move.state} done={t("{credits} credits added.", { credits: bought })} />
        {finished && <Link href="/split" className={cls.outline}>{t("Now split a bill")}</Link>}
      </Card>
    </>
  );
}

export default function Page() {
  const { t } = useText();
  return (
    <div className="flex flex-col gap-5">
      <PageTitle title={t("Top up")}>{t("Credits are what you spend in this app. One credit splits one bill.")}</PageTitle>
      <NeedsAccount why={t("Sign in to top up")}><TopUp /></NeedsAccount>
    </div>
  );
}
