//! Savings groups: the "cash round" many people in Uganda already run with a notebook and a treasurer.
//!
//! Everyone pays the same amount each round, and the whole pot goes to one member, in an order all of
//! them agreed to. The pot sits in a token account owned by the group's PDA, so there is no treasurer:
//! no instruction lets anyone, the person who started the group included, choose where the money goes.
//! The rules and their limits are written up in docs/SAVINGS_GROUPS.md.
//!
//! Powered & rendered by thee AGENCY Consults (UG) Limited — Innovation Unleashed.

use anchor_lang::prelude::*;
use anchor_spl::{
    associated_token::AssociatedToken,
    token::{close_account, transfer_checked, CloseAccount, Mint, Token, TokenAccount, TransferChecked},
};

pub mod errors;
pub mod state;

use errors::GroupError;
use state::*;

declare_id!("Gdken63MYiiAdKt72sjqCAYsteABcEzzCFKJ71swpLPe");

pub const GROUP_SEED: &[u8] = b"group";
pub const NEW_GROUPS_SEED: &[u8] = b"new-groups";

#[program]
pub mod savings_group {
    use super::*;

    /// Start a group and join it as the first member. Holds no money yet.
    pub fn create_group(
        ctx: Context<CreateGroup>,
        id: u64,
        name: [u8; 32],
        contribution: u64,
        period: i64,
        member_name: [u8; 24],
    ) -> Result<()> {
        require!(
            name[0] != 0
                && (1..=MAX_CONTRIBUTION).contains(&contribution)
                && (MIN_PERIOD..=MAX_PERIOD).contains(&period),
            GroupError::BadTerms
        );
        ctx.accounts.group.set_inner(Group {
            creator: ctx.accounts.creator.key(),
            rent_payer: ctx.accounts.payer.key(),
            usdc_mint: ctx.accounts.usdc_mint.key(),
            id,
            name,
            contribution,
            period,
            due_at: 0,
            version: 0,
            round: 0,
            status: Status::Open,
            bump: ctx.bumps.group,
            members: vec![],
        });
        add_member(&mut ctx.accounts.group, ctx.accounts.creator.key(), member_name)
    }

    /// Join before the rounds start. If the order was already set, everyone is asked again.
    pub fn join_group(ctx: Context<MemberAction>, member_name: [u8; 24]) -> Result<()> {
        add_member(&mut ctx.accounts.group, ctx.accounts.member.key(), member_name)
    }

    /// Before the rounds start: leave, or be removed by the person who started the group.
    pub fn remove_member(ctx: Context<MemberAction>, wallet: Pubkey) -> Result<()> {
        let group = &mut ctx.accounts.group;
        let signer = ctx.accounts.member.key();
        require!(matches!(group.status, Status::Open | Status::Agreeing), GroupError::WrongStage);
        require!(signer == wallet || signer == group.creator, GroupError::NotCreator);
        require!(wallet != group.creator, GroupError::WrongStage); // they close the group instead
        let i = group.find(&wallet).ok_or(GroupError::NotMember)?;
        group.members.remove(i);
        group.terms_changed(Status::Open);
        Ok(())
    }

    /// The person who started the group puts the members in order of turns. `order[t]` is the current
    /// position of the member who should get turn t. Nothing starts until every member agrees.
    pub fn set_order(ctx: Context<MemberAction>, order: Vec<u8>) -> Result<()> {
        let group = &mut ctx.accounts.group;
        require_keys_eq!(ctx.accounts.member.key(), group.creator, GroupError::NotCreator);
        require!(matches!(group.status, Status::Open | Status::Agreeing), GroupError::WrongStage);
        let n = group.members.len();
        require!(n >= MIN_MEMBERS, GroupError::WrongStage);
        let mut seen = [false; MAX_MEMBERS];
        require!(order.len() == n, GroupError::BadOrder);
        for &i in &order {
            require!((i as usize) < n && !seen[i as usize], GroupError::BadOrder);
            seen[i as usize] = true;
        }
        group.members = order.iter().map(|&i| group.members[i as usize].clone()).collect();
        group.terms_changed(Status::Agreeing);
        Ok(())
    }

