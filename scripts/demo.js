// End-to-end demo: honest tab, then a cheating trader getting caught.
//
//   RPC_URL=...  CHAIN_ID=43113  CONTRACT=0x..  TRADER_KEY=0x..  RELAYER_KEY=0x..  node demo.js
//
// TRADER_KEY needs a few AVAX (bond + gas). RELAYER_KEY needs a little gas; it submits
// redemptions and plays the fraud reporter. Suppliers are fresh addresses with NO funds:
// they are paid by the contract whoever submits the voucher.
import { parseEther, formatEther } from "viem";
import { generatePrivateKey, privateKeyToAddress } from "viem/accounts";
import { abi, clients, signVoucher } from "./common.js";

const { RPC_URL, CHAIN_ID, CONTRACT, TRADER_KEY, RELAYER_KEY } = process.env;
if (!RPC_URL || !CHAIN_ID || !CONTRACT || !TRADER_KEY || !RELAYER_KEY) {
  console.error("Set RPC_URL, CHAIN_ID, CONTRACT, TRADER_KEY, RELAYER_KEY");
  process.exit(1);
}
const chainId = Number(CHAIN_ID);
const trader = clients(RPC_URL, chainId, TRADER_KEY);
const relayer = clients(RPC_URL, chainId, RELAYER_KEY);
const pub = trader.pub;

const supplierA = privateKeyToAddress(generatePrivateKey());
const supplierB = privateKeyToAddress(generatePrivateKey());
const fmt = (w) => `${formatEther(w)} AVAX`;
const bal = (a) => pub.getBalance({ address: a });
const step = (t) => console.log(`\n=== ${t}`);

async function send(client, functionName, args, value) {
  const hash = await client.wallet.writeContract({ address: CONTRACT, abi, functionName, args, value });
  return pub.waitForTransactionReceipt({ hash });
}
const read = (functionName, args) => pub.readContract({ address: CONTRACT, abi, functionName, args });
const sign = (voucher) => signVoucher(trader.account, { chainId, contract: CONTRACT, voucher });

async function openTab(bond) {
  const before = await read("nextTabId");
  await send(trader, "openTab", [], bond);
  return before;
}

// ------------------------------------------------------------------ honest tab
step("1. Trader opens a tab and locks a 0.05 AVAX bond (one transaction)");
const tab1 = await openTab(parseEther("0.05"));
console.log("tab", tab1.toString());

step("2. Trader pays suppliers with signed vouchers (no transactions, no gas)");
const vA1 = { tabId: tab1, supplier: supplierA, number: 1n, cumulativeAmount: parseEther("0.004") };
const vA2 = { tabId: tab1, supplier: supplierA, number: 2n, cumulativeAmount: parseEther("0.010") };
const vB1 = { tabId: tab1, supplier: supplierB, number: 1n, cumulativeAmount: parseEther("0.007") };
const sigs = { a1: await sign(vA1), a2: await sign(vA2), b1: await sign(vB1) };
console.log("signed 3 vouchers off-chain; A's #2 supersedes #1 (running total 0.010)");

step("3. Suppliers redeem only the latest voucher; a stale one is refused");
await send(relayer, "redeem", [vA2, sigs.a2]);
console.log("A paid:", fmt(await bal(supplierA)));
try {
  await send(relayer, "redeem", [vA1, sigs.a1]);
  console.log("UNEXPECTED: stale voucher accepted");
} catch {
  console.log("stale voucher #1 rejected (number must rise)");
}
await send(relayer, "redeem", [vB1, sigs.b1]);
console.log("B paid:", fmt(await bal(supplierB)), "(B's lower number was not invalidated by A)");

step("4. Trader closes the tab and gets the unspent bond back");
await send(trader, "startClose", [tab1]);
const window = Number(await read("challengeWindow"));
console.log(`challenge window ${window}s ...`);
await new Promise((r) => setTimeout(r, (window + 3) * 1000));
await send(trader, "finalizeClose", [tab1]);
console.log("tab 1 status:", (await read("tabs", [tab1]))[1], "(3 = Closed)");

// -------------------------------------------------------------------- cheater
step("5. A cheating trader signs two different vouchers with number 1");
const tab2 = await openTab(parseEther("0.05"));
const good = { tabId: tab2, supplier: supplierA, number: 1n, cumulativeAmount: parseEther("0.002") };
const evil = { tabId: tab2, supplier: supplierA, number: 1n, cumulativeAmount: parseEther("0.004") };
const [sGood, sEvil] = [await sign(good), await sign(evil)];

step("6. Anyone submits both signed vouchers as proof of fraud");
const relayerBefore = await bal(relayer.account.address);
await send(relayer, "reportEquivocation", [good, sGood, evil, sEvil]);
const [, status, , pool] = await read("tabs", [tab2]);
console.log("tab 2 status:", status, "(4 = Slashed); compensation pool:", fmt(pool));
console.log("reporter bounty ~", fmt((await bal(relayer.account.address)) - relayerBefore), "(net of gas)");

step("7. Honest supplier can still collect from the pool; trader gets nothing back");
await send(relayer, "redeem", [good, sGood]);
console.log("A collected from the slashed bond; total A balance:", fmt(await bal(supplierA)));
console.log("\nDone.");
