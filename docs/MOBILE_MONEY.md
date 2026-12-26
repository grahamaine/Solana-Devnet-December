# Mobile money (test)

Two features on MTN's test system: topping up in shillings, and [sending to a phone](#sending-to-a-phone).

Someone in Uganda picks UGX 5,000 or 10,000, types a phone number and gets devnet USDC, which one more tap turns into
credits. It uses MTN MoMo's **test system** with the same calls as the [Pamoja](https://github.com/grahamaine/Pamoja) dapp.
No real shillings move, no phone rings, and MTN approves the payment by itself.

## Switch it on

It stays hidden until these three are set in Vercel (Settings, Environment Variables), followed by a redeploy.

| Name | Where it comes from |
|---|---|
| `MTN_SUBSCRIPTION_KEY` | [momodeveloper.mtn.com](https://momodeveloper.mtn.com), your Collections subscription, "Primary key" |
| `MTN_API_USER`, `MTN_API_KEY` | printed by the script below |

```bash
cd web
read -rs MTN_SUBSCRIPTION_KEY && export MTN_SUBSCRIPTION_KEY   # paste the key, press Enter; nothing is shown
npm run mtn:setup
```

Pamoja's three values work here too if you still have them. Keep them out of chat and out of the repository.

## How it works

1. `POST /api/mobile-money` checks the pot and the daily limit, asks MTN to collect the money, and returns an order sealed by the server.
2. The page sends the order to `POST /api/mobile-money/status`. The server asks MTN; it never takes the browser's word for it.
3. Once MTN says it was paid in full, the sponsor wallet sends the USDC. The user then buys credits as usual, because only the
   credits program can create them.

**Paid once.** The payout also creates a small on-chain account named after the order, in the same transaction. That account
can't be created twice, so neither can the payout. It holds one byte of data, which only its creator can give it, so nobody
can fake it by mentioning the address or sending SOL to it. There is no database.

**Limits.** Two mobile money top-ups per account per day, inside the sponsor's existing limits. The dollars come from the same
small pot as the free test money, and new accounts are free to make, so the pot is the real cap. Refuses mainnet USDC and any
MTN system other than the test one.

**Rate.** Fixed at 4,327 shillings to the dollar (25 Dec 2026), in `web/src/lib/mobile-money.ts`. MTN's test system only accepts
euros, so 5,000 shillings goes to MTN as "5000 EUR".

**Phone numbers** go to MTN and are not stored by us. MTN's test numbers always give the same answer: `56733123453` paid,
`46733123450` failed, `46733123454` waiting.

## Sending to a phone

Someone pays $1 or $2 of test USDC, and a phone in Rwanda or Uganda is paid in francs or shillings. MTN runs no mobile money in
Kenya or Tanzania, so those need another provider.

MTN's **Disbursements** product has its own key. Subscribe to it on the same site, then:

```bash
cd web
read -rs MTN_SUBSCRIPTION_KEY && export MTN_SUBSCRIPTION_KEY   # paste the Disbursements "Primary key" this time
npm run mtn:setup -- payout
```

Add `MTN_PAYOUT_SUBSCRIPTION_KEY`, `MTN_PAYOUT_API_USER` and `MTN_PAYOUT_API_KEY` in Vercel and redeploy.

1. `POST /api/send` checks the request and builds the payment: the user's dollars to the sponsor wallet, plus the order's marker.
2. The user signs it. `POST /api/send/pay` adds the sponsor's signature only if it is byte for byte the payment we built.
3. `POST /api/send/status` looks for the marker on-chain. Only then does it ask MTN to pay the phone, using the order's own
   reference. MTN refuses the same reference twice, so asking again can't pay twice.
4. If MTN says it failed, the dollars go back to the user, once, by the same marker rule.

**Limits.** Five a day per account. The dollars land in the sponsor wallet, so sending refills the test pot.
**Rate.** Fixed at 1,479 Rwandan francs to the dollar (Dec 2026).

**If the page is closed** after paying, the order waits on that device and finishes on the next visit to `/send`. Nothing
finishes it in the background, and clearing the browser's storage loses it. A real version needs a server job for this.

## Not real yet

Moving real money needs a registered business approved by MTN, a live rate, a background job, and legal advice in each country.

## Tests

The first top-up through MTN itself worked on the live site on 26 Dec 2026: UGX 10,000 became $2.31. Sending to a phone has not
been run against MTN yet.

`npm run test:mobile-money` uses a stand-in for MTN on your own machine. It pays, fails, claims twice, claims six times at
once, edits an order, underpays, and tries to drain the pot. `npm run test:send` sends, refunds, and tries to fake a payment, reuse one, swap orders and
change a signed payment. `scripts/test-localnet.sh web` sets it all up.
