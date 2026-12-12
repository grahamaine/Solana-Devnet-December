use anchor_lang::prelude::*;
use anchor_spl::{
    token_2022::Token2022,
    token_interface::{burn, Burn, Mint, TokenAccount},
};

use crate::{constants::*, errors::CreditsError, events::CreditsSpent, state::Config};

#[derive(Accounts)]
pub struct SpendCredits<'info> {
    pub owner: Signer<'info>,

    #[account(seeds = [CONFIG_SEED], bump = config.bump, has_one = credit_mint)]
    pub config: Account<'info, Config>,

    #[account(mut, mint::token_program = credit_token_program)]
    pub credit_mint: InterfaceAccount<'info, Mint>,

    #[account(
        mut,
        token::mint = credit_mint,
        token::authority = owner,
        token::token_program = credit_token_program,
    )]
    pub owner_credits: InterfaceAccount<'info, TokenAccount>,

    pub credit_token_program: Program<'info, Token2022>,
}

pub fn handler(ctx: Context<SpendCredits>, amount: u64, memo: [u8; 32]) -> Result<()> {
    require!(amount > 0, CreditsError::ZeroAmount);
    burn(
        CpiContext::new(
            ctx.accounts.credit_token_program.to_account_info(),
            Burn {
                mint: ctx.accounts.credit_mint.to_account_info(),
                from: ctx.accounts.owner_credits.to_account_info(),
                authority: ctx.accounts.owner.to_account_info(),
            },
        ),
        amount,
    )?;
    emit!(CreditsSpent {
        owner: ctx.accounts.owner.key(),
        amount,
        memo,
    });
    Ok(())
}
