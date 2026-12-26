#!/usr/bin/env bash
# Builds the savings group program for devnet and puts it there from your own wallet, or updates it if it's
# already there. Safe to run again if it stops halfway. Prints the program's address, which is public.
# Usage: bash scripts/deploy-savings.sh [url]     (default: devnet)
set -euo pipefail
cd "$(dirname "$0")/.."
URL=${1:-https://api.devnet.solana.com}
KEY=target/deploy/savings_group-keypair.json # owns the program's address; stays on this computer
LIB=programs/savings_group/src/lib.rs
stop() { echo; echo "STOPPED: $*" >&2; exit 1; }

export PATH="$HOME/.local/share/solana/install/active_release/bin:$HOME/.cargo/bin:$PATH"
command -v solana >/dev/null || stop "the Solana tools aren't installed. See docs/GO_LIVE.md step 1."
[ "$(printf '%s\n' 4.3.0 "$(solana --version | awk '{print $2}')" | sort -V | head -1)" = 4.3.0 ] ||
  stop "devnet needs Solana CLI 4.3.0 or newer, this is $(solana --version). See docs/GO_LIVE.md step 1."
git diff --quiet -- "$LIB" || stop "$LIB has changes of its own. Undo them first: git checkout -- $LIB"

mkdir -p target/deploy
[ -f "$KEY" ] || solana-keygen new --no-bip39-passphrase --silent -o "$KEY" >/dev/null
ID=$(solana-keygen pubkey "$KEY")

# The program must be built knowing its own address. Put the file back afterwards so git stays clean.
trap 'git checkout --quiet -- "$LIB"' EXIT
sed -i "s/^declare_id!(\".*\");/declare_id!(\"$ID\");/" "$LIB"
echo "Building (a few minutes the first time)..."
cargo build-sbf --arch v3 --manifest-path programs/savings_group/Cargo.toml

SO=target/deploy/savings_group.so
echo "Your wallet: $(solana address), $(solana balance -u "$URL")"
echo "Sending it to $URL ..."
solana program deploy "$SO" --program-id "$KEY" -u "$URL" --use-rpc ||
  stop "the upload didn't finish. Run the same line again; if it says insufficient funds, get devnet SOL at https://faucet.solana.com."
echo
echo "DONE. Savings group program address: $ID"
