# Week 2 Exercise 1: toolchain setup on a Windows PC (WSL)

Goal: Rust, Solana CLI, Anchor and Node.js working, a CLI keypair with devnet SOL, and a browser wallet (Phantom or Backpack) on devnet. Then `anchor build` and `anchor test` pass in this repo.

Solana programs do not build natively on Windows, so everything below runs inside **WSL (Ubuntu)**. Only the browser wallet lives on the Windows side.

## 1. WSL + Ubuntu

In **PowerShell as Administrator**:

```powershell
wsl --install
```

Reboot, open **Ubuntu** from the Start menu (best inside Windows Terminal, where paste works), and create your Linux user. Then:

```bash
sudo apt-get update
sudo apt-get install -y build-essential pkg-config libudev-dev llvm libclang-dev \
    protobuf-compiler libssl-dev git curl
```

Keep your code in the Linux filesystem (`~/...`), not under `/mnt/c/...`. Builds are many times faster there.

## 2. Rust

```bash
curl --proto '=https' --tlsv1.2 -sSf https://sh.rustup.rs | sh -s -- -y
. "$HOME/.cargo/env"
rustc --version
```

## 3. Solana CLI (Agave)

This repo's `Cargo.lock` needs **platform-tools v1.52**, which ships with Agave **3.1.x**. Install that release explicitly rather than `stable`:

```bash
sh -c "$(curl -sSfL https://release.anza.xyz/v3.1.4/install)"
echo 'export PATH="$HOME/.local/share/solana/install/active_release/bin:$PATH"' >> ~/.bashrc
source ~/.bashrc
solana --version        # solana-cli 3.1.4
```

If `anchor build` ever says `feature edition2024 is required`, your Solana CLI is too old (platform-tools v1.48 ships Cargo 1.84). Install 3.1.x as above.

## 4. Anchor 0.32.1 (via AVM)

```bash
cargo install --git https://github.com/solana-foundation/anchor avm --force
avm install 0.32.1
avm use 0.32.1
anchor --version        # anchor-cli 0.32.1
```

The bootcamp code in this repo is written for Anchor **0.32.1** (pinned in `Anchor.toml`). Newer Anchor 1.x has breaking changes, so stay on 0.32.1 here.

## 5. Node.js + Yarn

```bash
curl -o- https://raw.githubusercontent.com/nvm-sh/nvm/v0.40.3/install.sh | bash
source ~/.bashrc
nvm install --lts
npm install -g yarn
node --version && yarn --version
```

## 6. CLI wallet on devnet

```bash
solana config set --url devnet
solana-keygen new                # writes ~/.config/solana/id.json, save the seed phrase
solana address
solana airdrop 2                 # if rate-limited: https://faucet.solana.com
solana balance
```

## 7. Browser wallet (Phantom or Backpack) on devnet

On Windows, in Chrome/Edge/Brave:

- **Phantom**: install the extension, create a wallet, then Settings → Developer Settings → turn on **Testnet Mode** and pick **Solana Devnet**.
- **Backpack**: install, create a wallet, then Settings → Preferences → Solana → RPC connection → **Devnet**.

Fund it from https://faucet.solana.com (paste the wallet address). You can also send from your CLI wallet: `solana transfer <browser-wallet-address> 0.5 --allow-unfunded-recipient`.

## 8. Check it

```bash
git clone https://github.com/grahamaine/Solana-Devnet-December.git
cd Solana-Devnet-December
yarn install
yarn check-setup                       # prints OK / FAIL with the fix for each item
anchor keys sync                       # your own program ids
anchor build
anchor test --provider.cluster localnet
```

## Troubleshooting

| Symptom | Fix |
|---|---|
| `feature edition2024 is required` | Solana CLI too old, install Agave 3.1.x (step 3). |
| `Your configured rpc port: 8899 is already in use` | A validator is still running: `pkill -f solana-test-validator`. |
| `airdrop request failed` / 429 | Devnet faucet is rate limited. Use https://faucet.solana.com or wait. |
| `DeclaredProgramIdMismatch` | Run `anchor keys sync`, then `anchor build` again. |
| Very slow builds | Repo is under `/mnt/c`. Clone it into `~` instead. |
