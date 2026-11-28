# TabProof / TabShop: project context

Hackathon prototype on **Avalanche Fuji testnet (43113)**. Test tokens only, no real funds, not audited.

**TabProof**: a trader locks a bond once in a contract, then pays suppliers with numbered EIP-712 vouchers
signed off-chain (free). A supplier redeems a voucher on-chain and is paid from the bond. A trader who signs
two different vouchers with the same number is slashed. Closing refunds the unspent bond.
**TabShop**: a small e-commerce storefront on top of it. Checkout signs vouchers instead of sending transactions.

## Layout
- `src/TabProof.sol`: the contract. `test/TabProof.t.sol`: 38 Foundry tests (incl. fuzz). `script/Deploy.s.sol`: deploy.
- `scripts/`: Node (viem) `demo.js` end-to-end demo and `signVoucher.js`.
- `run.mjs` (+ `package.json`): orchestrator. `pnpm run all|setup|test|deploy|demo|frontend`. `run.sh` is the bash twin.
- `frontend/`: React + Vite + Tailwind v4 + Radix UI + hand-written shadcn-style components + viem + sonner.
  - `src/App.jsx`: app shell, wallet, `run()` (loading/success/error toasts) and `tx()` (preflight + send).
  - `src/shop/`: Landing, Catalog (20 per page), ProductCard, Cart, TabDialog, Orders, Suppliers, AccountMenu, products.js.
  - `src/lib/`: currency.jsx (location to currency, CoinGecko AVAX rate), hooks.js, vouchers.js, utils.js.
  - `src/Console.jsx` + `console.css`: the original raw Trader/Supplier/Watchtower panels, styles scoped under `.console`.
  - `public/products/`: 40 Unsplash photos. `frontend/.env` holds the default `VITE_CONTRACT`.
- `.env` (gitignored, never commit): `TRADER_KEY`, optional `RELAYER_KEY`, `CONTRACT`. See `.env.example`.

## Design decisions (keep these)
- Voucher = `{tabId, supplier, number, cumulativeAmount}`. Numbers and running totals are **per (tab, supplier) lane**,
  so one supplier redeeming can't invalidate another's older voucher. Redeem pays `cumulative - alreadyPaid`, capped at the bond.
- Slashing: reporter bounty 10%, the rest becomes a pool suppliers can still redeem from, then `burnSlashedPool` after the window.
  The trader gets nothing back, so deliberate equivocation can't be used to rug suppliers.
- Redeeming a voucher with the same number as the last one but different contents auto-slashes.
- Close = `startClose`, challenge window, `finalizeClose`. Overcommitting beyond the bond is a known limit (first come first served).
- No ZK: ECDSA signatures already give every guarantee. Discounts on product cards are display only; vouchers sign the real AVAX price.
- Prices shown in local currency (country guessed from browser locale/time zone, no IP lookup, switchable in the account menu).
  Fuji AVAX has no value, so converted prices are tiny and only indicative.

## State
- Contract on Fuji: `0xF412aDd10EFa70745ac8d026B1701b76F0f0266f` (challenge window 60 s), also in `frontend/.env`.
  The root `.env` may point at a second deploy, `0x9Af9f1D3d0b9a3B17a008505E083ADb2e94a252F`. Both are valid TabProof contracts.
  `pnpm run` uses the root `.env`; running the frontend alone uses `frontend/.env`. Don't mix them when redeeming.
- Git: repo initialised, branch `main`, one commit (`feat: TabProof bonded-tab payments with a TabShop storefront`),
  remote `origin` = https://github.com/Luqxus/TabShop.git. `lib/` (forge-std, OpenZeppelin v5.4.0) is gitignored, so after
  cloning run: `forge install --no-git foundry-rs/forge-std OpenZeppelin/openzeppelin-contracts@v5.4.0`.
- This `CLAUDE.md` is not committed yet.

## Open items
0. **Housekeeping:** this file and the parent `../CLAUDE.md` (an import of this one, so the summary loads when the session's
   folder is the parent) are uncommitted. Decide whether to commit this file or keep it local.
1. **Push not done.** `git push -u origin main` failed because git has no stored GitHub credentials (helper: osxkeychain).
   The user must push from their own terminal (or log in with `gh auth login` / use SSH). If the remote already has commits,
   the push may be rejected and needs `git pull --rebase origin main` first.
2. **"Open tab failed: unknown error" with Core wallet** on Fuji was not reproduced (no Core here). That message means the wallet
   rejected with no error object. Added preflight in `tx()`: network check, balance check, explicit gas limit, and a clearer toast.
   If it persists, ask for the `[TabProof] Open tab failed` line from the browser console, and confirm the connected Core account
   is the funded one and on Fuji.
3. Not verified on Fuji with a real wallet: the full shop flow, "Waiting for confirmation" toast stage, explorer links.
4. The unspent-bond refund, redeem and demo script were tested only on a local Anvil chain, plus the earlier Fuji deploy check.

## Working notes
- Use **pnpm**. Shell prints a harmless zoxide warning; set `_ZO_DOCTOR=0`.
- Test UI without a wallet: run Anvil + `forge script script/Deploy.s.sol`, start Vite with `VITE_LOCAL=1 VITE_CONTRACT=<addr>`,
  and inject a stand-in `window.ethereum` that forwards to `http://127.0.0.1:8545`.
- Prefer `python3` patches or Edit for file changes; a production build does not catch undefined identifiers, so check in the browser.
- **Security:** never put private keys in chat, files or commits. A funded Fuji test key was pasted in an earlier chat: treat it as burned.
  The commit was scanned and contains no key material (`.env`, `cache/`, `broadcast/` are gitignored).
- Product photos are Unsplash (free license). Suppliers' payout addresses in `products.js` are placeholders (`0x1111…`, `0x2222…`, `0x3333…`).