    /// Agree to the members, amount, timing and order as they stand. The last one to agree starts round 1.
    pub fn agree(ctx: Context<MemberAction>, version: u32) -> Result<()> {
        let group = &mut ctx.accounts.group;
        require!(group.status == Status::Agreeing, GroupError::WrongStage);
        require!(group.version == version, GroupError::TermsChanged);
        let i = group.find(&ctx.accounts.member.key()).ok_or(GroupError::NotMember)?;
        group.members[i].agreed = true;
        if group.members.iter().all(|m| m.agreed) {
            group.status = Status::Running;
            group.due_at = Clock::get()?.unix_timestamp.saturating_add(group.period);
        }
        Ok(())
    }

    /// Pay this round's contribution into the pot. `round` guards against paying a round you didn't see.
    pub fn contribute(ctx: Context<Contribute>, round: u8) -> Result<()> {
        let group = &mut ctx.accounts.group;
        require!(group.status == Status::Running && group.round == round, GroupError::WrongStage);
        let i = group.find(&ctx.accounts.member.key()).ok_or(GroupError::NotMember)?;
        require!(!group.members[i].has_paid(round), GroupError::AlreadyPaid);
        group.members[i].paid |= 1 << round;
        let amount = group.contribution;
        transfer_checked(
            CpiContext::new(
                ctx.accounts.token_program.to_account_info(),
                TransferChecked {
                    from: ctx.accounts.member_usdc.to_account_info(),
                    mint: ctx.accounts.usdc_mint.to_account_info(),
                    to: ctx.accounts.pot.to_account_info(),
                    authority: ctx.accounts.member.to_account_info(),
                },
            ),
            amount,
            ctx.accounts.usdc_mint.decimals,
        )?;
        emit!(Contributed { group: group.key(), member: ctx.accounts.member.key(), round, amount, late: false });
        Ok(())
    }

    /// Pay for a round that has already been paid out. The money goes straight to the member who was
    /// short that round, never into the pot.
    pub fn pay_late(ctx: Context<PayLate>, round: u8) -> Result<()> {
        let group = &mut ctx.accounts.group;
        require!(
            matches!(group.status, Status::Running | Status::Finished) && round < group.round,
            GroupError::WrongStage
        );
        let i = group.find(&ctx.accounts.member.key()).ok_or(GroupError::NotMember)?;
        require!(!group.members[i].has_paid(round), GroupError::NothingOwed);
        require_keys_eq!(
            ctx.accounts.receiver.key(),
            group.members[round as usize].wallet,
            GroupError::NotTheirTurn
        );
        group.members[i].paid |= 1 << round;
        let amount = group.contribution;
        transfer_checked(
            CpiContext::new(
                ctx.accounts.token_program.to_account_info(),
                TransferChecked {
                    from: ctx.accounts.member_usdc.to_account_info(),
                    mint: ctx.accounts.usdc_mint.to_account_info(),
                    to: ctx.accounts.receiver_usdc.to_account_info(),
                    authority: ctx.accounts.member.to_account_info(),
                },
            ),
            amount,
            ctx.accounts.usdc_mint.decimals,
        )?;
        emit!(Contributed { group: group.key(), member: ctx.accounts.member.key(), round, amount, late: true });
        Ok(())
    }

    /// Send the pot to the member whose turn it is. Any member can press the button; the rules in
    /// `Group::receiver` alone decide who gets it.
    pub fn pay_out(ctx: Context<PayOut>, round: u8) -> Result<()> {
        let now = Clock::get()?.unix_timestamp;
        let group = &mut ctx.accounts.group;
        require!(group.find(&ctx.accounts.member.key()).is_some(), GroupError::NotMember);
        require!(group.status == Status::Running && group.round == round, GroupError::WrongStage);
        let i = group.receiver(now).ok_or(GroupError::PotMustWait)?;
        let receiver = ctx.accounts.receiver.key();
        require_keys_eq!(receiver, group.members[i].wallet, GroupError::NotTheirTurn);
        let amount = group.pot().ok_or(GroupError::Overflow)?;
        group.advance(i, now);
        ctx.accounts.group.send(
            &ctx.accounts.token_program,
            &ctx.accounts.usdc_mint,
            &ctx.accounts.pot,
            &ctx.accounts.receiver_usdc,
            amount,
        )?;
        emit!(PaidOut { group: ctx.accounts.group.key(), receiver, round, amount });
        Ok(())
    }

