# Mint authority decision: who can create more credits, and why

> "Whoever holds it can create more of that token forever." Week 3 asks you to write this down before moving on, so here it is.

## The decision

| Authority | Holder | Why |
|---|---|---|
| **Mint authority** (create credits) | Program PDA `["mint_authority"]` | Credits can only come into existence inside `buy_credits`, in the same instruction that moves USDC into the treasury. No person holds this key. |
| **Freeze authority** | **None** (set to null at creation) | Nobody can freeze a user's credits. `initialize` refuses a mint that has one. |
| **Metadata update authority** | Deployer wallet (admin) | Lets us fix the name, symbol or logo URI. It cannot mint or move tokens. Can be set to `None` later to lock metadata. |
| **Program upgrade authority** | Deployer wallet (for now) | **This is the real root of trust.** Whoever can upgrade the program can change what `buy_credits` does. See "What is still trusted" below. |
| **Config admin** | Deployer wallet | Can change the price, pause sales, and withdraw USDC from the treasury. Cannot mint. |

## Why a PDA, not my wallet

If my wallet were the mint authority:
- one leaked key = infinite free credits, and the premium tier is worth nothing;
- users would have to trust that I never mint credits for myself or friends;
- the backend would need a hot key to mint after it saw a payment, which means a server holding the most powerful key in the system.

With the PDA, the rule "1 USDC in → N credits out" is enforced by code, atomically. If the USDC transfer fails, the mint never happens, because both are in the same instruction.

## How the hand-off happens (no unsafe window)

`scripts/lib.ts → createCreditMint()` does everything in **one transaction**:

1. Create the account, enable **NonTransferable** and **MetadataPointer**.
2. Initialize the mint with my wallet as a temporary mint authority and **no freeze authority**.
3. Write the on-mint TokenMetadata (this step requires the mint authority's signature, which is why my wallet holds it briefly).
4. `SetAuthority(MintTokens) → mint_authority PDA`.

Because steps 2 to 4 are in one atomic transaction, my wallet never holds the mint authority over a live mint that anyone can see. The program then checks it again in `initialize` (`WrongMintAuthority`, `FreezeAuthorityPresent`, `NotNonTransferable`).

## Why non-transferable

These are **credits/points, not a currency**. NonTransferable means:
- no secondary market, so price is set only by `credits_per_usdc`;
- no one can buy credits cheaply and resell them;
- a user can still **burn** their own credits (`spend_credits`), which is how the premium feature is paid for.

## What is still trusted (be honest about it)

1. **Upgrade authority.** A malicious upgrade could rewrite `buy_credits`. Plan: move upgrade authority to a Squads multisig before anything real, then make the program immutable (`solana program set-upgrade-authority --final`) once stable.
2. **Price lever.** The admin can change `credits_per_usdc`. Buyers are protected per-transaction by `min_credits_out` (slippage guard), but not against the price changing in general. That trade-off is intentional: we need to adjust pricing.
3. **Treasury withdrawals.** The admin can withdraw USDC at any time. It's revenue, not a deposit, so that is expected; it is not escrow.

## Say it out loud (30 seconds)

> "Credits are a Token-2022 mint with NonTransferable and no freeze authority. The mint authority is a PDA owned by my program, so the only way credits are ever created is by calling `buy_credits`, which pulls USDC into the treasury and mints in the same instruction. I can't mint free credits, and neither can a hacked server. What I *do* still control is the program's upgrade authority and the price, and the plan is to put the upgrade authority behind a multisig and eventually freeze the program."
