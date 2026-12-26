import type { Metadata } from "next";
import Link from "@/components/Link";
import { Card, PageTitle, cls } from "@/components/ui";
import { CREDITS_PROGRAM_ID, PAY_RECEIVERS_PROGRAM_ID, explorerAddress, explorerTx } from "@/lib/config";

export const metadata: Metadata = {
  title: "How SolanaSpender works",
  description: "What happens when you sign in, top up and split a bill, with real test payments you can check.",
};

const REPO = "https://github.com/grahamaine/Solana-Devnet-December";

const STEPS: [string, string][] = [
  ["Sign in", "Use your email or a wallet you already have. An email makes an account for you, and only you can approve its payments."],
  ["Top up", "Your dollars go in and credits come out in the same step. If one half fails, neither happens. $1 buys 100 credits."],
  ["Split a bill", "One credit splits one bill. We check your payment on the public record, then show each person's share."],
];

const PROOF: { what: string; amount: string; tx: string }[] = [
  { what: "First credits bought", amount: "$1 for 100 credits", tx: "242DKEZFQm66oMUmhKF7wPxGjyH12bMgzyLK9U1kcvxFEeScgkc861ZC84e9qZxv2StWivufDgo2BWYWYSAJM9dm" },
  { what: "Top-up on this site", amount: "Fee covered by us", tx: "5G2yt69R37J8W2frgnms26AB1Zzv4wQ83kWxYGbLv4Mg5qEoXnGarjSJbSLgaWoKianEruBywSmEDPyBz9qvkSTM" },
  { what: "Bill split on this site", amount: "1 credit, fee covered by us", tx: "6H1eqkCav3eZuxHUgSaFMBM2GSVSA14uVffNskyFKHgKYwy7tY5QMgoXeGW6QDjtHqinTZpYcTQ32EYNJEcpGa3" },
  { what: "Bill split bought by a script", amount: "$0.01", tx: "3J58xhAnC2LLLp26VvXyJnsC8PdnMy8eFPgayvnokALVWN9zx2q5UTjV6bYGhVaxWdDqZDcZ7uGrwAJ9LDmX19Y7" },
];

const SAFETY: [string, string][] = [
  ["Nobody can make free credits", "Only the program can create them, and only while it takes the payment. Our server has no way to do it."],
  ["You approve every payment", "We add the network fee. We can't move your money without your approval."],
  ["One payment, one result", "Each payment is tied to the exact bill you entered, so it can't be faked or reused for another bill."],
  ["What you still trust us with", "We can change the price, pause sales and update the program. That's fine for a test, and would need tighter control with real money."],
];

const DEVELOPERS: [string, string][] = [
  ["Read the code and run it yourself", `${REPO}#readme`],
  ["Pay per request from a script or AI agent", `${REPO}/blob/main/docs/X402.md`],
  ["Who pays the fees, and how that stays safe", `${REPO}/blob/main/docs/FEE_SPONSOR.md`],
  ["Who can create credits, and why", `${REPO}/blob/main/docs/MINT_AUTHORITY.md`],
  ["Mobile money on MTN's test system", `${REPO}/blob/main/docs/MOBILE_MONEY.md`],
  ["How supplier bills are checked and paid once", `${REPO}/blob/main/docs/BILLS.md`],
  ["Paying a list of workers", `${REPO}/blob/main/docs/PAY_WORKERS.md`],
  ["How collection links work, and who sees what", `${REPO}/blob/main/docs/COLLECTIONS.md`],
  ["Credits program on Solana", explorerAddress(CREDITS_PROGRAM_ID)],
  ["Pay receivers program on Solana", explorerAddress(PAY_RECEIVERS_PROGRAM_ID)],
];

const Out = ({ href, children }: { href: string; children: React.ReactNode }) => (
  <a href={href} target="_blank" rel="noreferrer" className={cls.link}>{children}</a>
);

export default function Page() {
  return (
    <div className="flex flex-col gap-5">
      <PageTitle title="How it works">Paying on Solana usually means getting a wallet and buying SOL first. Here you need an email, and we cover the fees.</PageTitle>

      <Card title="Three steps">
        <ol className="flex flex-col gap-4">
          {STEPS.map(([title, text], i) => (
            <li key={title} className="flex gap-3">
              <span className="grid h-7 w-7 shrink-0 place-items-center rounded-full bg-[#0af0f5]/15 text-xs font-semibold text-[#0af0f5]">{i + 1}</span>
              <div>
                <h3 className="text-sm font-medium text-white">{title}</h3>
                <p className="mt-1 text-sm leading-relaxed text-[#aab7c0]">{text}</p>
              </div>
            </li>
          ))}
        </ol>
      </Card>

      <Card title="Real payments you can check">
        <p className="text-sm text-[#aab7c0]">All made with test money on Solana&apos;s test network. Each receipt is public and can&apos;t be changed.</p>
        <ul className="divide-y divide-[#23264a]">
          {PROOF.map((p) => (
            <li key={p.tx} className="flex items-center justify-between gap-4 py-3">
              <div>
                <p className="text-sm text-white">{p.what}</p>
                <p className="mt-0.5 text-sm text-[#aab7c0]">{p.amount}</p>
              </div>
              <span className="shrink-0"><Out href={explorerTx(p.tx)}>See receipt<span className="sr-only">: {p.what}</span></Out></span>
            </li>
          ))}
        </ul>
      </Card>

      <Card title="How your money stays safe">
        <dl className="flex flex-col gap-4">
          {SAFETY.map(([title, text]) => (
            <div key={title}>
              <dt className="text-sm font-medium text-white">{title}</dt>
              <dd className="mt-1 text-sm leading-relaxed text-[#aab7c0]">{text}</dd>
            </div>
          ))}
        </dl>
      </Card>

      <Card title="What this version doesn't do">
        <p className="text-sm leading-relaxed text-[#aab7c0]">It doesn&apos;t use real money. Mobile money runs on MTN&apos;s test system, so no shillings move. Credits can be bought and used, but not sent to other people.</p>
      </Card>

      <Card title="For developers">
        <ul className="flex flex-col gap-3">
          {DEVELOPERS.map(([label, href]) => <li key={href}><Out href={href}>{label}</Out></li>)}
        </ul>
      </Card>

      <p className="text-center text-sm text-[#aab7c0]">Have a question? <Link href="/help" className={`${cls.link} underline`}>Read the Help page</Link></p>
    </div>
  );
}
