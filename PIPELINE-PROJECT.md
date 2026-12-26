# Pipeline 1: New Projects and Hackathons

Project: `2026 · P1 · Solana Devnet December Credits`  
Hackathon / launch: Encode Club x Solana Foundation, Solana Bootcamp December (6 weeks, online)  Deadline (D): **Sunday 17 January 2027, 23:59 UTC** (final checkpoint)  Track: N/A (the bootcamp has one path, no tracks)  
Sponsor or platform headline feature: Token-2022 credit token (NonTransferable, on-mint metadata, no freeze authority) minted by a program PDA inside `buy_credits`, in the same transaction that takes USDC  
Pitch: For people who have never used Solana, who struggle with needing SOL and a wallet before they can pay, this lets them sign in with an email, top up with USDC and split a bill using a Token-2022 credit token with server-paid fees on Solana devnet.

Rules: one hackathon at a time · no stage skipped · submit on D-1 · criteria are the spec · tested before submitted.

**Dates.** Window counted from acceptance into the cohort on 4 Dec 2026 to D (44 days). Encode's checkpoints run every Sunday from 13 Dec to 17 Jan and are "a pace marker rather than a piece of work to submit" (Encode email, 11 Dec). Weeks 5 and 6 both open on 29 Dec.

**Status on 26 Dec 2026: Stage 3 (core build, due today), with items still open in Stages 0 and 1.** Boxes are ticked only where the evidence link shows it. Notes in *italics* say why a box is still open.

## Stage 0. Go or no-go (day 1 to 2): due 5 Dec 2026
- [ ] No other entry is active *(FLUX and Concordium both closed 11 Dec; arbitrum-openhouse-buildathon status not checked)*
- [x] One track chosen: N/A, the bootcamp has no tracks
- [x] Judging criteria and deliverables copied word for word into CRITERIA.md ([CRITERIA.md](CRITERIA.md))
- [ ] Weekly build hours blocked

