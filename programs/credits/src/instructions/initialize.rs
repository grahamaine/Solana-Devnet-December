use anchor_lang::prelude::*;
use anchor_spl::{
    associated_token::AssociatedToken,
    token_2022::{
        spl_token_2022::{
            extension::{BaseStateWithExtensions, ExtensionType, StateWithExtensions},
            state::Mint as SplMint,
        },
        Token2022,
    },
    token_interface::{Mint, TokenAccount, TokenInterface},
};

use crate::{constants::*, errors::CreditsError, state::Config};

#[derive(Accounts)]
pub struct Initialize<'info> {
    #[account(mut)]
    pub admin: Signer<'info>,

    #[account(
        init,
        payer = admin,
        space = 8 + Config::INIT_SPACE,
        seeds = [CONFIG_SEED],
        bump,
    )]
    pub config: Account<'info, Config>,

    /// CHECK: PDA with no data; only ever used as the credit mint's authority signer.
    #[account(seeds = [MINT_AUTHORITY_SEED], bump)]
    pub mint_authority: UncheckedAccount<'info>,

    #[account(mint::token_program = usdc_token_program)]
    pub usdc_mint: InterfaceAccount<'info, Mint>,

    #[account(
        mint::token_program = credit_token_program,
        constraint = credit_mint.mint_authority == Some(mint_authority.key()).into()
            @ CreditsError::WrongMintAuthority,
        constraint = credit_mint.freeze_authority.is_none() @ CreditsError::FreezeAuthorityPresent,
    )]
    pub credit_mint: InterfaceAccount<'info, Mint>,

    #[account(
        init,
        payer = admin,
        associated_token::mint = usdc_mint,
        associated_token::authority = config,
        associated_token::token_program = usdc_token_program,
    )]
    pub treasury: InterfaceAccount<'info, TokenAccount>,

    /// Classic SPL Token for real USDC; an interface so a Token-2022 test USDC also works.
    pub usdc_token_program: Interface<'info, TokenInterface>,
    pub credit_token_program: Program<'info, Token2022>,
    pub associated_token_program: Program<'info, AssociatedToken>,
    pub system_program: Program<'info, System>,
}

pub fn handler(ctx: Context<Initialize>, credits_per_usdc: u64) -> Result<()> {
    require!(
        credits_per_usdc > 0 && credits_per_usdc <= MAX_CREDITS_PER_USDC,
        CreditsError::InvalidPrice
    );

    // Credits must be soulbound: check the NonTransferable extension on-chain.
    {
        let info = ctx.accounts.credit_mint.to_account_info();
        let data = info.try_borrow_data()?;
        let mint = StateWithExtensions::<SplMint>::unpack(&data)?;
        require!(
            mint.get_extension_types()?
                .contains(&ExtensionType::NonTransferable),
            CreditsError::NotNonTransferable
        );
    }

    let config = &mut ctx.accounts.config;
    config.admin = ctx.accounts.admin.key();
    config.usdc_mint = ctx.accounts.usdc_mint.key();
    config.credit_mint = ctx.accounts.credit_mint.key();
    config.treasury = ctx.accounts.treasury.key();
    config.credits_per_usdc = credits_per_usdc;
    config.paused = false;
    config.total_usdc_received = 0;
    config.total_credits_minted = 0;
    config.bump = ctx.bumps.config;
    config.mint_authority_bump = ctx.bumps.mint_authority;
    Ok(())
}
