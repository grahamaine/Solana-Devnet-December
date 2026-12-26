# SolanaSpender

[![CI](https://github.com/grahamaine/Solana-Devnet-December/actions/workflows/ci.yml/badge.svg)](https://github.com/grahamaine/Solana-Devnet-December/actions/workflows/ci.yml)

**For people who have never used Solana, and who get stuck needing SOL and a wallet before they can pay: sign in with an email, top up with USDC and split a bill, with every network fee covered.**

**Live on devnet (play money):** https://solana-devnet-december-spender.vercel.app

It sells one thing: a bill split fairly, to the cent. People pay **1 credit** (100 credits for $1). Scripts and AI agents pay **0.01 USDC** per request, with no account. Built for the Encode Club Solana Developer Bootcamp.

- **Two doors in:** email (embedded wallet) or an existing wallet. Same code after sign-in.
- **No SOL needed:** the server pays fees and deposits, and only for our own program. See [`docs/FEE_SPONSOR.md`](docs/FEE_SPONSOR.md).
- **Pay per request:** an [x402](https://docs.x402.org) paywall any script can pay. See [`docs/X402.md`](docs/X402.md).
- **Mobile money (test):** top up in Uganda shillings, or send to a phone in Rwanda or Uganda, through MTN's test system. See [`docs/MOBILE_MONEY.md`](docs/MOBILE_MONEY.md).
- **Savings groups:** a cash round with no treasurer. Members agree the terms, pay the same each round, and a program sends the pot to whoever's turn it is. See [`docs/SAVINGS_GROUPS.md`](docs/SAVINGS_GROUPS.md).
- **Go live:** [`docs/GO_LIVE.md`](docs/GO_LIVE.md). **User test sheet:** [`docs/USER_TEST.md`](docs/USER_TEST.md). **Progress:** [`PIPELINE-PROJECT.md`](PIPELINE-PROJECT.md).

## Not in this version

- Real money or mainnet. Everything runs on Solana devnet.
- Holding or exchanging real shillings. Mobile money top-ups and sending to a phone run on MTN's test system only.
- Trading, swaps, lending or NFTs.
- Sending credits between people. They can only be bought and used.
- A phone app. The website works in a phone browser.

## How the money works

- **`buy_credits`** takes USDC and adds credit in **one transaction**: CPI into the Token Program (USDC in), then CPI into Token-2022 (credits out, signed by a program PDA).
- **Token-2022 credit token** on devnet: **NonTransferable** (points that can't move between wallets), on-mint metadata, no freeze authority.
- **Mint authority decision**: held by a program PDA, so nobody can mint free credits. Full reasoning: [`docs/MINT_AUTHORITY.md`](docs/MINT_AUTHORITY.md).
- **Payments checked properly**: [`app/verifyPurchase.ts`](app/verifyPurchase.ts) verifies a purchase from the chain (program event **and** token balance deltas, buyer, treasury, age, replay), never from what the client says.

## Program

| Instruction | Who | What |
|---|---|---|
| `initialize(credits_per_usdc)` | admin, once | Records USDC mint, credit mint, treasury ATA (owned by config PDA). Rejects a credit mint not controlled by the PDA / with a freeze authority / without NonTransferable. |
| `buy_credits(usdc_amount, min_credits_out)` | anyone | `transfer_checked` USDC → treasury, `mint_to` credits → buyer. Only charges for whole credit units (dust stays with buyer). Slippage guard. |
| `spend_credits(amount, memo)` | credit owner | Burns credits to use the premium feature; emits `CreditsSpent`. |
| `update_config(price?, paused?)` | admin | Change price / pause. Cannot mint. |
| `withdraw(amount)` | admin | USDC treasury → admin ATA. |

PDAs: `config = ["config"]`, `mint_authority = ["mint_authority"]`.
Devnet USDC: `4zMMC9srt5Ri5X14GAgXhaHii3GnPAEERYPJgZJDncDU` (get some at https://faucet.circle.com).

## Run it (WSL / Linux with Solana + Anchor 0.32.1)

```bash
git clone https://github.com/grahamaine/Solana-Devnet-December.git
cd Solana-Devnet-December
yarn install

anchor build
anchor test --provider.cluster localnet   # full test suite on a local validator
```

GitHub runs the program tests, the sponsor attacks, the x402 payments and the mobile money features on every pull request ([`ci.yml`](.github/workflows/ci.yml)).

Devnet needs a different build (SBPF v3), so deploy with step 1 of [`docs/GO_LIVE.md`](docs/GO_LIVE.md), not `anchor deploy`. Then:

```bash
yarn buy 1                  # pay 1 devnet USDC, receive 100 credits
yarn verify <signature>     # what your API does before unlocking anything
```

Addresses land in `deployments/devnet.json`.

## Web UI

A Next.js app built on Solana Kit lives in [`web/`](web/README.md): sign in, top up, split a bill, see receipts. Paying receivers and the admin controls are on its "For crypto users" page. On Windows you only need Node.js:

```powershell
cd web
npm install
npm run dev     # http://localhost:3000
```

## Layout

```
programs/credits/src/
  lib.rs                 entrypoints
  instructions/          initialize, buy_credits (+ unit tests for pricing), spend_credits, admin
  state.rs events.rs errors.rs constants.rs
scripts/                 create-credit-mint, initialize, buy-credits, verify-purchase, lib
app/verifyPurchase.ts    server-side payment verification
tests/credits.ts         localnet integration tests
web/                     the website, the x402 paywall and the buyer script
docs/MINT_AUTHORITY.md   the week 3 decision, written down
programs/savings_group/  the savings group program (docs/SAVINGS_GROUPS.md)
```

---

Powered & rendered by **thee AGENCY Consults (UG) Limited**, *Innovation Unleashed*.
ainegb05@gmail.com · WhatsApp +256 742 701 202

## pay_receivers: a spender pays receivers

`programs/pay_receivers` has one instruction, `pay(amounts)`. The spender signs and pays each receiver (passed as remaining accounts) the matching lamport amount, up to 10 receivers per call.

Tests in [`tests/pay_receivers.ts`](tests/pay_receivers.ts) cover single and multiple receivers, balance conservation (spender loss = receiver gain + fee), insufficient funds, a transaction without the spender's signature, mismatched amounts, a zero amount, and paying yourself.

```bash
anchor test --provider.cluster localnet
```