    /// If the pot is stuck because nobody left in line is up to date, take back your own payment
    /// for this round.
    pub fn take_back(ctx: Context<Contribute>) -> Result<()> {
        let group = &mut ctx.accounts.group;
        require!(group.stuck(Clock::get()?.unix_timestamp), GroupError::CannotTakeBack);
        let i = group.find(&ctx.accounts.member.key()).ok_or(GroupError::NotMember)?;
        let round = group.round;
        require!(group.members[i].has_paid(round), GroupError::CannotTakeBack);
        group.members[i].paid &= !(1 << round);
        ctx.accounts.group.send(
            &ctx.accounts.token_program,
            &ctx.accounts.usdc_mint,
            &ctx.accounts.pot,
            &ctx.accounts.member_usdc,
            ctx.accounts.group.contribution,
        )
    }

    /// Close a group that never started, or that finished with nobody owing. Returns the account deposits
    /// to whoever paid them.
    pub fn close_group(ctx: Context<CloseGroup>) -> Result<()> {
        let group = &ctx.accounts.group;
        require!(group.status != Status::Running, GroupError::WrongStage);
        require!(group.status != Status::Finished || group.nobody_owes(), GroupError::StillOwed);
        // No contribution can be in here now. Anything left was sent to the address by mistake, and an
        // account that isn't empty can't be closed.
        let stray = ctx.accounts.pot.amount;
        if stray > 0 {
            let to = ctx.accounts.creator_usdc.as_ref().ok_or(ErrorCode::ConstraintTokenOwner)?;
            group.send(&ctx.accounts.token_program, &ctx.accounts.usdc_mint, &ctx.accounts.pot, to, stray)?;
        }
        let id = group.id.to_le_bytes();
        let bump = [group.bump];
        close_account(CpiContext::new_with_signer(
            ctx.accounts.token_program.to_account_info(),
            CloseAccount {
                account: ctx.accounts.pot.to_account_info(),
                destination: ctx.accounts.rent_payer.to_account_info(),
                authority: group.to_account_info(),
            },
            &[&[GROUP_SEED, group.creator.as_ref(), &id, &bump]],
        ))
    }
}

fn add_member(group: &mut Group, wallet: Pubkey, name: [u8; 24]) -> Result<()> {
    require!(matches!(group.status, Status::Open | Status::Agreeing), GroupError::WrongStage);
    require!(name[0] != 0, GroupError::BadTerms);
    require!(group.members.len() < MAX_MEMBERS, GroupError::Full);
    require!(group.find(&wallet).is_none(), GroupError::AlreadyMember);
    group.members.push(Member { wallet, name, paid: 0, agreed: false });
    group.terms_changed(Status::Open);
    Ok(())
}

trait SendFromPot<'info> {
    fn send(
        &self,
        token_program: &Program<'info, Token>,
        mint: &Account<'info, Mint>,
        pot: &Account<'info, TokenAccount>,
        to: &Account<'info, TokenAccount>,
        amount: u64,
    ) -> Result<()>;
}

impl<'info> SendFromPot<'info> for Account<'info, Group> {
    /// Moves money out of the pot, signed by the group's PDA.
    fn send(
        &self,
        token_program: &Program<'info, Token>,
        mint: &Account<'info, Mint>,
        pot: &Account<'info, TokenAccount>,
        to: &Account<'info, TokenAccount>,
        amount: u64,
    ) -> Result<()> {
        let id = self.id.to_le_bytes();
        let bump = [self.bump];
        transfer_checked(
            CpiContext::new_with_signer(
                token_program.to_account_info(),
                TransferChecked {
                    from: pot.to_account_info(),
                    mint: mint.to_account_info(),
                    to: to.to_account_info(),
                    authority: self.to_account_info(),
                },
                &[&[GROUP_SEED, self.creator.as_ref(), &id, &bump]],
            ),
            amount,
            mint.decimals,
        )
    }
}

#[derive(Accounts)]
#[instruction(id: u64)]
pub struct CreateGroup<'info> {
    /// Pays the account deposits. Can be the creator, or the app's sponsor.
    #[account(mut)]
    pub payer: Signer<'info>,
    pub creator: Signer<'info>,
    #[account(
        init,
        payer = payer,
        space = 8 + Group::INIT_SPACE,
        seeds = [GROUP_SEED, creator.key().as_ref(), &id.to_le_bytes()],
        bump
    )]
    pub group: Account<'info, Group>,
    pub usdc_mint: Account<'info, Mint>,
    #[account(init, payer = payer, associated_token::mint = usdc_mint, associated_token::authority = group)]
    pub pot: Account<'info, TokenAccount>,
    /// CHECK: never read or written. Being named in every create_group makes new groups countable from
    /// this address's history, which is how the sponsor caps the deposits it pays in a day.
    #[account(seeds = [NEW_GROUPS_SEED], bump)]
    pub new_groups: UncheckedAccount<'info>,
    pub token_program: Program<'info, Token>,
    pub associated_token_program: Program<'info, AssociatedToken>,
    pub system_program: Program<'info, System>,
}

