//! Credits — Week 3 of the Encode Club Solana Developer Bootcamp.
//!
//! * `buy_credits` takes USDC from the buyer (CPI into the Token Program) and
//!   mints credits (CPI into Token-2022) in ONE instruction, so a credit can
//!   never exist without the USDC having actually landed in the treasury.
//! * The credit token is a Token-2022 mint with the NonTransferable extension:
//!   points that cannot be moved between wallets.
//! * The mint authority is a program PDA. Nobody, not even the admin, can mint
//!   credits except by paying USDC through this program. See docs/MINT_AUTHORITY.md.
//!
//! Powered & rendered by thee AGENCY Consults (UG) Limited — Innovation Unleashed.

use anchor_lang::prelude::*;

pub mod constants;
pub mod errors;
pub mod events;
pub mod instructions;
pub mod state;

use instructions::*;

declare_id!("6MtcqRb71Teug8v2nNbYqmGtvZzu54LWuxaZBLLEkXsW");

#[program]
pub mod credits {
    use super::*;

    /// One-time setup. Records the USDC mint, the Token-2022 credit mint, the
    /// treasury and the price. Refuses a credit mint whose mint authority is
    /// not this program's PDA, or that still has a freeze authority.
    pub fn initialize(ctx: Context<Initialize>, credits_per_usdc: u64) -> Result<()> {
        instructions::initialize::handler(ctx, credits_per_usdc)
    }

    /// Pay `usdc_amount` (base units, 6 decimals) and receive credits in the
    /// same transaction. `min_credits_out` protects the buyer if the admin
    /// changes the price between quote and execution.
    pub fn buy_credits(ctx: Context<BuyCredits>, usdc_amount: u64, min_credits_out: u64) -> Result<()> {
        instructions::buy_credits::handler(ctx, usdc_amount, min_credits_out)
    }

    /// Burn credits to use the premium feature. The owner signs; no one else
    /// can spend a user's credits.
    pub fn spend_credits(ctx: Context<SpendCredits>, amount: u64, memo: [u8; 32]) -> Result<()> {
        instructions::spend_credits::handler(ctx, amount, memo)
    }

    /// Admin: change the price or pause sales. Cannot mint.
    pub fn update_config(ctx: Context<UpdateConfig>, credits_per_usdc: Option<u64>, paused: Option<bool>) -> Result<()> {
        instructions::admin::update_config(ctx, credits_per_usdc, paused)
    }

    /// Admin: move USDC out of the treasury to the admin's own USDC account.
    pub fn withdraw(ctx: Context<Withdraw>, amount: u64) -> Result<()> {
        instructions::admin::withdraw(ctx, amount)
    }
}
