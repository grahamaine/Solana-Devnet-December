use anchor_lang::prelude::*;

/// Emitted by `buy_credits`. The backend verifier reads this from the
/// transaction logs instead of trusting anything the client sends.
#[event]
pub struct CreditsPurchased {
    pub buyer: Pubkey,
    pub usdc_amount: u64,
    pub credits_minted: u64,
    pub credits_per_usdc: u64,
    pub treasury: Pubkey,
}

#[event]
pub struct CreditsSpent {
    pub owner: Pubkey,
    pub amount: u64,
    pub memo: [u8; 32],
}

#[event]
pub struct ConfigUpdated {
    pub credits_per_usdc: u64,
    pub paused: bool,
}
