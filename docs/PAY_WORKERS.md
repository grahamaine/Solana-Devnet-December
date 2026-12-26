# Pay your workers (test)

A small employer or co-op keeps a list of people and amounts in shillings, checks it, and pays everyone with one approval.
Test money only. It is on whenever [sending to a phone](MOBILE_MONEY.md#sending-to-a-phone) is on, and needs no new keys.

- **Who can be paid:** an MTN Uganda phone (no account needed), or the account number of someone who uses the app.
- **Up to 20 people** in a list, of which up to 10 account numbers. UGX 500 to 1,000,000 each. Five lists a day.
- **Paste a list** from WhatsApp or a notebook app: `Okello 0772 123 456 15,000`, one person on each line.
- **Names never leave the device.** Phone numbers go to MTN and are not stored by us.

## How it works

No new Solana program. One transaction holds a USDC transfer to each account, plus one transfer to the sponsor wallet that
covers all the phones, so either everyone's money moves or nobody's does. The user signs it, and the server adds its
signature only if it is byte for byte the payment it built. Then the server asks MTN to pay each phone.

1. `POST /api/pay-list` checks the list and returns the payment to sign.
2. `POST /api/pay-list/pay` sends it.
3. `POST /api/pay-list/status` pays the phones and says where each person has got to. Safe to call again and again.

## Paying the wrong person

- A phone must be an MTN Uganda number (076 to 079). Airtel numbers are refused before any money moves.
- An account number must already have been opened here. One that hasn't stops the whole list and is pointed out.
- The same person twice in a list is refused, even if the phone is written two ways.
- If MTN can't pay someone, the others are still paid, that person is marked **Not paid**, and their share comes back once.
- A wrong number that belongs to another MTN customer can't be caught yet. The check screen asks to read each number back.

## Paying the same list twice

The payment leaves a marker on-chain named after the list: who pays, the day, the note, the people and the amounts. The chain
takes each marker once, so the same list can't be paid twice, even from two phones at the same moment. Trying again shows how
the first one went, and finishes it if it was cut short. To pay the same people again on purpose, change the day or the note.

If someone on a changed list was already paid for that day from this device, the page asks for a tick first. It can't see
lists paid from another device unless they are exactly the same.

## Tried for real

On 26 Dec 2026, on the live site, one approval paid two phones UGX 1,500 each. [The payment](https://explorer.solana.com/tx/4wnTVzqc4BN7yXrPCvULXwAFgQifrbtTMm4mMAsd1Ezmwb3knJVbDpNU19EukuXHUsodWn4LbFRPUn8FrbrE6Z6k?cluster=devnet) moved 0.693322 test USDC, the
user paid no network fee, and MTN's test system confirmed both phones.

## Not done yet

- A failed phone and its refund have only been tested with the stand-in in `web/scripts/fake-mtn.ts`, not with MTN itself.
- Nothing finishes a list in the background. If the page is closed too early, open it again, or enter the same list.
- If MTN refuses a request outright instead of accepting it and failing it later, that person stays on **Waiting**.
- Airtel Money, looking up the name on a phone number, and a live exchange rate.

`cd web && npm run test:pay-workers` pays mixed lists, fails some, repeats them and tries to cheat. `scripts/test-localnet.sh web` sets it all up.
