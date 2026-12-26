#!/usr/bin/env bash
# Runs every test that needs a validator, on this machine only. Nothing touches devnet.
# Needs target/deploy/*.so and target/idl + target/types (see .github/workflows/ci.yml for the build).
# Usage: scripts/test-localnet.sh programs | web
set -euo pipefail
cd "$(dirname "$0")/.."
URL=http://127.0.0.1:8899
CREDITS=6MtcqRb71Teug8v2nNbYqmGtvZzu54LWuxaZBLLEkXsW
PAY=7AGWqJLjiiML25geh5cXeYRnQ3U2kGKZb7PYHEXeDNE1
SAVINGS=Gdken63MYiiAdKt72sjqCAYsteABcEzzCFKJ71swpLPe
WORK=$(mktemp -d)
PIDS=()
trap 'for p in "${PIDS[@]}"; do kill "$p" 2>/dev/null || true; done; wait; rm -rf "$WORK"' EXIT

wait_for() { # url, seconds
  for _ in $(seq "$2"); do curl -sf -o /dev/null "$1" && return 0; sleep 1; done
  echo "Nothing answered at $1" >&2; return 1
}

for port in 8899 3000 4402 4403; do
  if (: </dev/tcp/127.0.0.1/$port) 2>/dev/null; then echo "Something is already running on port $port. Stop it first." >&2; exit 1; fi
done
solana-keygen new --no-bip39-passphrase --silent -o "$WORK/wallet.json" >/dev/null
solana-test-validator --reset --quiet --ledger "$WORK/ledger" --mint "$(solana-keygen pubkey "$WORK/wallet.json")" \
  --bpf-program "$CREDITS" target/deploy/credits.so --bpf-program "$PAY" target/deploy/pay_receivers.so --bpf-program "$SAVINGS" target/deploy/savings_group.so >"$WORK/validator.log" 2>&1 &
PIDS+=($!)
wait_for "$URL/health" 60 || { cat "$WORK/validator.log"; exit 1; }

case "${1:-}" in
  programs)
    ANCHOR_PROVIDER_URL=$URL ANCHOR_WALLET="$WORK/wallet.json" npx ts-mocha -p ./tsconfig.json -t 1000000 "tests/**/*.ts" ;;
  web)
    npx ts-node scripts/local-setup.ts
    cd web
    npm run build
    node node_modules/next/dist/bin/next start >"$WORK/web.log" 2>&1 &
    PIDS+=($!)
    wait_for http://localhost:3000/api/config 60 || { cat "$WORK/web.log"; exit 1; }
    npm run attack || { cat "$WORK/web.log"; exit 1; }
    npm run test:x402 || { cat "$WORK/web.log"; exit 1; }
    npm run test:mobile-money || { cat "$WORK/web.log"; exit 1; }
    npm run test:savings || { cat "$WORK/web.log"; exit 1; }
    npm run test:send || { cat "$WORK/web.log"; exit 1; }
    npm run test:bills || { cat "$WORK/web.log"; exit 1; }
    npm run test:pay-workers || { cat "$WORK/web.log"; exit 1; }
    npm run test:collections || { cat "$WORK/web.log"; exit 1; } ;;
  *) echo "Usage: $0 programs | web" >&2; exit 2 ;;
esac
