<p align="center"><img src="web/src/app/opengraph-image.png" alt="SolanaSpender" width="760"></p>

# SolanaSpender

[![CI](https://github.com/grahamaine/Solana-Devnet-December/actions/workflows/ci.yml/badge.svg)](https://github.com/grahamaine/Solana-Devnet-December/actions/workflows/ci.yml)

**For people who have never used Solana, and who get stuck needing SOL and a wallet before they can pay: sign in with an email, top up with USDC and split a bill, with every network fee covered.**

It sells one thing: a bill split fairly, to the cent. People pay **1 credit** (100 credits for $1). Scripts and AI agents pay **0.01 USDC** per request, with no account.

Everything runs on **Solana devnet with test money**. Built for the Encode Club Solana Developer Bootcamp.

**Links**
- 🌐 Live app: https://solana-devnet-december-spender.vercel.app
- 📖 How it works, in plain words: https://solana-devnet-december-spender.vercel.app/docs
- ❓ Help: https://solana-devnet-december-spender.vercel.app/help
- 🔎 For crypto users (pay receivers, program details): https://solana-devnet-december-spender.vercel.app/advanced

**Contents:** [Live proof](#live-proof-on-devnet) · [The problem](#the-problem) · [How it works](#how-it-works) · [What you can do](#what-you-can-do) · [Solana parts used](#solana-parts-used) · [How the money works](#how-the-money-works) · [Safety](#safety) · [Program](#program) · [Run it](#run-it-wsl--linux-with-solana--anchor-0321) · [Not in this version](#not-in-this-version) · [All documents](#all-documents)

## Live proof on devnet

| What happened | Amount | Who paid the fee | Transaction |
|---|---|---|---|
| First credits bought, from a script | 1 USDC → 100 credits | buyer | [242DKEZF…](https://explorer.solana.com/tx/242DKEZFQm66oMUmhKF7wPxGjyH12bMgzyLK9U1kcvxFEeScgkc861ZC84e9qZxv2StWivufDgo2BWYWYSAJM9dm?cluster=devnet) |
| Top-up on the live site | test USDC → credits | sponsor | [5G2yt69R…](https://explorer.solana.com/tx/5G2yt69R37J8W2frgnms26AB1Zzv4wQ83kWxYGbLv4Mg5qEoXnGarjSJbSLgaWoKianEruBywSmEDPyBz9qvkSTM?cluster=devnet) |
| Bill split on the live site | 1 credit | sponsor | [6H1eqkCa…](https://explorer.solana.com/tx/6H1eqkCav3eZuxHUgSaFMBM2GSVSA14uVffNskyFKHgKYwy7tY5QMgoXeGW6QDjtHqinTZpYcTQ32EYNJEcpGa3?cluster=devnet) |
| Bill split bought by a script over x402 | 0.01 USDC | x402 facilitator | [3J58xhAn…](https://explorer.solana.com/tx/3J58xhAnC2LLLp26VvXyJnsC8PdnMy8eFPgayvnokALVWN9zx2q5UTjV6bYGhVaxWdDqZDcZ7uGrwAJ9LDmX19Y7?cluster=devnet) |
| Mobile money top-up, after signing in by email | UGX 10,000 → $2.31 | sponsor | MTN's **test system**, 26 Dec 2026; no transaction link kept |
| Two workers paid from one list on the live site; MTN's **test system** confirmed both phones | UGX 3,000 = 0.693322 USDC | sponsor | [4wnTVzqc…](https://explorer.solana.com/tx/4wnTVzqc4BN7yXrPCvULXwAFgQifrbtTMm4mMAsd1Ezmwb3knJVbDpNU19EukuXHUsodWn4LbFRPUn8FrbrE6Z6k?cluster=devnet) |

Built and tested on a local machine, but **not yet run against MTN's own test system**: sending to a phone in Rwanda or Uganda.

Also only tested locally: giving money back when MTN can't pay someone on a list.

**What is on devnet**

| What | Address |
|---|---|
| credits program | [6MtcqR…kXsW](https://explorer.solana.com/address/6MtcqRb71Teug8v2nNbYqmGtvZzu54LWuxaZBLLEkXsW?cluster=devnet) |
| pay_receivers program | [7AGWqJ…DNE1](https://explorer.solana.com/address/7AGWqJLjiiML25geh5cXeYRnQ3U2kGKZb7PYHEXeDNE1?cluster=devnet) |
| Credit token (Token-2022) | [9zigCg…G3aX](https://explorer.solana.com/address/9zigCgCmiCj8zBxFBdrt7qpzwFaRwYf8Ckv3VscJG3aX?cluster=devnet) |
| Mint authority (held by the program) | [Hawwz1…GxUM](https://explorer.solana.com/address/Hawwz1ePvCzXoFRwEDZSnM5MF32Dwca4XwGynimDGxUM?cluster=devnet) |
| Treasury | [6H26Af…LznQ](https://explorer.solana.com/address/6H26Af3JhQavCewBAaapvVUBowsrBxiWuXFa7ZJBLznQ?cluster=devnet) |

The credits addresses are also in [`deployments/devnet.json`](deployments/devnet.json).

## The problem

To pay for anything on Solana, a newcomer first needs a wallet, a secret phrase and some SOL for fees. Most people stop there.

SolanaSpender removes those steps. An email makes the account, a sponsor wallet pays the fees, and the price is always shown in dollars or credits. The user still signs every payment themselves, and can take their key with them.

## How it works

```mermaid
sequenceDiagram
    actor U as You
    participant A as App (browser)
    participant S as Server
    participant C as credits program (Solana)
    U->>A: Sign in with an email or a wallet
    U->>A: Top up
    A->>U: Ask you to sign
    A->>S: Signed payment
    S->>S: Check it against the sponsor rules
    S->>C: Add the fee signature and send
    C->>C: Take USDC and create credits, together
    U->>A: Split a bill
    A->>S: Signed payment of 1 credit
    S->>C: Add the fee signature and send
    A->>S: Ask for the result
    S->>C: Read the payment back from the chain
    S->>A: Each person's share
```

The server never takes the browser's word for a payment. It reads it from the chain, and one payment unlocks one answer.

## What you can do

| Feature | Where | More |
|---|---|---|
| Install it as an app on a phone or computer | `/` and `/help` | [Web app](web/README.md) |
| Sign in with an email or an existing wallet | `/` | [Go live, step 3](docs/GO_LIVE.md#3-turn-on-email-sign-in) |
| Top up: USDC becomes credits | `/top-up` | [How the money works](#how-the-money-works) |
| Split a bill, with a tip, between up to 20 people | `/split` | costs 1 credit |
| Pay per request, for scripts and AI agents | `/api/x402/split` | [X402.md](docs/X402.md) |
| Top up in Uganda shillings (test) | `/top-up` | [MOBILE_MONEY.md](docs/MOBILE_MONEY.md) |
| Send to a phone in Rwanda or Uganda (test; appears once its MTN keys are set) | `/send` | [MOBILE_MONEY.md](docs/MOBILE_MONEY.md#sending-to-a-phone) |
| Save with a group: a cash round with no treasurer (appears once its program is on devnet) | `/groups` | [SAVINGS_GROUPS.md](docs/SAVINGS_GROUPS.md) |
| Pay a supplier's bill in shillings, shared as a WhatsApp link, once you approve it (test; not yet tried on devnet) | `/bills` | [BILLS.md](docs/BILLS.md) |
| Pay a list of workers in shillings, on MTN phones or accounts, with one approval (test) | `/pay-workers` | [PAY_WORKERS.md](docs/PAY_WORKERS.md) |
| Collect money for school fees, a wedding or a funeral with one WhatsApp link; people give without an account (test; not yet tried on devnet) | `/collect` | [COLLECTIONS.md](docs/COLLECTIONS.md) |
| See every payment and its public receipt | `/history` | |
| Use the site in Luganda or Swahili (first draft, not yet checked by a native speaker) | globe at the top of every page | [LANGUAGES.md](docs/LANGUAGES.md) |
| Use less data on a slow or costly connection | bottom of every page | [LANGUAGES.md](docs/LANGUAGES.md#low-data) |
| Pay up to 10 receivers in SOL at once | `/advanced` | [pay_receivers](#pay_receivers-a-spender-pays-receivers) |

## Solana parts used

| Part | Where |
|---|---|
| Anchor programs | [`programs/credits`](programs/credits/src/lib.rs), [`programs/pay_receivers`](programs/pay_receivers/src/lib.rs), [`programs/savings_group`](programs/savings_group/src/lib.rs) |
| Token-2022: NonTransferable, on-mint metadata | [`scripts/create-credit-mint.ts`](scripts/create-credit-mint.ts) |
| CPI into the Token Program and Token-2022 | [`buy_credits.rs`](programs/credits/src/instructions/buy_credits.rs) |
| PDA as mint authority | [`docs/MINT_AUTHORITY.md`](docs/MINT_AUTHORITY.md) |
| Sponsored transactions (separate fee payer) | [`policy.ts`](web/src/lib/server/policy.ts) |
| x402 payments | [`x402.ts`](web/src/lib/server/x402.ts), [`buyer.ts`](web/scripts/buyer.ts) |
| Solana Kit and generated clients | [`web/src/lib/chain.ts`](web/src/lib/chain.ts), [`web/src/generated`](web/src/generated) |
| Embedded wallets (Privy) | [`PrivyIsland.tsx`](web/src/state/PrivyIsland.tsx) |

## How the money works

- **`buy_credits`** takes USDC and adds credit in **one transaction**: CPI into the Token Program (USDC in), then CPI into Token-2022 (credits out, signed by a program PDA).
- **Token-2022 credit token** on devnet: **NonTransferable** (points that can't move between wallets), on-mint metadata, no freeze authority.
- **Mint authority decision**: held by a program PDA, so nobody can mint free credits. Full reasoning: [`docs/MINT_AUTHORITY.md`](docs/MINT_AUTHORITY.md).
- **Payments checked properly**: [`app/verifyPurchase.ts`](app/verifyPurchase.ts) verifies a purchase from the chain (program event **and** token balance deltas, buyer, treasury, age, replay), never from what the client says.

## Safety

| Risk | What stops it |
|---|---|
| Someone creates free credits | Only the program can create them, and only while taking USDC |
| Someone drains the wallet that pays fees | It signs only this app's own kinds of payment, within [set limits](docs/FEE_SPONSOR.md), and holds a small balance |
| Someone fakes or reuses a payment | The server reads it from the chain, and each payment is tied to one exact request |
| Credits get frozen or resold | The token has no freeze authority and can't be transferred |

**Still trusted today:** the admin wallet can upgrade the program, change the price, pause sales and withdraw the treasury. The plan to reduce that is in [MINT_AUTHORITY.md](docs/MINT_AUTHORITY.md#what-is-still-trusted-be-honest-about-it).

22 program tests, plus attacks on the sponsor, x402, mobile money, supplier bills, paying workers and collections, run on every pull request ([`ci.yml`](.github/workflows/ci.yml)).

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

## pay_receivers: a spender pays receivers

`programs/pay_receivers` has one instruction, `pay(amounts)`. The spender signs and pays each receiver (passed as remaining accounts) the matching lamport amount, up to 10 receivers per call.

Tests in [`tests/pay_receivers.ts`](tests/pay_receivers.ts) cover single and multiple receivers, balance conservation (spender loss = receiver gain + fee), insufficient funds, a transaction without the spender's signature, mismatched amounts, a zero amount, and paying yourself.

```bash
anchor test --provider.cluster localnet
```

## Run it (WSL / Linux with Solana + Anchor 0.32.1)

```bash
git clone https://github.com/grahamaine/Solana-Devnet-December.git
cd Solana-Devnet-December
yarn install

anchor build
anchor test --provider.cluster localnet   # full test suite on a local validator
```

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

## Not in this version

- Real money or mainnet. Everything runs on Solana devnet.
- Holding or exchanging real shillings. Mobile money top-ups and sending to a phone run on MTN's test system only.
- Trading, swaps, lending or NFTs.
- Sending credits between people. They can only be bought and used.
- App store builds. People install the website itself, from the browser: "Get the app" on the home page.

## All documents

| Document | Read it to |
|---|---|
| [web/README.md](web/README.md) | Run and change the website |
| [docs/GO_LIVE.md](docs/GO_LIVE.md) | Deploy your own copy |
| [docs/FEE_SPONSOR.md](docs/FEE_SPONSOR.md) | See who pays the fees and how that stays safe |
| [docs/MINT_AUTHORITY.md](docs/MINT_AUTHORITY.md) | See who can create credits, and why |
| [docs/X402.md](docs/X402.md) | Pay per request from a script or an AI agent |
| [docs/MOBILE_MONEY.md](docs/MOBILE_MONEY.md) | Try mobile money on MTN's test system |
| [docs/SAVINGS_GROUPS.md](docs/SAVINGS_GROUPS.md) | See the savings group rules and limits |
| [docs/BILLS.md](docs/BILLS.md) | See how supplier bills are checked and paid once |
| [docs/PAY_WORKERS.md](docs/PAY_WORKERS.md) | How paying a list works, and what stops a wrong or double payment |
| [docs/COLLECTIONS.md](docs/COLLECTIONS.md) | See how collection links work, and who sees what |
| [docs/LANGUAGES.md](docs/LANGUAGES.md) | Correct a translation, add text, or see what low data leaves out |
| [docs/USER_TEST.md](docs/USER_TEST.md) | Run a user test |
| [CRITERIA.md](CRITERIA.md) · [PIPELINE-PROJECT.md](PIPELINE-PROJECT.md) | Follow progress against the bootcamp |

---

Powered & rendered by **thee AGENCY Consults (UG) Limited**, *Innovation Unleashed*.
ainegb05@gmail.com · WhatsApp +256 742 701 202
