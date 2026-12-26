# Savings groups

A **cash round**: everyone pays the same amount each round, and the whole pot goes to one member, until everyone
has had a turn. Page: `/groups`. Program: [`programs/savings_group`](../programs/savings_group/src/lib.rs).

## Why this kind first

Ugandan groups come in two main shapes:

- **Rotating.** In one group studied in Teso, members pay UGX 2,000 a week and "the full amount is given to the person
  whose turn it is in the rotation" ([Cambridge, *Money looks for money*](https://www.cambridge.org/core/product/99B98577C079B109C4E9B1D0720549EA/core-reader)).
- **Savings and loans (VSLA).** 10 to 25 people buy 1 to 5 shares a week, lend to each other, and share out after a year
  ([VSL Associates](https://www.vsla.net/the-vsla-methodology)).

The rotating one is the simplest that is true to life: the pot empties every round and no loans need judging. The
risk both share is the box. One Katine treasurer was attacked at home and robbed of over UGX 4 million, and most
thefts are by group members ([report](https://www.inkl.com/news/village-savings-schemes-in-uganda-train-up-to-counter-theft)).
So here nobody holds the box.

## The rules

1. One person starts the group: name, amount in shillings, and how often. Up to 12 people join by link.
2. They put members in order of turns. **Every** member then agrees to those exact terms. If anyone joins, leaves or
   moves, everyone is asked again. No money moves before that.
3. Each round, everyone pays the same amount, including the person receiving.
4. The pot goes to the member whose turn it is once everyone has paid, or from the due date with what is there. Any
   member can press the button; it can only go to the person the rules pick.
5. Pay late and your share goes straight to the person who was short, not into the pot.
6. Behind when your turn comes? The next member who is up to date goes first. You keep a later turn.
7. If nobody left in line has caught up a full round after the due date, each member can take back what they paid
   for that round.

## What it can't do

- **Make someone pay after they've had the pot.** It shows who owes what, but only the group can chase it. Put the
  most trusted people first.
- **Fines, loans, an emergency fund, or uneven shares.** Not built.
- **Hide anything.** Names and amounts are public, so the app suggests nicknames.
- **Hold shillings.** The pot is test USDC, shown in shillings at the app's fixed test rate.
- **Protect against us.** The wallet that deployed the program can still replace it. Before real money, that key must
  be given up or shared between several people, and the program audited.

## How it holds the money

Each group is a PDA, `["group", creator, id]`, and the pot is a USDC token account that only this PDA can sign for.
Money leaves it in three ways: `pay_out` (to the member the rules pick), `take_back` (to the member who paid it), and
`close_group`, which refuses while rounds are running, so it can only sweep money sent there by mistake.

## Tests

- `cargo test --lib -p savings_group`: the turn rules.
- [`tests/savings_group.ts`](../tests/savings_group.ts): whole groups, late payers, a member who vanishes, and
  attempts to take the pot early, twice, out of turn, from outside or with fake USDC.
- `cd web && npm run test:savings`: the same through the website's server, plus attacks on the fee sponsor.