/// Joining, leaving, ordering and agreeing: no money involved.
#[derive(Accounts)]
pub struct MemberAction<'info> {
    pub member: Signer<'info>,
    #[account(mut)]
    pub group: Account<'info, Group>,
}

#[derive(Accounts)]
pub struct Contribute<'info> {
    pub member: Signer<'info>,
    #[account(mut, has_one = usdc_mint)]
    pub group: Account<'info, Group>,
    pub usdc_mint: Account<'info, Mint>,
    #[account(mut, associated_token::mint = usdc_mint, associated_token::authority = group)]
    pub pot: Account<'info, TokenAccount>,
    #[account(mut, token::mint = usdc_mint, token::authority = member)]
    pub member_usdc: Account<'info, TokenAccount>,
    pub token_program: Program<'info, Token>,
}

#[derive(Accounts)]
pub struct PayLate<'info> {
    /// Pays the deposit if the receiver has no USDC account.
    #[account(mut)]
    pub payer: Signer<'info>,
    pub member: Signer<'info>,
    #[account(mut, has_one = usdc_mint)]
    pub group: Account<'info, Group>,
    pub usdc_mint: Account<'info, Mint>,
    #[account(mut, token::mint = usdc_mint, token::authority = member)]
    pub member_usdc: Account<'info, TokenAccount>,
    /// CHECK: must be the member who received that round, checked in the handler.
    pub receiver: UncheckedAccount<'info>,
    #[account(init_if_needed, payer = payer, associated_token::mint = usdc_mint, associated_token::authority = receiver)]
    pub receiver_usdc: Account<'info, TokenAccount>,
    pub token_program: Program<'info, Token>,
    pub associated_token_program: Program<'info, AssociatedToken>,
    pub system_program: Program<'info, System>,
}

#[derive(Accounts)]
pub struct PayOut<'info> {
    /// Pays the deposit if the receiver has no USDC account.
    #[account(mut)]
    pub payer: Signer<'info>,
    pub member: Signer<'info>,
    #[account(mut, has_one = usdc_mint)]
    pub group: Account<'info, Group>,
    pub usdc_mint: Account<'info, Mint>,
    #[account(mut, associated_token::mint = usdc_mint, associated_token::authority = group)]
    pub pot: Account<'info, TokenAccount>,
    /// CHECK: must be the member the rules pick, checked in the handler.
    pub receiver: UncheckedAccount<'info>,
    #[account(init_if_needed, payer = payer, associated_token::mint = usdc_mint, associated_token::authority = receiver)]
    pub receiver_usdc: Account<'info, TokenAccount>,
    pub token_program: Program<'info, Token>,
    pub associated_token_program: Program<'info, AssociatedToken>,
    pub system_program: Program<'info, System>,
}

#[derive(Accounts)]
pub struct CloseGroup<'info> {
    pub creator: Signer<'info>,
    #[account(mut, has_one = creator, has_one = rent_payer, has_one = usdc_mint, close = rent_payer)]
    pub group: Account<'info, Group>,
    pub usdc_mint: Account<'info, Mint>,
    #[account(mut, associated_token::mint = usdc_mint, associated_token::authority = group)]
    pub pot: Account<'info, TokenAccount>,
    /// Only needed when there is stray money in the pot.
    #[account(mut, token::mint = usdc_mint, token::authority = creator)]
    pub creator_usdc: Option<Account<'info, TokenAccount>>,
    /// CHECK: only receives lamports; has_one pins it to who paid the deposits.
    #[account(mut)]
    pub rent_payer: UncheckedAccount<'info>,
    pub token_program: Program<'info, Token>,
}

#[event]
pub struct Contributed {
    pub group: Pubkey,
    pub member: Pubkey,
    pub round: u8,
    pub amount: u64,
    pub late: bool,
}

#[event]
pub struct PaidOut {
    pub group: Pubkey,
    pub receiver: Pubkey,
    pub round: u8,
    pub amount: u64,
}
