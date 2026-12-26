# Criteria: 2026 · P1 · Solana Devnet December Credits

Encode has not published judging criteria for the Solana Bootcamp December: it is a self-paced course with weekly checkpoints, not a judged hackathon. The criteria below are Encode's own words about what each part must deliver, copied from their emails. Weeks 1 to 4 also have a "Done when" list in Encode's slide decks, copied below. Weeks 5 and 6 have only their titles so far; add each week's list here word for word when its brief arrives.

**Sources:** Encode Club email "Online at Encode in Dec" (4 Dec 2026) and Giles Mallinson's email "Two weeks in, and week three is where the money side stops being one payment" (11 Dec 2026), and the Solana Bootcamp slide decks 01 to 04.

Scores are as of 26 Dec 2026. Evidence was first gathered against commit [6ff9e23](https://github.com/grahamaine/Solana-Devnet-December/tree/6ff9e23). Evidence links to 82fd52f are kept where that file has not changed.

| Criterion (from the brief) | How we meet it | Evidence link | Score 1-5 |
|---|---|---|---|
| "Every exercise ends with something you deploy to devnet, so you finish with a portfolio of real Solana programs rather than a certificate." | Both programs are on devnet: credits (deployed and initialized, 25 Dec) and pay_receivers. | [credits on devnet](https://explorer.solana.com/address/6MtcqRb71Teug8v2nNbYqmGtvZzu54LWuxaZBLLEkXsW?cluster=devnet), [deployments/devnet.json](https://github.com/grahamaine/Solana-Devnet-December/blob/6ff9e23/deployments/devnet.json), [pay_receivers on devnet](https://explorer.solana.com/address/7AGWqJLjiiML25geh5cXeYRnQ3U2kGKZb7PYHEXeDNE1?cluster=devnet) | 4 |
| "*Coverage:* tokens, program development, DeFi, NFTs and frontend integration." | Tokens (Token-2022 credits), two Anchor programs, Next.js front end on Solana Kit. Treasury and pricing are light DeFi. No NFTs in this repo. | [programs/](https://github.com/grahamaine/Solana-Devnet-December/blob/82fd52f/programs), [web/](https://github.com/grahamaine/Solana-Devnet-December/blob/82fd52f/web) | 3 |
| "it checks payments properly instead of trusting the client" | Server checks the program event and token balance changes, buyer, treasury, age and replay. Tested on localnet. `yarn verify` has not been run against the first devnet purchase yet. | [app/verifyPurchase.ts](https://github.com/grahamaine/Solana-Devnet-December/blob/82fd52f/app/verifyPurchase.ts), [tests/credits.ts](https://github.com/grahamaine/Solana-Devnet-December/blob/82fd52f/tests/credits.ts) | 4 |
| "it moves USDC from inside your own program by calling the Token Program" | `buy_credits` calls `transfer_checked` on the Token Program into a PDA-owned treasury. Run on devnet on 25 Dec: 1 USDC moved into the treasury. | [first devnet purchase](https://explorer.solana.com/tx/242DKEZFQm66oMUmhKF7wPxGjyH12bMgzyLK9U1kcvxFEeScgkc861ZC84e9qZxv2StWivufDgo2BWYWYSAJM9dm?cluster=devnet), [buy_credits.rs](https://github.com/grahamaine/Solana-Devnet-December/blob/82fd52f/programs/credits/src/instructions/buy_credits.rs) | 4 |
| "A buy_credits instruction that takes USDC and adds credit in one transaction" | USDC in and credits minted in the same instruction, with a slippage guard and attack tests. Done on devnet on 25 Dec: 1 USDC in and 100 credits out in one transaction. | [first devnet purchase](https://explorer.solana.com/tx/242DKEZFQm66oMUmhKF7wPxGjyH12bMgzyLK9U1kcvxFEeScgkc861ZC84e9qZxv2StWivufDgo2BWYWYSAJM9dm?cluster=devnet), [buy_credits.rs](https://github.com/grahamaine/Solana-Devnet-December/blob/82fd52f/programs/credits/src/instructions/buy_credits.rs), [tests/credits.ts](https://github.com/grahamaine/Solana-Devnet-December/blob/82fd52f/tests/credits.ts) | 4 |
| "A Token-2022 token on devnet, connected to what you already built" | NonTransferable mint with on-mint metadata, made by `yarn create-mint`. Live on devnet and set as the credits program's mint. | [credit mint on devnet](https://explorer.solana.com/address/9zigCgCmiCj8zBxFBdrt7qpzwFaRwYf8Ckv3VscJG3aX?cluster=devnet), [scripts/create-credit-mint.ts](https://github.com/grahamaine/Solana-Devnet-December/blob/82fd52f/scripts/create-credit-mint.ts), [metadata/credit.json](https://github.com/grahamaine/Solana-Devnet-December/blob/82fd52f/metadata/credit.json) | 4 |
| "A mint authority decision you can explain out loud" / "Write down who controls it and why before you move on." | Written decision: program PDA holds mint authority, no freeze authority; a test proves nobody else can mint. | [docs/MINT_AUTHORITY.md](https://github.com/grahamaine/Solana-Devnet-December/blob/82fd52f/docs/MINT_AUTHORITY.md), [tests/credits.ts](https://github.com/grahamaine/Solana-Devnet-December/blob/82fd52f/tests/credits.ts) | 5 |
| "Week 4: Real Users" | Email or wallet sign-in, beginner pages, and server-paid fees, live since 25 Dec. First live [bill split](https://explorer.solana.com/tx/6H1eqkCav3eZuxHUgSaFMBM2GSVSA14uVffNskyFKHgKYwy7tY5QMgoXeGW6QDjtHqinTZpYcTQ32EYNJEcpGa3?cluster=devnet) on 26 Dec. User test sheet still empty. | [sponsored top-up](https://explorer.solana.com/tx/5G2yt69R37J8W2frgnms26AB1Zzv4wQ83kWxYGbLv4Mg5qEoXnGarjSJbSLgaWoKianEruBywSmEDPyBz9qvkSTM?cluster=devnet), [docs/FEE_SPONSOR.md](https://github.com/grahamaine/Solana-Devnet-December/blob/82fd52f/docs/FEE_SPONSOR.md), [docs/USER_TEST.md](https://github.com/grahamaine/Solana-Devnet-December/blob/82fd52f/docs/USER_TEST.md) | 2 |
| "Week 5: Agents as Customers" | Not started (opens 29 Dec). | none | 1 |
| "Week 6: Launch" | Not started (opens 29 Dec). | none | 1 |

**To reach 4/5 on every row by 15 Jan 2027 (Stage 6):** run `yarn verify` on a new devnet purchase, run the user test, then build weeks 5 and 6.

## "Done when" lists from the decks

Copied word for word.

### Week 1 · Get paid

| Done when | Where we are | Evidence |
|---|---|---|
| "You've written one paragraph on your app: what it sells, to whom, at what price." | Yes | [README](https://github.com/grahamaine/Solana-Devnet-December/blob/main/README.md) |
| "Your route returns 402 with a price when called without payment." | Yes, on the live site | [docs/X402.md](https://github.com/grahamaine/Solana-Devnet-December/blob/main/docs/X402.md), [test-x402.ts](https://github.com/grahamaine/Solana-Devnet-December/blob/main/web/scripts/test-x402.ts) |
| "Your buyer script pays in devnet USDC and gets the data." | Yes, against the live site on 26 Dec | [the payment](https://explorer.solana.com/tx/3J58xhAnC2LLLp26VvXyJnsC8PdnMy8eFPgayvnokALVWN9zx2q5UTjV6bYGhVaxWdDqZDcZ7uGrwAJ9LDmX19Y7?cluster=devnet), [buyer.ts](https://github.com/grahamaine/Solana-Devnet-December/blob/main/web/scripts/buyer.ts) |
| "You've found the payment on the explorer and can point to the sender, receiver and amount." | Yes: 0.01 USDC, from the buyer (8.99 to 8.98 USDC) to the credits treasury (2.01 to 2.02 USDC), as printed by the buyer script | [the payment](https://explorer.solana.com/tx/3J58xhAnC2LLLp26VvXyJnsC8PdnMy8eFPgayvnokALVWN9zx2q5UTjV6bYGhVaxWdDqZDcZ7uGrwAJ9LDmX19Y7?cluster=devnet) |
| "You can explain accounts, token accounts and transactions without notes." | Yours to tick |  |
| "Your code is on GitHub, with keys kept out of it." | Yes. A gitleaks scan of the history on 26 Dec found nothing | [.gitignore](https://github.com/grahamaine/Solana-Devnet-December/blob/main/.gitignore) |

### Week 2 · Your own program

| Done when | Where we are | Evidence |
|---|---|---|
| "Your program has top_up and spend , with credits stored at a per-user PDA." | Done the week 3 way: `buy_credits` and `spend_credits`, with the balance in each user's own Token-2022 account, whose address is also derived from the wallet | [programs/credits](https://github.com/grahamaine/Solana-Devnet-December/blob/main/programs/credits/src/lib.rs) |
| "At least four attack tests, all failing the way they should, plus a happy-path test." | Yes | [tests/credits.ts](https://github.com/grahamaine/Solana-Devnet-December/blob/main/tests/credits.ts) |
| "It's deployed to devnet and you've found the program and a credits account on the explorer." | Yes | [credits on devnet](https://explorer.solana.com/address/6MtcqRb71Teug8v2nNbYqmGtvZzu54LWuxaZBLLEkXsW?cluster=devnet) |
| "A paid x402 top-up on your server adds credits on-chain." | **Not built, on purpose.** Week 3 replaces it: only the program can create credits, so no server is trusted with that | [docs/X402.md](https://github.com/grahamaine/Solana-Devnet-December/blob/main/docs/X402.md#how-it-relates-to-credits) |
| "You can explain what a PDA is and why your program can find a balance without a database." | Yours to tick |  |

### Week 3 · Money

| Done when | Where we are | Evidence |
|---|---|---|
| "Your server checks mint, recipient, amount and success before trusting a payment." | Yes | [verifyPurchase.ts](https://github.com/grahamaine/Solana-Devnet-December/blob/main/app/verifyPurchase.ts), [api/use](https://github.com/grahamaine/Solana-Devnet-December/blob/main/web/src/app/api/use/route.ts) |
| "buy_credits moves USDC by CPI and adds credits in one transaction, with attack tests." | Yes | [buy_credits.rs](https://github.com/grahamaine/Solana-Devnet-December/blob/main/programs/credits/src/instructions/buy_credits.rs) |
| "Your Token-2022 mint exists on devnet with the extensions you chose, and your app uses it." | Yes | [credit mint](https://explorer.solana.com/address/9zigCgCmiCj8zBxFBdrt7qpzwFaRwYf8Ckv3VscJG3aX?cluster=devnet) |
| "Your mint authority is a deliberate choice, written in the README and visible on the explorer." | Yes | [docs/MINT_AUTHORITY.md](https://github.com/grahamaine/Solana-Devnet-December/blob/main/docs/MINT_AUTHORITY.md), summarised in the README |
| "You can explain mint, token account, ATA, decimals and CPI without notes." | Yours to tick |  |

### Week 4 · Real users

| Done when | Where we are | Evidence |
|---|---|---|
| "Your frontend reads balances and credits with Solana Kit and shows them clearly." | Yes | [chain.ts](https://github.com/grahamaine/Solana-Devnet-December/blob/main/web/src/lib/chain.ts) |
| "Users can top up and spend from the page, with every state designed." | Yes, both done on the live site | [useMove.ts](https://github.com/grahamaine/Solana-Devnet-December/blob/main/web/src/state/useMove.ts) |
| "Both sign-in doors work: connect a wallet, or email with an embedded wallet." | Email works on the live site (screenshot, 26 Dec), including a mobile money top-up. **Connecting a wallet on the live site isn't recorded yet** | [SignIn.tsx](https://github.com/grahamaine/Solana-Devnet-December/blob/main/web/src/components/SignIn.tsx) |
| "Your server pays fees, and only for your own program's transactions." | Yes | [docs/FEE_SPONSOR.md](https://github.com/grahamaine/Solana-Devnet-December/blob/main/docs/FEE_SPONSOR.md) |
| "A non-crypto friend topped up and used your app without asking you anything." | **Not done** | [docs/USER_TEST.md](https://github.com/grahamaine/Solana-Devnet-December/blob/main/docs/USER_TEST.md) |
