pub const CONFIG_SEED: &[u8] = b"config";
pub const MINT_AUTHORITY_SEED: &[u8] = b"mint_authority";

/// Upper bound on the price so `usdc_amount * credits_per_usdc` stays sane.
pub const MAX_CREDITS_PER_USDC: u64 = 1_000_000;
