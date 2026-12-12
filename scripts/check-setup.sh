#!/usr/bin/env bash
# Week 2 Exercise 1: check that the Solana toolchain is ready.
# Run inside WSL (Ubuntu) on Windows, or any Linux/macOS shell:  yarn check-setup
set -u
ok=0; bad=0
pass() { printf '  \033[32mOK\033[0m   %s\n' "$1"; ok=$((ok+1)); }
fail() { printf '  \033[31mFAIL\033[0m %s\n       fix: %s\n' "$1" "$2"; bad=$((bad+1)); }
have() { command -v "$1" >/dev/null 2>&1; }

echo "Toolchain"
have rustc  && pass "Rust      $(rustc --version)"            || fail "Rust not found"   "curl --proto '=https' --tlsv1.2 -sSf https://sh.rustup.rs | sh -s -- -y"
have solana && pass "Solana    $(solana --version)"           || fail "Solana CLI not found" "see docs/WEEK2_SETUP.md, step 3"
have anchor && pass "Anchor    $(anchor --version)"           || fail "Anchor not found" "avm install 0.32.1 && avm use 0.32.1"
have node   && pass "Node.js   $(node --version)"             || fail "Node.js not found" "nvm install --lts"
have yarn   && pass "Yarn      $(yarn --version)"             || fail "Yarn not found"    "npm install -g yarn"

if have anchor; then
  anchor --version | grep -q "0.32" || fail "Anchor is not 0.32.x (this repo pins 0.32.1)" "avm use 0.32.1"
fi

echo; echo "Wallet and cluster"
if have solana; then
  url=$(solana config get json_rpc_url 2>/dev/null | awk '{print $NF}')
  case "$url" in
    *devnet*) pass "Cluster   $url" ;;
    *)        fail "Cluster is $url, not devnet" "solana config set --url devnet" ;;
  esac
  if [ -f "$HOME/.config/solana/id.json" ]; then
    addr=$(solana address 2>/dev/null)
    pass "Keypair   $addr"
    bal=$(solana balance 2>/dev/null || echo "unknown")
    case "$bal" in
      0\ SOL|unknown) fail "Balance   $bal" "solana airdrop 2   (or https://faucet.solana.com)";;
      *) pass "Balance   $bal";;
    esac
  else
    fail "No CLI keypair at ~/.config/solana/id.json" "solana-keygen new"
  fi
fi

echo; echo "Browser wallet (manual check)"
echo "  [ ] Phantom or Backpack installed, Developer/Testnet mode on, network = Devnet"
echo "  [ ] Some devnet SOL in it (https://faucet.solana.com)"

echo; echo "$ok passed, $bad to fix"
[ "$bad" -eq 0 ]
