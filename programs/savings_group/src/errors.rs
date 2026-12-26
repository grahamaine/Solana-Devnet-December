use anchor_lang::prelude::*;

// Starts at 6100 so the website can tell these from the credits program's errors.
#[error_code(offset = 6100)]
pub enum GroupError {
    #[msg("The name, amount or time between rounds is not allowed")]
    BadTerms,
    #[msg("The group is full")]
    Full,
    #[msg("Already a member of this group")]
    AlreadyMember,
    #[msg("Not a member of this group")]
    NotMember,
    #[msg("The group is not at the right stage for this")]
    WrongStage,
    #[msg("Only the person who started the group can do this")]
    NotCreator,
    #[msg("The order must list every member exactly once")]
    BadOrder,
    #[msg("The members or the order changed since you looked")]
    TermsChanged,
    #[msg("Already paid for this round")]
    AlreadyPaid,
    #[msg("Nothing is owed for that round")]
    NothingOwed,
    #[msg("The pot has to wait: not everyone has paid and the due date has not passed")]
    PotMustWait,
    #[msg("It is not this member's turn to receive")]
    NotTheirTurn,
    #[msg("Money cannot be taken back from this round")]
    CannotTakeBack,
    #[msg("Someone still owes money, so the group stays open")]
    StillOwed,
    #[msg("Arithmetic overflow")]
    Overflow,
}
