# Web app (Next.js + Solana Kit)

A beginner signs in with an email or a wallet, tops up, and splits a bill, without ever needing SOL.

| Page | What it does |
|---|---|
| `/` | Two doors in (email, wallet), then balance and the next step |
| `/top-up` | Free test money, then USDC → credits in one transaction |
| `/split` | The paid feature: one credit splits one bill, verified on the server |
| `/history`, `/help`, `/account` | Receipts, plain answers, account number and key export |
| `/advanced` | Pay up to 10 receivers in SOL, program details, admin controls |

## Run it

```powershell
cd web
npm install
npm run dev     # http://localhost:3000
```

Settings are in [`.env.example`](.env.example); going live is in [`../docs/GO_LIVE.md`](../docs/GO_LIVE.md).

To run everything on your own machine instead of devnet (WSL): start `solana-test-validator` with both programs
loaded via `--bpf-program`, run `yarn local-setup` in the repo root, then `npm run dev` here and `npm run attack`.

## Layout

```
src/state/        sign-in (session, PrivyIsland), data, useMove (every payment state)
src/lib/chain.ts  reads and instructions with Solana Kit
src/lib/server/   secrets, sponsor policy, limits
src/app/api/      config, rpc proxy, sponsor, test-money, use
src/generated/    typed clients from the IDLs (npm run generate)
```

After changing a program: `anchor build`, copy `target/idl/*.json` into `src/idl/`, then `npm run generate`.
