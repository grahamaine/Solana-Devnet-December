use anchor_lang::prelude::*;

#[account]
#[derive(InitSpace)]
pub struct Config {
    /// Can change price, pause, withdraw. Cannot mint.
    pub admin: Pubkey,
    pub usdc_mint: Pubkey,
    /// Token-2022, NonTransferable, mint authority = mint_authority PDA.
    pub credit_mint: Pubkey,
    /// USDC token account owned by this Config PDA.
    pub treasury: Pubkey,
    /// Whole credits per 1 whole USDC.
    pub credits_per_usdc: u64,
    pub paused: bool,
    pub total_usdc_received: u64,
    pub total_credits_minted: u64,
    pub bump: u8,
    pub mint_authority_bump: u8,
}
