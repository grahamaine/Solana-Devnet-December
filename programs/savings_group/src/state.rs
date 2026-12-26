use anchor_lang::prelude::*;

pub const MAX_MEMBERS: usize = 12;
pub const MIN_MEMBERS: usize = 2;
pub const MIN_PERIOD: i64 = 5; // seconds; short so that tests and demos can run a whole group
pub const MAX_PERIOD: i64 = 31 * 86_400;
pub const MAX_CONTRIBUTION: u64 = 10_000_000_000; // 10,000 USDC

#[derive(AnchorSerialize, AnchorDeserialize, InitSpace, Clone, Copy, PartialEq, Eq, Debug)]
pub enum Status {
    /// People can join. No money is held.
    Open,
    /// The order of turns is set and each member is being asked to agree. No money is held.
    Agreeing,
    /// Everyone agreed. Rounds are running.
    Running,
    /// Every member has had their turn.
    Finished,
}

#[derive(AnchorSerialize, AnchorDeserialize, InitSpace, Clone, Debug)]
pub struct Member {
    pub wallet: Pubkey,
    /// UTF-8, padded with zeros. Public, like everything on chain.
    pub name: [u8; 24],
    /// Bit r is set once this member has paid for round r.
    pub paid: u16,
    pub agreed: bool,
}

impl Member {
    pub fn has_paid(&self, round: u8) -> bool {
        self.paid & (1 << round) != 0
    }
    /// Paid for this round and every one before it.
    pub fn up_to_date(&self, round: u8) -> bool {
        (0..=round).all(|r| self.has_paid(r))
    }
}

#[account]
#[derive(InitSpace)]
pub struct Group {
    /// Sets the order of turns. Has no power over the money.
    pub creator: Pubkey,
    /// Gets the account deposits back when the group is closed.
    pub rent_payer: Pubkey,
    pub usdc_mint: Pubkey,
    pub id: u64,
    pub name: [u8; 32],
    /// What each member pays each round, in base units.
    pub contribution: u64,
    /// Seconds between rounds.
    pub period: i64,
    /// When the current round's payments are due.
    pub due_at: i64,
    /// Goes up whenever the members or the order change, so nobody agrees to something they didn't see.
    pub version: u32,
    pub round: u8,
    pub status: Status,
    pub bump: u8,
    /// In order of turns: members[r] receives (or received) round r.
    #[max_len(MAX_MEMBERS)]
    pub members: Vec<Member>,
}

impl Group {
    pub fn find(&self, wallet: &Pubkey) -> Option<usize> {
        self.members.iter().position(|m| m.wallet == *wallet)
    }

    /// Any change to who is in or in what order: earlier agreement no longer counts.
    pub fn terms_changed(&mut self, status: Status) {
        self.status = status;
        self.version += 1;
        self.members.iter_mut().for_each(|m| m.agreed = false);
    }

    /// Everything paid in for the current round. Earlier rounds have already been paid out.
    pub fn pot(&self) -> Option<u64> {
        let payers = self.members.iter().filter(|m| m.has_paid(self.round)).count() as u64;
        payers.checked_mul(self.contribution)
    }

    /// Who may receive the pot right now, or None if it has to wait.
    ///
    /// The member whose turn it is receives once everyone has paid, or from the due date with whatever
    /// is in the pot. If they are behind themselves by then, the next member in line who is up to date
    /// goes first.
    pub fn receiver(&self, now: i64) -> Option<usize> {
        if self.status != Status::Running {
            return None;
        }
        let round = self.round as usize;
        let due = now >= self.due_at;
        if !due && !self.members.iter().all(|m| m.has_paid(self.round)) {
            return None;
        }
        if due {
            (round..self.members.len()).find(|&i| self.members[i].up_to_date(self.round))
        } else {
            self.members[round].up_to_date(self.round).then_some(round)
        }
    }

    /// True when the pot is stuck: a full period after the due date, nobody still waiting for a turn is
    /// up to date. Then each member may take back what they paid for this round.
    pub fn stuck(&self, now: i64) -> bool {
        self.status == Status::Running
            && now >= self.due_at.saturating_add(self.period)
            && self.receiver(now).is_none()
    }

