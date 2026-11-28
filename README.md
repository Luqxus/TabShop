# TabProof

Bonded instant payments. A trader locks a bond once, then pays suppliers by signing numbered
vouchers off-chain (free). A supplier redeems a voucher on-chain and is paid from the bond.
A trader who signs two different vouchers with the same number loses the bond.

Prototype for **Avalanche Fuji testnet (43113)**. Test AVAX only. Not audited.

## How it works

| Step | Who | Where |
|---|---|---|
| `openTab()` with bond | trader | on-chain, once |
| Sign `Voucher{tabId, supplier, number, cumulativeAmount}` (EIP-712) | trader | off-chain, free |
| `redeem(voucher, sig)` pays `cumulativeAmount - alreadyPaid` to the supplier | anyone | on-chain |
| `reportEquivocation(a, sigA, b, sigB)` | anyone | on-chain |
| `startClose()`, wait the challenge window, `finalizeClose()` refunds the unspent bond | trader | on-chain |

### Design decisions
- **Per-supplier lanes.** Numbers and running totals are scoped to (tab, supplier). With one
  tab-wide number, supplier B redeeming #5 would invalidate supplier A's honest #3.
- **Cumulative totals.** Redeeming pays only the delta, so replays cannot double-pay and
  skipping vouchers loses nothing.
- **Challenge window on close.** Suppliers get time to redeem before the trader can withdraw.
- **Slashing.** Reporter gets 10%. The rest becomes a compensation pool that suppliers can still
  redeem against during the window, then it is burned. The trader gets nothing back, so
  equivocating on purpose cannot be used to rug suppliers. (A trader reporting themselves via a
  second address recovers only that 10% bounty.)
- **Auto-detection.** Redeeming a voucher with the same number as the last one but different
  contents slashes the trader immediately.
- **Replay protection.** EIP-712 domain binds chain ID and contract address; vouchers bind the tab.
  OpenZeppelin `ECDSA` rejects malleable signatures.

### Known limits (prototype)
- **Overcommitment.** A trader can sign more than the bond covers. Payouts are capped at the
  remaining bond, first come first served. Suppliers should check the bond before accepting a
  voucher and redeem promptly. A per-supplier credit limit would tighten this.
- **Deadline.** A supplier who does not redeem before `finalizeClose` loses the voucher.
- **Contract-wallet traders** (ERC-1271) are not supported; the signer must be an EOA.

## Run it

```bash
forge test                      # 38 tests incl. fuzzing
forge build

# local
anvil &
CHALLENGE_WINDOW=3 forge script script/Deploy.s.sol --rpc-url http://127.0.0.1:8545 \
  --private-key <anvil key 0> --broadcast

# Fuji
CHALLENGE_WINDOW=60 forge script script/Deploy.s.sol --rpc-url fuji \
  --private-key $DEPLOYER_KEY --broadcast

cd scripts && npm install
RPC_URL=https://api.avax-test.network/ext/bc/C/rpc CHAIN_ID=43113 CONTRACT=0x... \
TRADER_KEY=0x... RELAYER_KEY=0x... node demo.js
```

Fund `TRADER_KEY` (about 0.15 AVAX for two 0.05 bonds plus gas) and `RELAYER_KEY` (gas only)
from the Fuji faucet. Use throwaway test keys only.

`scripts/signVoucher.js` signs a single voucher offline.

## Frontend: TabShop

A small storefront on top of TabProof (React, Vite, Tailwind, Radix UI with shadcn-style components).
Checkout does not send a transaction: it signs one voucher per supplier against your bonded tab.

- **Home:** landing page (hero, fresh arrivals, how it works, protection, FAQ, call to action).
- **Shop:** two demo suppliers (Stride Co., Brewline), a cart, and "Pay with Tab".
- **Tab chip (header):** open a tab (lock a bond), top up, start close, refund.
- **Orders:** every order and whether each voucher has been settled on-chain.
- **Suppliers:** what each supplier can collect. Redeem the latest voucher in one transaction.
  The "dishonest trader" demo signs a conflicting voucher and reports it to slash the tab.
- **Console:** the raw protocol panels (Trader, Supplier, Watchtower) for debugging.

```bash
forge build                        # the frontend reads the ABI from out/
pnpm run all                       # from the project root: tests, deploy if needed, demo, frontend
# or just the app:
cd frontend && pnpm install && VITE_CONTRACT=0xYourAddress pnpm run dev    # http://localhost:5173
```

`frontend/.env` holds the default `VITE_CONTRACT`. `VITE_LOCAL=1` targets a local Anvil chain (31337).
Supplier payout addresses live in `frontend/src/shop/products.js`; swap them for wallets you control
to watch funds arrive. Vouchers, orders and the cart are kept in the browser's localStorage only.

### Product photos
The 40 photos in `frontend/public/products/` are from Unsplash, used under the Unsplash license
(free to use, attribution appreciated but not required). Swap them, and the names and prices, in
`frontend/src/shop/products.js`.

### Local currency
Prices show in the customer's local currency, with the AVAX amount underneath. The country is
guessed from the browser's language or time zone (no IP lookup) and can be changed from the account
menu in the top bar, which also has Log out. The choice is remembered in localStorage.
Rates are CoinGecko's public AVAX price (cached for 10 minutes). If the rate API is unreachable,
prices fall back to AVAX. Fuji tokens have no real value, so converted figures are indicative only,
and vouchers always sign the AVAX amount. Countries and currencies are listed in
`frontend/src/lib/currency.jsx`.

### Toasts
Every action shows a toast (via `sonner`, themed in `frontend/src/components/ui/sonner.jsx`): a loading toast
that walks through "Confirm in your wallet…" and "Waiting for confirmation…", then turns into a success toast
(with a "View transaction" link on Fuji) or an error toast. Declining a wallet prompt shows a neutral
"cancelled" toast instead of an error. All of it is driven by `run()` and `tx()` in `frontend/src/App.jsx`.
