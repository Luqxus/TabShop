// Usage: TRADER_KEY=0x.. node signVoucher.js <chainId> <contract> <tabId> <supplier> <number> <cumulativeWei>
// Prints the voucher JSON and its signature. Offline: no RPC needed.
import { privateKeyToAccount } from "viem/accounts";
import { signVoucher } from "./common.js";

const [chainId, contract, tabId, supplier, number, cumulative] = process.argv.slice(2);
if (!process.env.TRADER_KEY || cumulative === undefined) {
  console.error("usage: TRADER_KEY=0x.. node signVoucher.js <chainId> <contract> <tabId> <supplier> <number> <cumulativeWei>");
  process.exit(1);
}
const voucher = { tabId: BigInt(tabId), supplier, number: BigInt(number), cumulativeAmount: BigInt(cumulative) };
const signature = await signVoucher(privateKeyToAccount(process.env.TRADER_KEY), {
  chainId: Number(chainId), contract, voucher,
});
console.log(JSON.stringify({ voucher: { ...voucher, tabId: tabId, number, cumulativeAmount: cumulative }, signature }, null, 2));
