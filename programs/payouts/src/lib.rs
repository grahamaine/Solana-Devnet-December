//! Payouts: a spender pays one or more receivers on Solana devnet.
//!
//! Two ways to pay, so you can see both patterns side by side:
//!
//! * `pay_receivers` (wallet to receivers). The spender signs, and the program
//!   makes one System Program CPI per receiver. Receivers are passed as
//!   `remaining_accounts`, so a single instruction can pay 1..=MAX_RECEIVERS
//!   wallets. The spender's own signature is what authorises the debit.
//!
//! * PDA vault (tip-jar style). `open_vault` creates a vault PDA at
//!   `["vault", owner]`, anyone can `deposit` into it, and only the owner can
//!   `payout` from it to a list of receivers. The vault is owned by this
//!   program, so the program moves lamports directly (no CPI) and always leaves
//!   the rent-exempt minimum behind.
//!
//! Every path checks the total up front (with overflow checks) and fails with
//! `InsufficientFunds` before moving a single lamport, so a payout is all or
//! nothing.

use anchor_lang::prelude::*;
use anchor_lang::system_program::{transfer, Transfer};

declare_id!("GQSHmW7rAxa5YSydyEUSsupmL8pQTV4nSFZJQ4KLQFZR");

/// Upper bound on receivers per instruction. Keeps the transaction well under
/// the 1232-byte size limit and the compute budget.
pub const MAX_RECEIVERS: usize = 10;

pub const VAULT_SEED: &[u8] = b"vault";

#[program]
pub mod payouts {
    use super::*;

    /// Spender pays each receiver in `remaining_accounts` the matching entry
    /// of `amounts` (lamports), straight from the spender's wallet.
    pub fn pay_receivers<'info>(
        ctx: Context<'_, '_, 'info, 'info, PayReceivers<'info>>,
        amounts: Vec<u64>,
    ) -> Result<()> {
        let receivers = ctx.remaining_accounts;
        let total = validate(receivers, &amounts)?;

        // A system-owned wallet can spend everything it holds (it is allowed
        // to drop to zero), so the check is simply balance >= total.
        let spender = &ctx.accounts.spender;
        require!(spender.lamports() >= total, PayoutError::InsufficientFunds);

        for (receiver, &amount) in receivers.iter().zip(amounts.iter()) {
            transfer(
                CpiContext::new(
                    ctx.accounts.system_program.to_account_info(),
                    Transfer {
                        from: spender.to_account_info(),
                        to: receiver.clone(),
                    },
                ),
                amount,
            )?;
        }

        emit!(Paid {
            from: spender.key(),
            receivers: receivers.len() as u8,
            total,
            from_vault: false,
        });
        Ok(())
    }

    /// Create the owner's vault PDA. One vault per owner.
    pub fn open_vault(ctx: Context<OpenVault>) -> Result<()> {
        let vault = &mut ctx.accounts.vault;
        vault.owner = ctx.accounts.owner.key();
        vault.bump = ctx.bumps.vault;
        vault.total_deposited = 0;
        vault.total_paid_out = 0;
        Ok(())
    }

    /// Anyone can top up a vault (System Program CPI into the PDA).
    pub fn deposit(ctx: Context<Deposit>, amount: u64) -> Result<()> {
        require!(amount > 0, PayoutError::ZeroAmount);
        transfer(
            CpiContext::new(
                ctx.accounts.system_program.to_account_info(),
                Transfer {
                    from: ctx.accounts.depositor.to_account_info(),
                    to: ctx.accounts.vault.to_account_info(),
                },
            ),
            amount,
        )?;
        let vault = &mut ctx.accounts.vault;
        vault.total_deposited = vault
            .total_deposited
            .checked_add(amount)
            .ok_or(PayoutError::Overflow)?;
        Ok(())
    }

    /// Owner pays receivers out of the vault. Only the vault's owner can sign
    /// this (`has_one = owner` plus the PDA seeds); anyone else is rejected.
    pub fn payout<'info>(
        ctx: Context<'_, '_, 'info, 'info, Payout<'info>>,
        amounts: Vec<u64>,
    ) -> Result<()> {
        let receivers = ctx.remaining_accounts;
        let total = validate(receivers, &amounts)?;

        let vault_info = ctx.accounts.vault.to_account_info();
        let rent_floor = Rent::get()?.minimum_balance(vault_info.data_len());
        let spendable = vault_info.lamports().saturating_sub(rent_floor);
        require!(spendable >= total, PayoutError::InsufficientFunds);

        // The vault is owned by this program, so we can debit it directly.
        // (System Program `transfer` only works FROM system-owned accounts.)
        for (receiver, &amount) in receivers.iter().zip(amounts.iter()) {
            vault_info.sub_lamports(amount)?;
            receiver.add_lamports(amount)?;
        }

        let vault = &mut ctx.accounts.vault;
        vault.total_paid_out = vault
            .total_paid_out
            .checked_add(total)
            .ok_or(PayoutError::Overflow)?;

        emit!(Paid {
            from: vault.key(),
            receivers: receivers.len() as u8,
            total,
            from_vault: true,
        });
        Ok(())
    }

    /// Owner closes the vault; everything left (rent included) goes back to
    /// the owner.
    pub fn close_vault(_ctx: Context<CloseVault>) -> Result<()> {
        Ok(())
    }
}