## Stage 1. Problem and user (by 10%): due 8 Dec 2026
- [x] Pitch sentence at the top of the README ([README](https://github.com/grahamaine/Solana-Devnet-December/blob/main/README.md))
- [ ] 3 user conversations noted *([docs/USER_TEST.md](https://github.com/grahamaine/Solana-Devnet-December/blob/82fd52f/docs/USER_TEST.md) is still an empty template)*
- [x] Hero flow written (5 steps or fewer): sign in with email or wallet, top up, split a bill ([web/README.md](https://github.com/grahamaine/Solana-Devnet-December/blob/82fd52f/web/README.md))
- [x] Out-of-scope list written ([README](https://github.com/grahamaine/Solana-Devnet-December/blob/main/README.md#not-in-this-version))

## Stage 2. Skeleton on the sponsor's network (by 25%): due 15 Dec 2026
- [x] Contract deployed on the sponsor's testnet (explorer link: [credits 6MtcqR…kXsW](https://explorer.solana.com/address/6MtcqRb71Teug8v2nNbYqmGtvZzu54LWuxaZBLLEkXsW?cluster=devnet)) *(addresses in [deployments/devnet.json](https://github.com/grahamaine/Solana-Devnet-December/blob/6ff9e23/deployments/devnet.json); the [live site](https://solana-devnet-december-spender.vercel.app/advanced) reads its config as initialized. pay_receivers is reported live at [7AGWqJ…DNE1](https://explorer.solana.com/address/7AGWqJLjiiML25geh5cXeYRnQ3U2kGKZb7PYHEXeDNE1?cluster=devnet))*
- [x] Live URL opens (https://solana-devnet-december-spender.vercel.app, Vercel deployment of 6ff9e23: success)
- [x] CI passes on main *([ci.yml](https://github.com/grahamaine/Solana-Devnet-December/blob/main/.github/workflows/ci.yml) added 26 Dec; [first green run on main](https://github.com/grahamaine/Solana-Devnet-December/actions/runs/51919499044))*
- [x] Checkpoint 1 submitted with a full description: N/A, Encode checkpoints are pace markers with nothing to submit

## Stage 3. Core build (by 50%): due 26 Dec 2026
- [x] Hero flow passes on testnet from a script, no mocks *(top-up done by script and a [bill split](https://explorer.solana.com/tx/6H1eqkCav3eZuxHUgSaFMBM2GSVSA14uVffNskyFKHgKYwy7tY5QMgoXeGW6QDjtHqinTZpYcTQ32EYNJEcpGa3?cluster=devnet) done by hand on the live site, both on devnet. `npm run buyer` [paid for a split](https://explorer.solana.com/tx/3J58xhAnC2LLLp26VvXyJnsC8PdnMy8eFPgayvnokALVWN9zx2q5UTjV6bYGhVaxWdDqZDcZ7uGrwAJ9LDmX19Y7?cluster=devnet) with x402 from a script on 26 Dec, see [docs/X402.md](https://github.com/grahamaine/Solana-Devnet-December/blob/main/docs/X402.md))*
- [x] Sponsor's headline feature is the heart of the product ([buy_credits](https://github.com/grahamaine/Solana-Devnet-December/blob/82fd52f/programs/credits/src/instructions/buy_credits.rs), [docs/MINT_AUTHORITY.md](https://github.com/grahamaine/Solana-Devnet-December/blob/82fd52f/docs/MINT_AUTHORITY.md))
- [x] Contract tests pass in CI, including failure paths *(22 tests in [tests/](https://github.com/grahamaine/Solana-Devnet-December/blob/main/tests), run by [ci.yml](https://github.com/grahamaine/Solana-Devnet-December/blob/main/.github/workflows/ci.yml); [green on main](https://github.com/grahamaine/Solana-Devnet-December/actions/runs/51919499044))*
- [x] Mid-checkpoint submitted; all feedback answered within 48 hours: N/A, no feedback round in the bootcamp

## Stage 4. Harden and test with users (by 75%): due 6 Jan 2027
- [x] Demo works with my PC switched off (no localhost, no tunnels): site on Vercel, programs on devnet, and test money, a [top-up](https://explorer.solana.com/tx/5G2yt69R37J8W2frgnms26AB1Zzv4wQ83kWxYGbLv4Mg5qEoXnGarjSJbSLgaWoKianEruBywSmEDPyBz9qvkSTM?cluster=devnet) and a [bill split](https://explorer.solana.com/tx/6H1eqkCav3eZuxHUgSaFMBM2GSVSA14uVffNskyFKHgKYwy7tY5QMgoXeGW6QDjtHqinTZpYcTQ32EYNJEcpGa3?cluster=devnet) all worked on the live site
- [ ] Judge path and seeded judge account in README
- [ ] Failure cases handled (failed payment, wrong network, empty wallet) *(code paths in web/src/state/useMove.ts and web/src/lib/errors.ts, not yet tried on the live site)*
- [ ] Secret scan clean; admin functions access-controlled *(admin half done: `has_one = admin` in [admin.rs](https://github.com/grahamaine/Solana-Devnet-December/blob/82fd52f/programs/credits/src/instructions/admin.rs). A gitleaks scan of the full history on 26 Dec found nothing. Open: GitGuardian flagged 2 high-entropy secrets in commit 82fd52f on 22 Dec, still to be reviewed there)*
- [ ] 5 people used the hero flow; fixes noted

## Stage 5. Feature freeze and story (D-5): due 12 Jan 2027
- [ ] No feature commits after the freeze
- [ ] 2 to 4 minute video uploaded (____)
- [ ] 5 to 7 slide deck (____)
- [ ] README opens with pitch, video, live link and judge path

## Stage 6. Pre-submission test (D-2), on a clean device: due 15 Jan 2027
- [ ] All contract tests and the end-to-end testnet script pass
- [ ] Front end builds; lint passes; dependency audit has no critical issues
- [ ] Live URL works on phone and laptop in a private window
- [ ] Every explorer link resolves; network labelled; test funds in place
- [ ] Video and deck open for someone not signed in
- [ ] Setup works from a fresh clone
- [ ] Every criterion in CRITERIA.md scores 4/5 or higher, with evidence

## Stage 7. Submit and freeze (D-1): due 16 Jan 2027
- [ ] Every form field filled; track selected
- [ ] Confirmation email saved
- [ ] Release tagged `v1.0-submission`; no pushes to main until results
- [ ] Demo uptime and hosting limits checked daily until results

## Stage 8. Review (results + 7 days): due 24 Jan 2027 (D+7; move it if Encode announces results later)
- [ ] Compared with the winners
- [ ] 3 lessons added to the lessons log
- [ ] Next step decided: grant, keep building, or archive
