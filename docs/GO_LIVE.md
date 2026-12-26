# Go live on devnet

Run steps 1 to 3 inside **Ubuntu (WSL)**, not Git Bash.

## 1. Deploy the credits program

Devnet only accepts programs built for SBPF v3. Plain `anchor build` makes an older version that devnet
rejects ("invalid account data"), so build and deploy with the Solana CLI **4.3.0**. `solana --version` shows
yours; to install it:

```bash
sh -c "$(curl -sSfL https://release.anza.xyz/v4.3.0/install)"
```

You need about **0.8 devnet SOL** in your wallet (the program is about 293 KB). Check with `solana balance -u devnet`.

```bash
yarn install
anchor keys sync -p credits        # writes your program id into lib.rs and Anchor.toml
cargo build-sbf --arch v3 --manifest-path programs/credits/Cargo.toml
mkdir -p target/idl target/types
anchor idl build -p credits -o target/idl/credits.json -t target/types/credits.ts
```

Then deploy and set up in one go. The first wallet to call `initialize` becomes the admin, so don't leave a gap:

```bash
solana program deploy target/deploy/credits.so --program-id target/deploy/credits-keypair.json -u devnet \
  && yarn create-mint \
  && yarn init-config              # 100 credits per $1
```

`create-mint` and `init-config` are run once. If one stops, fix the cause and run only what is left.
The addresses are saved in `deployments/devnet.json`; `programId` in it is your credits id for step 4.
Keep `target/deploy/credits-keypair.json` safe: it holds your program's address.

To check it, get devnet USDC from https://faucet.circle.com, then run `yarn buy 1` and `yarn verify <signature>`.

Leave `pay_receivers` alone, it is already live.

### Savings groups

`bash scripts/deploy-savings.sh` builds and deploys the savings group program from your wallet and prints its
address. It needs about 2.1 devnet SOL at most. Put the address in `declare_id!` and `Anchor.toml`, rebuild the
IDL, run `npm run generate` in `web/`, and the website shows the feature by itself. There is nothing to initialize.

## 2. Make the sponsor wallet

It pays users' fees. Use a new wallet, never your own: its key lives on a server.

```bash
solana-keygen new --no-bip39-passphrase -o sponsor-keypair.json   # ignored by git
solana-keygen pubkey sponsor-keypair.json
```

Send that address about 1 devnet SOL (https://faucet.solana.com) and some devnet USDC
(https://faucet.circle.com, Solana Devnet). Each new user is given 2 test USDC from it.

## 3. Turn on email sign-in

Create an app at https://dashboard.privy.io, enable **Email** as a login method and Solana wallets,
and add your site and `http://localhost:3000` as allowed domains. Copy the **App ID** (not the secret).

## 4. Add the settings in Vercel

Project → Settings → Environment Variables, then redeploy:

| Name | Value | Secret? |
|---|---|---|
| `NEXT_PUBLIC_CREDITS_PROGRAM_ID` | only for your own deploy: `programId` from `deployments/devnet.json`. Not needed for the program already in this repo | no |
| `NEXT_PUBLIC_PRIVY_APP_ID` | Privy App ID | no |
| `SPONSOR_SECRET_KEY` | the whole contents of `sponsor-keypair.json` | **yes** |
| `RPC_URL` | devnet URL from an RPC provider | **yes** |
| `TEST_MONEY` | `on` | no |
| `SPONSOR_DAILY_LIMIT` | optional, default 300 | no |

Never put a `NEXT_PUBLIC_` prefix on the secret ones: that ships them to every visitor.

## 5. Check it

Open the site, then **For crypto users**: *credits config* should say `initialized` and *Fee sponsor* should show an address.
On the explorer, the credit mint should show the program PDA as mint authority and no freeze authority.
