# Collections (test money)

One link to gather money for school fees, a wedding, a funeral or a hospital bill. The organiser names the cause and, if they
like, a target in shillings, then shares the link on WhatsApp. People open it on a phone and give by mobile money, with no
account, or from their balance. Everything runs on devnet and MTN's test system, and the page says so at the top.

## Who sees what

| | Anyone with the link | The organiser |
|---|---|---|
| Title, organiser's name, message, target | yes | yes |
| Total and number of contributions | yes | yes |
| Each amount and time | not shown | yes, with a short code |
| Who gave | not shown | only if that person sends their code, by WhatsApp |

Payments are on Solana's public record, so a determined person can look up amounts and account numbers there. A mobile money
contribution comes from the app's own wallet, so it doesn't show who gave. Names and phone numbers are never written to Solana.

## How it works

1. `POST /api/collect` returns a code that holds the details, sealed with a server secret. That code is the link: `/c/<code>`. There
   is no database. Editing any part, such as the account that gets paid, breaks the seal and the page won't open.
2. **From a balance:** `POST /api/collect/give` builds a payment straight to the organiser. The contributor signs it, and
   `POST /api/collect/submit` covers the fee only if it is exactly that payment.
3. **By mobile money:** `POST /api/collect/phone` asks MTN to collect the shillings. `POST /api/collect/phone/status` checks with MTN,
   then the sponsor wallet sends the organiser the dollars, once per payment.
4. Every contribution names an address made from the collection's reference. `POST /api/collect/progress` looks those up and adds the
   dollars that really reached the organiser. Payments that others send while naming that address don't count.
5. **Stopping** needs the organiser's signature and leaves a permanent on-chain mark. A phone payment already made still arrives.

The money goes straight to the organiser. The app never holds it and can't return it, even if the target isn't reached.

## Limits

- UGX 1,000 to 10,000 by mobile money and up to 1,000,000 from a balance, at the app's fixed test rate.
- Five mobile money contributions a day per organiser, because the dollars come from the small test pot.
- The total covers the latest 100 payments, then says "at least". More than that needs a database.
- The organiser's name is whatever they typed. Nothing proves it, so the page says to give only if you know who sent the link.
- The organiser's own list of links stays on their device. On another device, they open the link they shared.
- If someone pays by phone and never reopens the page, the organiser isn't credited. A real version needs a server job.
- If `SPONSOR_SECRET_KEY` changes, existing links stop opening.

Tests: `npm run test:collections`, or `scripts/test-localnet.sh web` for everything.
