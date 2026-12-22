use anchor_lang::prelude::*;
use anchor_spl::{
    associated_token::AssociatedToken,
    token_2022::Token2022,
    token_interface::{
        mint_to, transfer_checked, Mint, MintTo, TokenAccount, TokenInterface, TransferChecked,
    },
};

use crate::{constants::*, errors::CreditsError, events::CreditsPurchased, state::Config};

#[derive(Accounts)]
pub struct BuyCredits<'info> {
    /// Pays the rent for a first-time buyer's credit account. Can be the buyer,
    /// or the app's sponsor so that a newcomer never needs SOL. It has no say
    /// over the USDC or the credits: only `buyer` can move those.
    #[account(mut)]
    pub payer: Signer<'info>,

    pub buyer: Signer<'info>,

    // has_one pins every mint and the treasury to what initialize recorded,
    // so a client cannot swap in a fake "USDC" or its own treasury.
    #[account(
        mut,
        seeds = [CONFIG_SEED],
        bump = config.bump,
        has_one = usdc_mint,
        has_one = credit_mint,
        has_one = treasury,
    )]
    pub config: Account<'info, Config>,

    /// CHECK: PDA signer for minting; seeds + stored bump verify it.
    #[account(seeds = [MINT_AUTHORITY_SEED], bump = config.mint_authority_bump)]
    pub mint_authority: UncheckedAccount<'info>,

    #[account(mint::token_program = usdc_token_program)]
    pub usdc_mint: InterfaceAccount<'info, Mint>,

    #[account(mut, mint::token_program = credit_token_program)]
    pub credit_mint: InterfaceAccount<'info, Mint>,

    #[account(
        mut,
        token::mint = usdc_mint,
        token::authority = buyer,
        token::token_program = usdc_token_program,
    )]
    pub buyer_usdc: InterfaceAccount<'info, TokenAccount>,

    #[account(mut)]
    pub treasury: InterfaceAccount<'info, TokenAccount>,

    #[account(
        init_if_needed,
        payer = payer,
        associated_token::mint = credit_mint,
        associated_token::authority = buyer,
        associated_token::token_program = credit_token_program,
    )]
    pub buyer_credits: InterfaceAccount<'info, TokenAccount>,

    pub usdc_token_program: Interface<'info, TokenInterface>,
    pub credit_token_program: Program<'info, Token2022>,
    pub associated_token_program: Program<'info, AssociatedToken>,
    pub system_program: Program<'info, System>,
}

/// Returns (credits_base_units, usdc_charged_base_units).
/// The buyer is only charged for whole credit units; dust stays in their wallet.
pub fn quote(
    usdc_amount: u64,
    credits_per_usdc: u64,
    usdc_decimals: u8,
    credit_decimals: u8,
) -> Option<(u64, u64)> {
    let usdc_unit = 10u128.checked_pow(usdc_decimals as u32)?;
    let credit_unit = 10u128.checked_pow(credit_decimals as u32)?;
    let rate = (credits_per_usdc as u128).checked_mul(credit_unit)?; // credit base units per 1 USDC
    let credits = (usdc_amount as u128).checked_mul(rate)? / usdc_unit;
    if credits == 0 {
        return Some((0, 0));
    }
    // ceil(credits * usdc_unit / rate) <= usdc_amount
    let charged = credits.checked_mul(usdc_unit)?.checked_add(rate - 1)? / rate;
    Some((u64::try_from(credits).ok()?, u64::try_from(charged).ok()?))
}

pub fn handler(ctx: Context<BuyCredits>, usdc_amount: u64, min_credits_out: u64) -> Result<()> {
    let config = &ctx.accounts.config;
    require!(!config.paused, CreditsError::Paused);
    require!(usdc_amount > 0, CreditsError::ZeroAmount);

    let (credits, charged) = quote(
        usdc_amount,
        config.credits_per_usdc,
        ctx.accounts.usdc_mint.decimals,
        ctx.accounts.credit_mint.decimals,
    )
    .ok_or(CreditsError::Overflow)?;
    require!(credits > 0, CreditsError::PaymentTooSmall);
    require!(credits >= min_credits_out, CreditsError::SlippageExceeded);

    // 1) Pull USDC: CPI into the Token Program, signed by the buyer.
    //    transfer_checked also verifies mint + decimals.
    transfer_checked(
        CpiContext::new(
            ctx.accounts.usdc_token_program.to_account_info(),
            TransferChecked {
                from: ctx.accounts.buyer_usdc.to_account_info(),
                mint: ctx.accounts.usdc_mint.to_account_info(),
                to: ctx.accounts.treasury.to_account_info(),
                authority: ctx.accounts.buyer.to_account_info(),
            },
        ),
        charged,
        ctx.accounts.usdc_mint.decimals,
    )?;

    // 2) Mint credits: CPI into Token-2022, signed by the program's PDA.
    //    If step 1 failed we never get here, and the whole tx reverts.
    let bump = [config.mint_authority_bump];
    let signer_seeds: &[&[&[u8]]] = &[&[MINT_AUTHORITY_SEED, &bump]];
    mint_to(
        CpiContext::new_with_signer(
            ctx.accounts.credit_token_program.to_account_info(),
            MintTo {
                mint: ctx.accounts.credit_mint.to_account_info(),
                to: ctx.accounts.buyer_credits.to_account_info(),
                authority: ctx.accounts.mint_authority.to_account_info(),
            },
            signer_seeds,
        ),
        credits,
    )?;

    let config = &mut ctx.accounts.config;
    config.total_usdc_received = config
        .total_usdc_received
        .checked_add(charged)
        .ok_or(CreditsError::Overflow)?;
    config.total_credits_minted = config
        .total_credits_minted
        .checked_add(credits)
        .ok_or(CreditsError::Overflow)?;

    emit!(CreditsPurchased {
        buyer: ctx.accounts.buyer.key(),
        usdc_amount: charged,
        credits_minted: credits,
        credits_per_usdc: config.credits_per_usdc,
        treasury: config.treasury,
    });
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::quote;

    #[test]
    fn whole_usdc() {
        // 100 credits per USDC, credits have 0 decimals, 1 USDC in
        assert_eq!(quote(1_000_000, 100, 6, 0), Some((100, 1_000_000)));
    }

    #[test]
    fn dust_is_not_charged() {
        // 0.015 USDC at 100/USDC = 1.5 credits -> 1 credit for 0.01 USDC
        assert_eq!(quote(15_000, 100, 6, 0), Some((1, 10_000)));
    }

    #[test]
    fn too_small() {
        assert_eq!(quote(9_999, 100, 6, 0), Some((0, 0)));
    }

    #[test]
    fn credit_decimals() {
        // 1 credit per USDC, credits with 2 decimals, 0.333333 USDC -> 33 cents of credit
        assert_eq!(quote(333_333, 1, 6, 2), Some((33, 330_000)));
    }

    #[test]
    fn never_overcharges() {
        for amt in [1u64, 7, 9_999, 10_001, 123_456_789, u64::MAX / 2_000_000] {
            for rate in [1u64, 3, 7, 100, 1_000_000] {
                if let Some((c, charged)) = quote(amt, rate, 6, 0) {
                    assert!(charged <= amt, "amt={amt} rate={rate}");
                    if c > 0 {
                        // charged buys at least c credits
                        assert!((charged as u128) * (rate as u128) / 1_000_000 >= c as u128);
                    }
                }
            }
        }
    }
}
