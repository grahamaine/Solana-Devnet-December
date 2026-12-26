# Supplier bills (test money)

A supplier makes a bill in shillings and sends it as a link, for example on WhatsApp. The customer opens it, the app checks it,
and nothing is paid until the customer presses **Approve and pay**. The idea comes from [Cord](https://github.com/grahamaine/cord-dapp).

| Check | Why |
|---|---|
| Is the account on my approved list? | A bill can claim any name. Only the account number decides. |
| Known name, different account? | The usual fake-invoice trick. The app says "Stop and check" and offers no pay button. |
| Have I paid this bill number to this account before? | "INV-001" and "inv 001" count as the same bill, whatever the amount. |

## How paying works

1. `POST /api/bills` checks the bill again and builds the payment: the owner's USDC to the supplier, plus an on-chain marker for this
   bill in the same transaction.
2. The owner signs it. `POST /api/bills/pay` covers the fee only if it is byte for byte the payment we built.
3. The marker can't be created twice, so the same bill can't be paid twice, even from another device. Its name is made with a
   server secret, so the public record doesn't show which bill was paid.

## Good to know

- Bills and approved suppliers are kept on the device, not on our server. Clearing the browser removes them. Paid bills are still
  recognised afterwards. The approved list protects the owner from mistakes and fakes; it is their own money, so the server doesn't enforce it.
- The bill sits after the `#` in the link, which browsers don't send to our server. Anyone who has the link can read it.
- The supplier's account must already hold a USDC account (the free test money creates one). We don't pay that deposit for strangers.
- Amounts are in Uganda shillings at the app's fixed test rate. Limit: 20 bills a day.
- If `SPONSOR_SECRET_KEY` changes, bills paid before the change are no longer recognised.

Tests: `npm run test:bills`, or `scripts/test-localnet.sh web` for everything.
