# Mobile money top-ups (test)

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
can't be created twice, so neither can the payout. There is no database.

**Limits.** Two mobile money top-ups per account per day, inside the sponsor's existing limits. The dollars come from the same
small pot as the free test money, and new accounts are free to make, so the pot is the real cap. Refuses mainnet USDC and any
MTN system other than the test one.

**Rate.** Fixed at 4,327 shillings to the dollar (25 Dec 2026), in `web/src/lib/mobile-money.ts`. MTN's test system only accepts
euros, so 5,000 shillings goes to MTN as "5000 EUR".

**Phone numbers** go to MTN and are not stored by us. MTN's test numbers always give the same answer: `56733123453` paid,
`46733123450` failed, `46733123454` waiting.

## Not real yet

Collecting real shillings needs a registered business approved by MTN, a live rate, refunds, and legal advice.

## Tests

`npm run test:mobile-money` uses a stand-in for MTN on your own machine. It pays, fails, claims twice, claims six times at
once, edits an order, underpays, and tries to drain the pot. `scripts/test-localnet.sh web` sets it all up.