/// Shared checks for both payout paths. Returns the total to be paid.
fn validate(receivers: &[AccountInfo], amounts: &[u64]) -> Result<u64> {
    require!(!amounts.is_empty(), PayoutError::NoReceivers);
    require!(amounts.len() <= MAX_RECEIVERS, PayoutError::TooManyReceivers);
    require!(
        receivers.len() == amounts.len(),
        PayoutError::ReceiverCountMismatch
    );
    let mut total: u64 = 0;
    for (receiver, &amount) in receivers.iter().zip(amounts.iter()) {
        require!(amount > 0, PayoutError::ZeroAmount);
        require!(receiver.is_writable, PayoutError::ReceiverNotWritable);
        total = total.checked_add(amount).ok_or(PayoutError::Overflow)?;
    }
    Ok(total)
}

#[derive(Accounts)]
pub struct PayReceivers<'info> {
    #[account(mut)]
    pub spender: Signer<'info>,
    pub system_program: Program<'info, System>,
}

#[derive(Accounts)]
pub struct OpenVault<'info> {
    #[account(mut)]
    pub owner: Signer<'info>,
    #[account(
        init,
        payer = owner,
        space = 8 + Vault::INIT_SPACE,
        seeds = [VAULT_SEED, owner.key().as_ref()],
        bump,
    )]
    pub vault: Account<'info, Vault>,
    pub system_program: Program<'info, System>,
}

#[derive(Accounts)]
pub struct Deposit<'info> {
    #[account(mut)]
    pub depositor: Signer<'info>,
    #[account(mut, seeds = [VAULT_SEED, vault.owner.as_ref()], bump = vault.bump)]
    pub vault: Account<'info, Vault>,
    pub system_program: Program<'info, System>,
}

#[derive(Accounts)]
pub struct Payout<'info> {
    pub owner: Signer<'info>,
    #[account(
        mut,
        has_one = owner @ PayoutError::NotVaultOwner,
        seeds = [VAULT_SEED, owner.key().as_ref()],
        bump = vault.bump,
    )]
    pub vault: Account<'info, Vault>,
}

#[derive(Accounts)]
pub struct CloseVault<'info> {
    #[account(mut)]
    pub owner: Signer<'info>,
    #[account(
        mut,
        close = owner,
        has_one = owner @ PayoutError::NotVaultOwner,
        seeds = [VAULT_SEED, owner.key().as_ref()],
        bump = vault.bump,
    )]
    pub vault: Account<'info, Vault>,
}

#[account]
#[derive(InitSpace)]
pub struct Vault {
    pub owner: Pubkey,
    pub bump: u8,
    pub total_deposited: u64,
    pub total_paid_out: u64,
}

#[event]
pub struct Paid {
    pub from: Pubkey,
    pub receivers: u8,
    pub total: u64,
    pub from_vault: bool,
}

#[error_code]
pub enum PayoutError {
    #[msg("Not enough lamports to cover every payment")]
    InsufficientFunds,
    #[msg("Pass at least one receiver")]
    NoReceivers,
    #[msg("Too many receivers for one instruction")]
    TooManyReceivers,
    #[msg("Number of receivers does not match number of amounts")]
    ReceiverCountMismatch,
    #[msg("Every amount must be greater than zero")]
    ZeroAmount,
    #[msg("Receiver accounts must be writable")]
    ReceiverNotWritable,
    #[msg("Only the vault owner can do this")]
    NotVaultOwner,
    #[msg("Arithmetic overflow")]
    Overflow,
}