    /// Records that member `i` received this round, and moves to the next.
    pub fn advance(&mut self, i: usize, now: i64) {
        let round = self.round as usize;
        self.members[round..=i].rotate_right(1);
        self.round += 1;
        if self.round as usize == self.members.len() {
            self.status = Status::Finished;
        } else {
            // Paid out early: keep the calendar. Paid out late: give everyone a full period.
            self.due_at = self.due_at.max(now).saturating_add(self.period);
        }
    }

    pub fn nobody_owes(&self) -> bool {
        self.members.iter().all(|m| (0..self.round).all(|r| m.has_paid(r)))
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    const DUE: i64 = 1_000;
    fn group(n: usize) -> Group {
        let member = |i| Member { wallet: Pubkey::new_from_array([i as u8 + 1; 32]), name: [0; 24], paid: 0, agreed: true };
        Group {
            creator: Pubkey::default(), rent_payer: Pubkey::default(), usdc_mint: Pubkey::default(), id: 0, name: [0; 32],
            contribution: 10, period: 100, due_at: DUE, version: 0, round: 0, status: Status::Running, bump: 0,
            members: (0..n).map(member).collect(),
        }
    }
    fn pay(g: &mut Group, i: usize) {
        let r = g.round;
        g.members[i].paid |= 1 << r;
    }
    fn who(g: &Group) -> Vec<u8> {
        g.members.iter().map(|m| m.wallet.to_bytes()[0]).collect()
    }

    #[test]
    fn waits_for_everyone_before_the_due_date() {
        let mut g = group(3);
        pay(&mut g, 0);
        pay(&mut g, 1);
        assert_eq!(g.receiver(DUE - 1), None);
        pay(&mut g, 2);
        assert_eq!(g.receiver(DUE - 1), Some(0));
        assert_eq!(g.pot(), Some(30));
    }

    #[test]
    fn pays_what_is_there_from_the_due_date() {
        let mut g = group(3);
        pay(&mut g, 0);
        assert_eq!(g.receiver(DUE), Some(0));
        assert_eq!(g.pot(), Some(10));
    }

    #[test]
    fn a_member_who_is_behind_loses_their_place_but_not_their_turn() {
        let mut g = group(4);
        pay(&mut g, 2);
        pay(&mut g, 3);
        assert_eq!(g.receiver(DUE), Some(2));
        g.advance(2, DUE);
        assert_eq!(who(&g), [3, 1, 2, 4]);
        assert_eq!((g.round, g.due_at), (1, DUE + 100));
    }

    #[test]
    fn owing_an_earlier_round_counts_as_behind() {
        let mut g = group(2);
        pay(&mut g, 0);
        g.advance(0, DUE);
        pay(&mut g, 0);
        pay(&mut g, 1); // paid round 1, still owes round 0
        assert_eq!(g.receiver(DUE), None);
        assert_eq!(g.receiver(g.due_at), None);
        assert!(!g.stuck(g.due_at + 99));
        assert!(g.stuck(g.due_at + 100));
        g.members[1].paid |= 1;
        assert_eq!(g.receiver(g.due_at), Some(1));
        assert!(!g.stuck(g.due_at + 100));
    }

    #[test]
    fn a_full_group_gives_everyone_exactly_one_turn() {
        let mut g = group(MAX_MEMBERS);
        let mut received = vec![];
        for _ in 0..MAX_MEMBERS {
            (0..MAX_MEMBERS).for_each(|i| pay(&mut g, i));
            let i = g.receiver(0).unwrap();
            received.push(g.members[i].wallet);
            g.advance(i, 0);
        }
        assert_eq!(g.status, Status::Finished);
        assert_eq!(received, g.members.iter().map(|m| m.wallet).collect::<Vec<_>>());
        assert_eq!(g.receiver(i64::MAX), None);
        assert!(g.nobody_owes());
        // Early payouts keep the calendar.
        assert_eq!(g.due_at, DUE + 100 * (MAX_MEMBERS as i64 - 1));
    }
}
