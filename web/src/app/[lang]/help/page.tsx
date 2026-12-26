import Link from "@/components/Link";
import { InstallApp } from "@/components/InstallApp";
import { Card, PageTitle } from "@/components/ui";
import { type LangParams, textFor } from "@/i18n/server";
import { PRIVY_APP_ID } from "@/lib/config";

const QA: [string, string][] = [
  ["Is this real money?", "No. This is a test version. Everything here is play money, so feel free to try things."],
  ["What is a credit?", "It's what you spend in this app. One credit splits one bill. Credits stay on your account: they can't be sent to anyone else."],
  ...((PRIVY_APP_ID
    ? [
        ["How do I sign in?", "Enter your email and type in the code we send you. There's no password. Use the same email next time to find your balance."],
        ["Can I take my account with me?", "Yes. Go to Account and choose Export my key. Anyone who has that key controls your account, so never share it, not even with us."],
      ]
    : [["How do I sign in?", "Connect the wallet you already use. Email sign-in is coming soon."]]) as [string, string][]),
  ["Can I pay with mobile money?", "You can try it. It runs on MTN's test system, so no real shillings leave your phone and no prompt arrives. We send your number to MTN and don't keep it."],
  ["Can I send money to a phone?", "You can try it with Rwanda and Uganda. It runs on MTN's test system, so nothing reaches the phone. If MTN can't deliver it, your money comes back by itself."],
  ["Who holds a savings group's money?", "A program on the public record, not a person. It only pays the member whose turn it is, so nobody can walk off with the pot, not even whoever started the group. While this is a test, we can still update that program ourselves."],
  ["How do supplier bills work?", "A supplier sends you a bill as a link. We compare their account number with your approved suppliers and check that you haven't already paid it. Nothing is paid until you press Approve. Your bills and suppliers are kept on this device only."],
  ["How do collections work?", "You name the cause and share one link. Everyone with the link sees the total and the number of contributions, but not who gave or how much each. The money goes straight to the organiser, who can stop the collection at any time. We can't return it, so only give if you know who sent the link."],
  ["Can I use less data?", "Yes. Turn on \"Use less data\" at the bottom of any page. It leaves out the pictures and special fonts. Everything still works the same."],
  ["Do I pay extra fees?", "When the page says \"We cover them\", you only pay the price on the button."],
  ["I paid but didn't get my result", "Open Split a bill again on the same device, signed in to the same account. If a payment went through, you'll see \"Get your result\". You won't be charged twice."],
  ["What is a receipt?", "Every payment gets a public record that nobody can change. \"See receipt\" opens it."],
];

export default async function Page({ params }: LangParams) {
  const { t, rich } = textFor((await params).lang);
  return (
    <div className="flex flex-col gap-5">
      <PageTitle title={t("Help")}>{t("Short answers, no jargon.")}</PageTitle>
      <Card>
        <div className="divide-y divide-[#23264a]">
          {QA.map(([q, a]) => (
            <details key={q} className="py-3">
              <summary className="cursor-pointer text-sm font-medium text-white marker:text-[#0af0f5]">{t(q)}</summary>
              <p className="mt-2 text-sm leading-relaxed text-[#aab7c0]">{t(a)}</p>
            </details>
          ))}
        </div>
      </Card>
      <div id="install" className="scroll-mt-24"><InstallApp /></div>
      <Card title={t("Want the full story?")}>
        <p className="text-sm text-[#aab7c0]">{rich("<a>How it works</a> explains each step, with real test payments you can check.", { a: (c) => <Link className="text-[#38c8ff] underline" href="/docs">{c}</Link> })}</p>
      </Card>
      <Card title={t("Still stuck?")}>
        <p className="text-sm text-[#aab7c0]">{rich("Message us on <a>WhatsApp</a>.", { a: (c) => <a className="text-[#38c8ff] underline" href="https://wa.me/256742701202" target="_blank" rel="noreferrer">{c}</a> })}</p>
      </Card>
    </div>
  );
}
