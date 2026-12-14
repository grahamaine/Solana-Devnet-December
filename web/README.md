# Web UI (Next.js + Solana wallet adapter)

Layout from [Universal Pay](https://github.com/grahamaine/universal-pay), dark palette from [Pamoja](https://github.com/grahamaine/Pamoja): Tailwind v4, near-black canvas over Solana-themed art, dark glass cards, teal/cyan buttons, Geist + Playfair Display.

A browser front end for both programs in this repo, on **devnet**:

- **Pay receivers** (`pay_receivers` program): you are the spender, and one transaction pays up to 10 wallets in SOL. All or nothing.
- **Credits** (`credits` program): see the price and your balances, buy credits with devnet USDC (the UI shows the exact quote the program will use, and sends it as `min_credits_out`), spend credits with a memo. If your wallet is the config admin you also get price, pause and withdraw controls.

Works with **Phantom** and **Backpack** (any Wallet Standard wallet). The program clients come from the IDLs that `anchor build` writes, copied into `src/idl/`.

## Run it on Windows

You only need **Node.js 20 or newer** for the UI (no Rust or WSL). In PowerShell or the VS Code terminal:

```powershell
cd Solana-Devnet-December\web
npm install
npm run dev
```

Open http://localhost:3000, switch your wallet to **Devnet** (Phantom: Settings → Developer Settings → Testnet Mode; Backpack: Settings → Solana → Devnet) and click **Select Wallet**. Use **Airdrop 1 SOL** (or https://faucet.solana.com) to get devnet SOL.

## Point it at your own deploy

After `anchor keys sync` and `anchor deploy --provider.cluster devnet`, your program ids are different from the ones in the repo. Copy `.env.example` to `.env.local` and paste your ids from `Anchor.toml` (`[programs.devnet]`):

```
NEXT_PUBLIC_CREDITS_PROGRAM_ID=<your credits id>
NEXT_PUBLIC_PAY_RECEIVERS_PROGRAM_ID=<your pay_receivers id>
```

Restart `npm run dev` after changing it. The page tells you when a program id has nothing deployed behind it.

For credits, run `yarn create-mint` and `yarn init-config` from the repo root once; the UI reads the mints, treasury and price from the config PDA, so there is nothing else to configure. Devnet USDC comes from https://faucet.circle.com (pick Solana Devnet).

## Deploy on Vercel

The project's Root Directory is `web` (framework: Next.js, no other settings needed). Every push to `main` redeploys. To use your own program ids, add the same `NEXT_PUBLIC_*` variables in Vercel → Project → Settings → Environment Variables, then redeploy.

## When you change a program

Run `anchor build` and copy the new IDL and types over:

```powershell
copy ..\target\idl\credits.json src\idl\
copy ..\target\types\credits.ts src\idl\
copy ..\target\idl\pay_receivers.json src\idl\
copy ..\target\types\pay_receivers.ts src\idl\
```

## Layout

```
src/app/            Next.js page + layout + styles
src/components/     App (header, tabs), PayReceiversPanel, CreditsPanel, WalletProviders, TxStatus
src/lib/programs.ts Anchor Program clients + PDA helpers (seeds match the Rust code)
src/lib/quote.ts    same pricing maths as buy_credits.rs
src/idl/            IDLs + TypeScript types from `anchor build`
```
