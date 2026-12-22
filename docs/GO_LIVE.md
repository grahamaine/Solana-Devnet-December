# Go live on devnet

Run steps 1 to 3 inside **Ubuntu (WSL)**, not Git Bash.

## 1. Deploy the credits program

```bash
anchor keys sync -p credits        # writes your program id into lib.rs and Anchor.toml
anchor build
anchor deploy -p credits --provider.cluster devnet
yarn install
yarn create-mint                   # credit token, mint authority -> program PDA
yarn init-config                   # 100 credits per $1
```

Run `yarn init-config` straight after deploying: the first wallet to call `initialize` becomes the admin.
Leave `pay_receivers` alone, it is already live.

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
| `NEXT_PUBLIC_CREDITS_PROGRAM_ID` | your credits id from `Anchor.toml` | no |
| `NEXT_PUBLIC_PRIVY_APP_ID` | Privy App ID | no |
| `SPONSOR_SECRET_KEY` | the whole contents of `sponsor-keypair.json` | **yes** |
| `RPC_URL` | devnet URL from an RPC provider | **yes** |
| `TEST_MONEY` | `on` | no |
| `SPONSOR_DAILY_LIMIT` | optional, default 300 | no |

Never put a `NEXT_PUBLIC_` prefix on the secret ones: that ships them to every visitor.

## 5. Check it

Open the site, then **For crypto users**: *credits config* should say `initialized` and *Fee sponsor* should show an address.
On the explorer, the credit mint should show the program PDA as mint authority and no freeze authority.
