import { clsx } from "clsx";
import { twMerge } from "tailwind-merge";
import { formatEther } from "viem";
import { symbol } from "../chain.js";

export const cn = (...inputs) => twMerge(clsx(inputs));

export const fmt = (wei) =>
  `${Number(formatEther(wei)).toLocaleString(undefined, { maximumFractionDigits: 6 })} ${symbol}`;

export const short = (a) => (a ? `${a.slice(0, 6)}…${a.slice(-4)}` : "");

export function load(key, fallback) {
  try {
    const v = localStorage.getItem(key);
    return v ? JSON.parse(v) : fallback;
  } catch {
    return fallback;
  }
}

export function save(key, value) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    /* storage unavailable: the app still works for this session */
  }
}
