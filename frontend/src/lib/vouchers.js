import { domain, voucherToJson, voucherTypes, walletClient } from "../chain.js";
import { load, save } from "./utils.js";

// Same storage keys the Console view uses, so both views share one voucher history.
export const vouchersKey = (contract, account) => `tp.vouchers.${contract}.${account}`;
export const tabsKey = (contract, account) => `tp.tabs.${contract}.${account}`;
export const activeKey = (contract, account) => `tp.active.${contract}.${account}`;
export const ordersKey = (contract, account) => `tp.orders.${contract}.${account}`;

export const loadVouchers = (contract, account) => load(vouchersKey(contract, account), {});
export const saveVouchers = (contract, account, v) => save(vouchersKey(contract, account), v);

/** Highest-numbered voucher per supplier from a list of bundles. */
export function latestBySupplier(bundles = []) {
  const m = {};
  for (const b of bundles) {
    const k = b.voucher.supplier.toLowerCase();
    if (!m[k] || BigInt(b.voucher.number) > BigInt(m[k].voucher.number)) m[k] = b;
  }
  return m;
}

/** Sign a voucher with the connected wallet. Off-chain: no transaction, no gas. */
export async function signVoucher({ account, contract, voucher }) {
  const signature = await walletClient().signTypedData({
    account,
    domain: domain(contract),
    types: voucherTypes,
    primaryType: "Voucher",
    message: voucher,
  });
  return { voucher: voucherToJson(voucher), signature };
}

export const bigMax = (a, b) => (a > b ? a : b);
