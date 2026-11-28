import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import { createPublicClient, createWalletClient, http, defineChain } from "viem";
import { privateKeyToAccount } from "viem/accounts";

const here = dirname(fileURLToPath(import.meta.url));

// ABI comes straight from the Foundry build output (run `forge build` first).
export const abi = JSON.parse(
  readFileSync(join(here, "../out/TabProof.sol/TabProof.json"), "utf8")
).abi;

export const fuji = defineChain({
  id: 43113,
  name: "Avalanche Fuji",
  nativeCurrency: { name: "AVAX", symbol: "AVAX", decimals: 18 },
  rpcUrls: { default: { http: ["https://api.avax-test.network/ext/bc/C/rpc"] } },
});

export function clients(rpcUrl, chainId, key) {
  const chain = chainId === 43113 ? fuji : defineChain({ ...fuji, id: chainId, name: "custom" });
  const account = privateKeyToAccount(key);
  return {
    account,
    pub: createPublicClient({ chain, transport: http(rpcUrl) }),
    wallet: createWalletClient({ chain, account, transport: http(rpcUrl) }),
  };
}

// EIP-712 definition. Must match TabProof.sol exactly.
export const voucherTypes = {
  Voucher: [
    { name: "tabId", type: "uint256" },
    { name: "supplier", type: "address" },
    { name: "number", type: "uint256" },
    { name: "cumulativeAmount", type: "uint256" },
  ],
};

/** Sign a voucher off-chain. Costs nothing: no transaction, no gas. */
export function signVoucher(account, { chainId, contract, voucher }) {
  return account.signTypedData({
    domain: { name: "TabProof", version: "1", chainId, verifyingContract: contract },
    types: voucherTypes,
    primaryType: "Voucher",
    message: voucher,
  });
}
