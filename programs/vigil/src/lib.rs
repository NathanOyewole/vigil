use anchor_lang::prelude::*;
use anchor_spl::token::{self, Token, TokenAccount, Transfer};
use anchor_spl::associated_token::AssociatedToken;

declare_id!("VIGIL111111111111111111111111111111111111111");

#[program]
pub mod vigil {
    use super::*;

    /// Initialize a new Vigil guard policy for a token pair
    pub fn initialize_policy(
        ctx: Context<InitializePolicy>,
        token_a: Pubkey,
        token_b: Pubkey,
        max_price_gap_bps: u16, // basis points (100 = 1%)
        authority: Pubkey,
    ) -> Result<()> {
        let policy = &mut ctx.accounts.policy;
        policy.token_a = token_a;
        policy.token_b = token_b;
        policy.max_price_gap_bps = max_price_gap_bps;
        policy.authority = authority;
        policy.is_active = true;
        policy.total_checks = 0;
        policy.blocked_count = 0;
        policy.allowed_count = 0;
        policy.bump = ctx.bumps.policy;
        Ok(())
    }

    /// Record a guard decision (allow/block) for a swap
    pub fn record_decision(
        ctx: Context<RecordDecision>,
        swap_amount_a: u64,
        swap_amount_b: u64,
        coingecko_price_a: u64,  // price in USD * 1e8
        coingecko_price_b: u64,  // price in USD * 1e8
        dex_quote_a: u64,        // DEX quote amount
        dex_quote_b: u64,        // DEX quote amount
        allowed: bool,
        reason: String,
    ) -> Result<()> {
        let policy = &mut ctx.accounts.policy;
        require!(policy.is_active, VigilError::PolicyInactive);
        require!(policy.authority == ctx.accounts.authority.key(), VigilError::Unauthorized);

        let decision = &mut ctx.accounts.decision;
        decision.policy = policy.key();
        decision.swap_amount_a = swap_amount_a;
        decision.swap_amount_b = swap_amount_b;
        decision.coingecko_price_a = coingecko_price_a;
        decision.coingecko_price_b = coingecko_price_b;
        decision.dex_quote_a = dex_quote_a;
        decision.dex_quote_b = dex_quote_b;
        decision.allowed = allowed;
        decision.reason = reason;
        decision.timestamp = Clock::get()?.unix_timestamp;
        decision.bump = ctx.bumps.decision;

        policy.total_checks = policy.total_checks.checked_add(1).unwrap();
        if allowed {
            policy.allowed_count = policy.allowed_count.checked_add(1).unwrap();
        } else {
            policy.blocked_count = policy.blocked_count.checked_add(1).unwrap();
        }

        emit!(DecisionRecorded {
            policy: policy.key(),
            decision: decision.key(),
            allowed,
            timestamp: decision.timestamp,
        });

        Ok(())
    }

    /// Update policy parameters (authority only)
    pub fn update_policy(
        ctx: Context<UpdatePolicy>,
        max_price_gap_bps: Option<u16>,
        is_active: Option<bool>,
    ) -> Result<()> {
        let policy = &mut ctx.accounts.policy;
        require!(policy.authority == ctx.accounts.authority.key(), VigilError::Unauthorized);

        if let Some(gap) = max_price_gap_bps {
            policy.max_price_gap_bps = gap;
        }
        if let Some(active) = is_active {
            policy.is_active = active;
        }
        Ok(())
    }

    /// Close policy and reclaim rent
    pub fn close_policy(_ctx: Context<ClosePolicy>) -> Result<()> {
        Ok(())
    }
}

#[derive(Accounts)]
#[instruction(token_a: Pubkey, token_b: Pubkey)]
pub struct InitializePolicy<'info> {
    #[account(
        init,
        payer = authority,
        space = 8 + Policy::INIT_SPACE,
        seeds = [b"policy", token_a.as_ref(), token_b.as_ref()],
        bump
    )]
    pub policy: Account<'info, Policy>,

    #[account(mut)]
    pub authority: Signer<'info>,
    pub system_program: Program<'info, System>,
}

#[derive(Accounts)]
pub struct RecordDecision<'info> {
    #[account(mut, has_one = authority)]
    pub policy: Account<'info, Policy>,

    #[account(
        init,
        payer = authority,
        space = 8 + Decision::INIT_SPACE,
        seeds = [b"decision", policy.key().as_ref(), &policy.total_checks.to_le_bytes()],
        bump
    )]
    pub decision: Account<'info, Decision>,

    #[account(mut)]
    pub authority: Signer<'info>,
    pub system_program: Program<'info, System>,
}

#[derive(Accounts)]
pub struct UpdatePolicy<'info> {
    #[account(mut, has_one = authority)]
    pub policy: Account<'info, Policy>,
    pub authority: Signer<'info>,
}

#[derive(Accounts)]
pub struct ClosePolicy<'info> {
    #[account(mut, has_one = authority, close = authority)]
    pub policy: Account<'info, Policy>,
    pub authority: Signer<'info>,
}

#[account]
#[derive(InitSpace)]
pub struct Policy {
    pub token_a: Pubkey,
    pub token_b: Pubkey,
    pub max_price_gap_bps: u16,
    pub authority: Pubkey,
    pub is_active: bool,
    pub total_checks: u64,
    pub blocked_count: u64,
    pub allowed_count: u64,
    pub bump: u8,
}

#[account]
#[derive(InitSpace)]
pub struct Decision {
    pub policy: Pubkey,
    pub swap_amount_a: u64,
    pub swap_amount_b: u64,
    pub coingecko_price_a: u64,
    pub coingecko_price_b: u64,
    pub dex_quote_a: u64,
    pub dex_quote_b: u64,
    pub allowed: bool,
    #[max_len(256)]
    pub reason: String,
    pub timestamp: i64,
    pub bump: u8,
}

#[event]
pub struct DecisionRecorded {
    pub policy: Pubkey,
    pub decision: Pubkey,
    pub allowed: bool,
    pub timestamp: i64,
}

#[error_code]
pub enum VigilError {
    #[msg("Policy is not active")]
    PolicyInactive,
    #[msg("Unauthorized: only policy authority can perform this action")]
    Unauthorized,
    #[msg("Price gap exceeds maximum allowed threshold")]
    PriceGapExceeded,
    #[msg("Invalid token pair for this policy")]
    InvalidTokenPair,
}