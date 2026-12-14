use anchor_lang::prelude::*;
use anchor_lang::system_program::{transfer, Transfer};

// Run `anchor keys sync` if your local keypair gives a different ID.
declare_id!("7AGWqJLjiiML25geh5cXeYRnQ3U2kGKZb7PYHEXeDNE1");

pub const MAX_RECEIVERS: usize = 10;

#[program]
pub mod pay_receivers {
    use super::*;

    /// The spender pays each receiver (passed as remaining accounts)
    /// the matching amount in lamports.
    pub fn pay<'info>(
        ctx: Context<'_, '_, 'info, 'info, Pay<'info>>,
        amounts: Vec<u64>,
    ) -> Result<()> {
        let receivers = ctx.remaining_accounts;
        let spender = &ctx.accounts.spender;

        require!(!amounts.is_empty(), PayError::NoReceivers);
        require!(amounts.len() <= MAX_RECEIVERS, PayError::TooManyReceivers);
        require!(amounts.len() == receivers.len(), PayError::LengthMismatch);

        let total = amounts
            .iter()
            .try_fold(0u64, |acc, a| acc.checked_add(*a))
            .ok_or(PayError::Overflow)?;
        require!(spender.lamports() >= total, PayError::InsufficientFunds);

        for (receiver, amount) in receivers.iter().zip(amounts.iter()) {
            require!(*amount > 0, PayError::ZeroAmount);
            require!(receiver.is_writable, PayError::ReceiverNotWritable);
            require_keys_neq!(receiver.key(), spender.key(), PayError::SelfPayment);

            transfer(
                CpiContext::new(
                    ctx.accounts.system_program.to_account_info(),
                    Transfer {
                        from: spender.to_account_info(),
                        to: receiver.clone(),
                    },
                ),
                *amount,
            )?;
        }

        emit!(Paid {
            spender: spender.key(),
            receivers: receivers.len() as u8,
            total,
        });
        Ok(())
    }
}

#[derive(Accounts)]
pub struct Pay<'info> {
    #[account(mut)]
    pub spender: Signer<'info>,
    pub system_program: Program<'info, System>,
}

#[event]
pub struct Paid {
    pub spender: Pubkey,
    pub receivers: u8,
    pub total: u64,
}

#[error_code]
pub enum PayError {
    #[msg("At least one receiver is required")]
    NoReceivers,
    #[msg("Too many receivers")]
    TooManyReceivers,
    #[msg("Number of amounts must match number of receivers")]
    LengthMismatch,
    #[msg("Amount overflow")]
    Overflow,
    #[msg("Spender does not have enough lamports")]
    InsufficientFunds,
    #[msg("Amounts must be greater than zero")]
    ZeroAmount,
    #[msg("Receiver account must be writable")]
    ReceiverNotWritable,
    #[msg("Spender cannot pay themselves")]
    SelfPayment,
}
