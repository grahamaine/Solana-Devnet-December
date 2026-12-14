# Web UI (Next.js + Solana wallet adapter)

A browser front end for both programs in this repo, on **devnet**:

- **Pay receivers** (`payouts` program): pay up to 10 wallets in one transaction, from your wallet or from your vault PDA. Open, top up (anyone can deposit) and close your vault.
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
NEXT_PUBLIC_PAYOUTS_PROGRAM_ID=<your payouts id>
```

Restart `npm run dev` after changing it. The page tells you when a program id has nothing deployed behind it.

For credits, run `yarn create-mint` and `yarn init-config` from the repo root once; the UI reads the mints, treasury and price from the config PDA, so there is nothing else to configure. Devnet USDC comes from https://faucet.circle.com (pick Solana Devnet).

## When you change a program

Run `anchor build` and copy the new IDL and types over:

```powershell
copy ..\target\idl\credits.json src\idl\
copy ..\target\types\credits.ts src\idl\
copy ..\target\idl\payouts.json src\idl\
copy ..\target\types\payouts.ts src\idl\
```

## Layout

```
src/app/            Next.js page + layout + styles
src/components/     App (header, tabs), PayoutsPanel, CreditsPanel, WalletProviders, TxStatus
src/lib/programs.ts Anchor Program clients + PDA helpers (seeds match the Rust code)
src/lib/quote.ts    same pricing maths as buy_credits.rs
src/idl/            IDLs + TypeScript types from `anchor build`
```
