use anchor_lang::prelude::*;

#[error_code]
pub enum CreditsError {
    #[msg("Sales are paused")]
    Paused,
    #[msg("Amount must be greater than zero")]
    ZeroAmount,
    #[msg("Payment too small to buy a single credit")]
    PaymentTooSmall,
    #[msg("Price moved: fewer credits than min_credits_out")]
    SlippageExceeded,
    #[msg("Price must be between 1 and MAX_CREDITS_PER_USDC")]
    InvalidPrice,
    #[msg("Credit mint authority must be the program's mint_authority PDA")]
    WrongMintAuthority,
    #[msg("Credit mint must not have a freeze authority")]
    FreezeAuthorityPresent,
    #[msg("Credit mint must be Token-2022 with the NonTransferable extension")]
    NotNonTransferable,
    #[msg("Arithmetic overflow")]
    Overflow,
}
