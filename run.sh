#!/usr/bin/env bash
# TabProof: one script to set up, test, deploy, demo and serve the frontend.
#
#   ./run.sh            run everything (setup -> test -> deploy -> demo -> frontend)
#   ./run.sh setup      install dependencies and build
#   ./run.sh test       run the Foundry test suite
#   ./run.sh deploy     deploy to the configured network and save CONTRACT to .env
#   ./run.sh demo       run the end-to-end demo against CONTRACT
#   ./run.sh frontend   start the web app against CONTRACT
#
# Configuration lives in .env (gitignored). See .env.example. Use throwaway TEST keys only.
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
cd "$ROOT"
export _ZO_DOCTOR=0

bold() { printf '\n\033[1m== %s\033[0m\n' "$*"; }
die() { printf '\033[31merror:\033[0m %s\n' "$*" >&2; exit 1; }

# ---------------------------------------------------------------- config
if [[ -f .env ]]; then
  set -a
  # shellcheck disable=SC1091
  source .env
  set +a
fi

RPC_URL="${RPC_URL:-https://api.avax-test.network/ext/bc/C/rpc}"
CHAIN_ID="${CHAIN_ID:-43113}"
CHALLENGE_WINDOW="${CHALLENGE_WINDOW:-60}"
MIN_BALANCE_WEI="${MIN_BALANCE_WEI:-150000000000000000}" # 0.15: two 0.05 bonds plus gas

need_tool() { command -v "$1" >/dev/null 2>&1 || die "$1 is not installed."; }

# Save KEY=value into .env (create or replace the line).
save_env() {
  local key="$1" value="$2"
  touch .env
  if grep -q "^${key}=" .env; then
    sed -i.bak "s|^${key}=.*|${key}=${value}|" .env && rm -f .env.bak
  else
    printf '%s=%s\n' "$key" "$value" >> .env
  fi
}

# Ask for a key without echoing it, if it is not already set.
require_trader_key() {
  if [[ -z "${TRADER_KEY:-}" ]]; then
    read -r -s -p "Trader private key (Fuji TEST account, input hidden): " TRADER_KEY
    echo
    [[ "$TRADER_KEY" =~ ^0x[0-9a-fA-F]{64}$ ]] || die "That does not look like a 0x-prefixed 64-hex-char private key."
    export TRADER_KEY
  fi
}

check_balance() {
  local addr bal
  addr="$(cast wallet address --private-key "$TRADER_KEY")"
  bal="$(cast balance "$addr" --rpc-url "$RPC_URL")"
  echo "Trader $addr has $(cast from-wei "$bal") AVAX"
  if (( bal < MIN_BALANCE_WEI )); then
    echo "warning: below $(cast from-wei "$MIN_BALANCE_WEI") AVAX; the demo may run out of gas or bond funds." >&2
    echo "         Get test AVAX from the Avalanche Builder Hub faucet." >&2
  fi
}

# ----------------------------------------------------------------- steps
setup() {
  bold "Setup"
  need_tool forge
  need_tool node
  need_tool npm
  [[ -d lib/forge-std && -d lib/openzeppelin-contracts ]] \
    || die "lib/ is missing forge-std or openzeppelin-contracts. Run: forge install --no-git foundry-rs/forge-std OpenZeppelin/openzeppelin-contracts@v5.4.0"
  forge build
  [[ -d scripts/node_modules ]] || (cd scripts && npm install --silent)
  [[ -d frontend/node_modules ]] || (cd frontend && npm install --silent)
  echo "Setup complete."
}

run_tests() {
  bold "Tests"
  forge test
}

deploy() {
  bold "Deploy to chain $CHAIN_ID"
  require_trader_key
  check_balance
  forge script script/Deploy.s.sol \
    --rpc-url "$RPC_URL" --private-key "$TRADER_KEY" --broadcast \
    >/dev/null 2>&1 || die "Deployment failed. Re-run with: forge script script/Deploy.s.sol --rpc-url $RPC_URL --private-key <key> --broadcast"
  CONTRACT="$(python3 -c "import json;print(json.load(open('broadcast/Deploy.s.sol/${CHAIN_ID}/run-latest.json'))['transactions'][0]['contractAddress'])")"
  CONTRACT="$(cast to-check-sum-address "$CONTRACT")"
  export CONTRACT
  save_env CONTRACT "$CONTRACT"
  echo "Deployed TabProof at $CONTRACT (saved to .env)"
  echo "challengeWindow: $(cast call "$CONTRACT" 'challengeWindow()(uint64)' --rpc-url "$RPC_URL")s"
}

ensure_contract() {
  if [[ -z "${CONTRACT:-}" ]]; then
    echo "No CONTRACT in .env, deploying a new one."
    deploy
  fi
}

demo() {
  bold "End-to-end demo"
  require_trader_key
  ensure_contract
  check_balance
  if [[ -z "${RELAYER_KEY:-}" ]]; then
    echo "note: RELAYER_KEY not set, reusing the trader key (the reporter bounty returns to the trader)."
    RELAYER_KEY="$TRADER_KEY"
  fi
  (
    cd scripts
    RPC_URL="$RPC_URL" CHAIN_ID="$CHAIN_ID" CONTRACT="$CONTRACT" \
      TRADER_KEY="$TRADER_KEY" RELAYER_KEY="$RELAYER_KEY" node demo.js
  )
}

frontend() {
  bold "Frontend"
  ensure_contract
  [[ -d frontend/node_modules ]] || (cd frontend && npm install --silent)
  echo "Contract: $CONTRACT"
  echo "Open http://localhost:5173 and connect your wallet on Fuji. Ctrl+C to stop."
  (cd frontend && VITE_CONTRACT="$CONTRACT" npm run dev)
}

# ------------------------------------------------------------------ main
case "${1:-all}" in
  setup) setup ;;
  test) setup; run_tests ;;
  deploy) setup; deploy ;;
  demo) setup; demo ;;
  frontend) setup; frontend ;;
  all) setup; run_tests; ensure_contract; demo; frontend ;;
  -h|--help|help) sed -n '2,12p' "$0" ;;
  *) die "unknown command '$1'. Try: ./run.sh help" ;;
esac
