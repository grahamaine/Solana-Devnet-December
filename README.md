# Solana Devnet December

Builds for the **Encode Club Solana Developer Bootcamp (December 2026)**, all on Solana **devnet** with **Anchor 0.32.1**.

| Build | What it shows | Where |
|---|---|---|
| Week 2 Exercise 1: toolchain | Rust, Solana CLI, Anchor, Node.js on Windows (WSL), CLI keypair + Phantom/Backpack on devnet, a setup checker | [`docs/WEEK2_SETUP.md`](docs/WEEK2_SETUP.md), `yarn check-setup` |
| **Payouts**: spender pays receivers | System Program CPI, `remaining_accounts`, PDA vault (tip-jar style), signer checks, all-or-nothing payouts | [`programs/payouts`](programs/payouts/src/lib.rs), [`tests/payouts.ts`](tests/payouts.ts) |
| Week 3: Credits | USDC CPI + Token-2022 non-transferable credit mint, PDA mint authority, server-side payment verifier | [`programs/credits`](programs/credits), below |

## Concepts in one page

- **Accounts hold everything.** Programs are stateless; balances and data live in accounts. A transaction lists every account it touches, up front, marked signer and/or writable.
- **Signers authorise debits.** Only a signature lets lamports leave a wallet. Anchor's `Signer<'info>` makes the program refuse an account that did not sign.
- **CPI (cross-program invocation).** Programs call other programs. Paying SOL from a wallet is a CPI into the **System Program**'s `transfer`; paying tokens is a CPI into the **Token Program**.
- **PDAs (program-derived addresses).** Addresses derived from seeds + program id, with no private key. The program "signs" for them, so a PDA can be a vault or a mint authority nobody can steal.
- **Program-owned accounts.** The System Program can only move lamports *out of* accounts it owns. Once lamports sit in a program-owned PDA, that program moves them directly (`sub_lamports` / `add_lamports`).
- **Rent.** Every account keeps a minimum balance to stay alive. Vault payouts never touch that reserve.
- **Devnet vs localnet.** `anchor test` spins up a local validator (fast, free, reset each run). `--provider.cluster devnet` uses the real public test network with faucet SOL.

## Payouts: a spender pays one or more receivers

Two ways to pay, side by side:

| Instruction | Who signs | What happens |
|---|---|---|
| `pay_receivers(amounts)` | spender | One System Program CPI per receiver, straight from the spender's wallet. Receivers come in `remaining_accounts`, 1 to 10 per instruction. |
| `open_vault()` | owner | Creates vault PDA `["vault", owner]`. |
| `deposit(amount)` | anyone | System Program CPI into the vault. |
| `payout(amounts)` | vault owner only | Program debits the PDA directly and credits each receiver. The rent reserve always stays. |
| `close_vault()` | vault owner only | Closes the PDA, everything left goes back to the owner. |

Every payout checks the full total (with overflow checks) before moving a lamport, so it is **all or nothing**. Errors: `InsufficientFunds`, `NoReceivers`, `TooManyReceivers`, `ReceiverCountMismatch`, `ZeroAmount`, `ReceiverNotWritable`, `NotVaultOwner`, `Overflow`.

**Tests** ([`tests/payouts.ts`](tests/payouts.ts), 10 cases):

- **Happy path**: one receiver, then three receivers in one transaction, from the wallet and from the vault.
- **Insufficient funds**: spender one lamport short, and a vault payout that would dip into rent. Both fail with `InsufficientFunds` and leave every balance unchanged.
- **Wrong signer**: an attacker names the victim as spender without their signature (`AccountNotSigner`), and an attacker tries to pay themselves from someone else's vault (rejected by the PDA seeds / `has_one`).
- **Balance conservation**: receivers gain exactly their amounts, the payer loses exactly the total, and the sum over all parties is unchanged. Fees are paid by a separate fee payer so the numbers are exact.
- Bad input (count mismatch, zero amount, empty list, 11 receivers) and vault close.

**On devnet**:

```bash
anchor deploy --provider.cluster devnet
yarn pay <receiverA>:0.01 <receiverB>:0.02     # wallet -> receivers, one tx
yarn vault open
yarn vault deposit 0.1
yarn vault payout <receiverA>:0.03 <receiverB>:0.02
yarn vault show
yarn vault close
```

Receivers that are brand-new wallets need at least ~0.00089 SOL (the rent-exempt minimum) in their first payment.

## Test status

Verified on 2026-12-12 with Anchor 0.32.1, built with Agave 3.1.4 (platform-tools v1.52):

- `payouts`: 10/10 pass on a local validator (Agave 2.3.13 and 3.1.4).
- `credits`: 10/10 pass on an Agave 2.3.13 local validator. On a 3.1.4 validator, `createCreditMint` fails at the Token-2022 metadata `Initialize` step (`Failed to reallocate account data`). Worth checking before running `yarn create-mint` on devnet.

---

# Week 3: Credits

Encode Club Solana Developer Bootcamp, **week 3**: the money side becomes a system.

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

anchor keys sync            # puts YOUR program id into lib.rs + Anchor.toml
anchor build
anchor test --provider.cluster localnet   # full test suite on a local validator

solana config set --url devnet
anchor deploy --provider.cluster devnet

yarn create-mint            # Token-2022 credit mint, authority -> program PDA
yarn init-config            # CREDITS_PER_USDC=100 by default
yarn buy 1                  # pay 1 devnet USDC, receive 100 credits
yarn verify <signature>     # what your API does before unlocking anything
```

Addresses land in `deployments/devnet.json`.

## Layout

```
programs/payouts/src/lib.rs  spender pays receivers: pay_receivers, PDA vault (open/deposit/payout/close)
programs/credits/src/
  lib.rs                 entrypoints
  instructions/          initialize, buy_credits (+ unit tests for pricing), spend_credits, admin
  state.rs events.rs errors.rs constants.rs
scripts/                 create-credit-mint, initialize, buy-credits, verify-purchase, lib
                         pay-receivers, vault (payouts on devnet), check-setup.sh (week 2)
app/verifyPurchase.ts    server-side payment verification
tests/credits.ts         localnet integration tests (week 3)
tests/payouts.ts         localnet integration tests (spender pays receivers)
docs/WEEK2_SETUP.md      week 2 exercise 1: toolchain on Windows (WSL)
docs/MINT_AUTHORITY.md   the week 3 decision, written down
```

---

Powered & rendered by **thee AGENCY Consults (UG) Limited**, *Innovation Unleashed*.
ainegb05@gmail.com · WhatsApp +256 742 701 202
