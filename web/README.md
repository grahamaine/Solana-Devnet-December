# Web app (Next.js + Solana Kit)

A beginner signs in with an email or a wallet, tops up, and splits a bill, without ever needing SOL.

| Page | What it does |
|---|---|
| `/` | Two doors in (email, wallet), then balance and the next step |
| `/top-up` | Free test money, then USDC → credits in one transaction |
| `/split` | The paid feature: one credit splits one bill, verified on the server |
| `/pay` | The Pay tab: every way to pay someone |
| `/pay-workers` | One list of phones and accounts, in shillings, paid with one approval, see [`../docs/PAY_WORKERS.md`](../docs/PAY_WORKERS.md) |
| `/history`, `/help`, `/account` | Receipts, plain answers, account number and key export |
| `/api/x402/split` | The same feature for scripts and AI agents: pay per request, see [`../docs/X402.md`](../docs/X402.md) |
| `/bills`, `/bills/request` | Check and pay a supplier's bill, or make one to send, see [`../docs/BILLS.md`](../docs/BILLS.md) |
| `/collect`, `/c/<code>` | Make a collection link, and the page people open to give, see [`../docs/COLLECTIONS.md`](../docs/COLLECTIONS.md) |
| `/docs` | How it works, in plain words, with links to real devnet payments |
| `/advanced` | Pay up to 10 receivers in SOL, program details, admin controls |

## Run it

```powershell
cd web
npm install
npm run dev     # http://localhost:3000
```

Settings are in [`.env.example`](.env.example); going live is in [`../docs/GO_LIVE.md`](../docs/GO_LIVE.md).

To run everything on your own machine instead of devnet (WSL): start `solana-test-validator` with both programs
loaded via `--bpf-program`, run `yarn local-setup` in the repo root, then `npm run dev` here, `npm run attack`, `npm run test:x402`, `npm run test:mobile-money`, `npm run test:send`, `npm run test:bills`, `npm run test:pay-workers` and `npm run test:collections`.
`npm run test:languages` checks the translations and needs nothing running.
`scripts/test-localnet.sh web` in the repo root does all of that in one go.

## Layout

```
src/state/        sign-in (session, PrivyIsland), data, useMove (every payment state)
public/sw.js      the offline page for the installed app; never stores balances or payments
src/app/[lang]/   every page, built once per language; the address people see has no language in it
src/i18n/         Luganda and Swahili text, see ../docs/LANGUAGES.md
src/lib/chain.ts  reads and instructions with Solana Kit
src/lib/server/   secrets, sponsor policy, limits
src/app/api/      config, rpc proxy, sponsor, test-money, mobile-money, send, bills, pay-list, collect, use, x402/split
src/generated/    typed clients from the IDLs (npm run generate)
```

After changing a program: `anchor build`, copy `target/idl/*.json` into `src/idl/`, then `npm run generate`.
