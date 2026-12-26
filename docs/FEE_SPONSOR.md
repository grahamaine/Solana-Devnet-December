# Who pays the fees, and how that stays safe

Users never need SOL. The browser builds the transaction with the sponsor as fee payer, the user signs,
`/api/sponsor` checks it, adds the sponsor's signature and sends it.

A fee payer that signs anything gets drained, so [`policy.ts`](../web/src/lib/server/policy.ts) refuses everything except:

- exactly one `buy_credits` or `spend_credits` call to our own program, or one savings group action;
- compute-budget settings (wallets add these), capped at a tiny priority fee;
- exactly two signers, with the user's signature already valid for those exact bytes;
- the sponsor used only as fee payer, and as rent payer on a top-up, a new savings group, a payout or a late payment;
- top-ups of at least $1, so nobody can farm the ~0.002 SOL account deposit.

Savings group deposits are only paid for groups that use the app's USDC, for at most 40 new groups a day
(about 0.01 SOL each, returned when the group is closed).

Limits: 300 sponsored payments a day in total and 20 an hour per user, counted from the chain itself so
restarts don't reset them. Requests arriving at the same instant can slip slightly past a limit, so
also keep only a small balance in the sponsor wallet. That balance is the most you can ever lose.

`cd web && npm run attack` tries to break each rule against a local validator.

The paid feature is checked the same way: `/api/use` reads the payment back from the chain, and the payment's
32-byte memo is a fingerprint of the exact request. One payment unlocks one answer, with no database.
