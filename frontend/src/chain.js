import { createPublicClient, createWalletClient, custom, fallback, http, defineChain } from "viem";
import abi from "./abi.json";

export { abi };

export const fuji = defineChain({
  id: 43113,
  name: "Avalanche Fuji",
  nativeCurrency: { name: "AVAX", symbol: "AVAX", decimals: 18 },
  rpcUrls: {
    default: {
      http: [
        "https://avalanche-fuji-c-chain-rpc.publicnode.com",
        "https://api.avax-test.network/ext/bc/C/rpc",
      ],
    },
  },
  blockExplorers: { default: { name: "Snowtrace", url: "https://testnet.snowtrace.io" } },
});

// Optional local Anvil chain for development (VITE_LOCAL=1).
export const local = defineChain({
  id: 31337,
  name: "Local Anvil",
  nativeCurrency: { name: "ETH", symbol: "ETH", decimals: 18 },
  rpcUrls: { default: { http: ["http://127.0.0.1:8545"] } },
});

export const chain = import.meta.env.VITE_LOCAL ? local : fuji;
export const symbol = chain.nativeCurrency.symbol;

export const publicClient = createPublicClient({
  chain,
  transport: fallback(chain.rpcUrls.default.http.map((u) => http(u, { retryCount: 1 }))),
});

export function walletClient() {
  if (!window.ethereum) throw new Error("No wallet found. Install MetaMask or another EVM wallet.");
  return createWalletClient({ chain, transport: custom(window.ethereum) });
}

export const STATUS = ["None", "Open", "Closing", "Closed", "Slashed"];

// EIP-712 definition. Must match TabProof.sol exactly.
export const voucherTypes = {
  Voucher: [
    { name: "tabId", type: "uint256" },
    { name: "supplier", type: "address" },
    { name: "number", type: "uint256" },
    { name: "cumulativeAmount", type: "uint256" },
  ],
};

export const domain = (contract) => ({
  name: "TabProof",
  version: "1",
  chainId: chain.id,
  verifyingContract: contract,
});

// Voucher <-> JSON (bigints travel as decimal strings so vouchers can be pasted around).
export const voucherToJson = (v) => ({
  tabId: v.tabId.toString(),
  supplier: v.supplier,
  number: v.number.toString(),
  cumulativeAmount: v.cumulativeAmount.toString(),
});
export const voucherFromJson = (j) => ({
  tabId: BigInt(j.tabId),
  supplier: j.supplier,
  number: BigInt(j.number),
  cumulativeAmount: BigInt(j.cumulativeAmount),
});

/** Parse a pasted voucher bundle: { voucher, signature }. */
export function parseBundle(text) {
  let j;
  try {
    j = JSON.parse(text);
  } catch {
    throw new Error("That is not valid JSON.");
  }
  if (!j.voucher || !j.signature) throw new Error('Expected {"voucher": {...}, "signature": "0x..."}');
  return { voucher: voucherFromJson(j.voucher), signature: j.signature };
}

export const errMsg = (e) => e?.shortMessage || e?.message || String(e);

/** Block-explorer links (Fuji only; the local chain has no explorer). */
const explorer = chain.blockExplorers?.default?.url;
export const txUrl = (hash) => (explorer ? `${explorer}/tx/${hash}` : null);
export const addressUrl = (addr) => (explorer ? `${explorer}/address/${addr}` : null);

/** Shareable supplier link: the voucher travels in the URL fragment (never sent to a server). */
export function voucherLink(contract, bundle) {
  const payload = btoa(JSON.stringify({ contract, bundle }));
  return `${location.origin}${location.pathname}#v=${payload}`;
}
export function readVoucherLink() {
  try {
    const m = location.hash.match(/^#v=(.+)$/);
    if (!m) return null;
    const { contract, bundle } = JSON.parse(atob(m[1]));
    return { contract, text: JSON.stringify(bundle, null, 2) };
  } catch {
    return null;
  }
}
