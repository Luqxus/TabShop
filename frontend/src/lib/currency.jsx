import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import { formatEther } from "viem";
import { symbol } from "../chain.js";
import { load, save } from "./utils.js";

/**
 * Customer location -> local currency, and AVAX -> fiat conversion.
 *
 * Location comes from the browser's language/time zone (no IP lookup, nothing is sent anywhere)
 * and can be changed by the customer. Rates are CoinGecko's public AVAX price in each currency.
 * These are testnet tokens: the converted figure is indicative only.
 */

export const COUNTRIES = [
  { code: "US", name: "United States", currency: "USD" },
  { code: "GB", name: "United Kingdom", currency: "GBP" },
  { code: "DE", name: "Germany", currency: "EUR" },
  { code: "FR", name: "France", currency: "EUR" },
  { code: "ES", name: "Spain", currency: "EUR" },
  { code: "IT", name: "Italy", currency: "EUR" },
  { code: "NL", name: "Netherlands", currency: "EUR" },
  { code: "CH", name: "Switzerland", currency: "CHF" },
  { code: "SE", name: "Sweden", currency: "SEK" },
  { code: "PL", name: "Poland", currency: "PLN" },
  { code: "CZ", name: "Czechia", currency: "CZK" },
  { code: "TR", name: "Türkiye", currency: "TRY" },
  { code: "ZA", name: "South Africa", currency: "ZAR" },
  { code: "NG", name: "Nigeria", currency: "NGN" },
  { code: "KE", name: "Kenya", currency: "KES" },
  { code: "GH", name: "Ghana", currency: "GHS" },
  { code: "AE", name: "United Arab Emirates", currency: "AED" },
  { code: "IN", name: "India", currency: "INR" },
  { code: "CN", name: "China", currency: "CNY" },
  { code: "JP", name: "Japan", currency: "JPY" },
  { code: "KR", name: "South Korea", currency: "KRW" },
  { code: "SG", name: "Singapore", currency: "SGD" },
  { code: "TH", name: "Thailand", currency: "THB" },
  { code: "PH", name: "Philippines", currency: "PHP" },
  { code: "ID", name: "Indonesia", currency: "IDR" },
  { code: "VN", name: "Vietnam", currency: "VND" },
  { code: "AU", name: "Australia", currency: "AUD" },
  { code: "NZ", name: "New Zealand", currency: "NZD" },
  { code: "CA", name: "Canada", currency: "CAD" },
  { code: "BR", name: "Brazil", currency: "BRL" },
  { code: "MX", name: "Mexico", currency: "MXN" },
].sort((a, b) => a.name.localeCompare(b.name));

const byCode = Object.fromEntries(COUNTRIES.map((c) => [c.code, c]));

export const flag = (code) =>
  [...code.toUpperCase()].map((ch) => String.fromCodePoint(127397 + ch.charCodeAt(0))).join("");

// Time zones for people whose browser language carries no region (plain "en").
const ZONES = {
  "Africa/Johannesburg": "ZA", "Africa/Lagos": "NG", "Africa/Nairobi": "KE", "Africa/Accra": "GH",
  "Europe/London": "GB", "Europe/Berlin": "DE", "Europe/Paris": "FR", "Europe/Madrid": "ES", "Europe/Rome": "IT",
  "Europe/Amsterdam": "NL", "Europe/Zurich": "CH", "Europe/Stockholm": "SE", "Europe/Warsaw": "PL",
  "Europe/Prague": "CZ", "Europe/Istanbul": "TR", "Asia/Dubai": "AE", "Asia/Kolkata": "IN", "Asia/Calcutta": "IN",
  "Asia/Shanghai": "CN", "Asia/Tokyo": "JP", "Asia/Seoul": "KR", "Asia/Singapore": "SG", "Asia/Bangkok": "TH",
  "Asia/Manila": "PH", "Asia/Jakarta": "ID", "Asia/Ho_Chi_Minh": "VN", "Australia/Sydney": "AU",
  "Australia/Melbourne": "AU", "Pacific/Auckland": "NZ", "America/Toronto": "CA", "America/Vancouver": "CA",
  "America/Sao_Paulo": "BR", "America/Mexico_City": "MX",
};

/** Best guess of the customer's country from the browser. Falls back to the US. */
export function detectCountry() {
  try {
    for (const lang of navigator.languages || [navigator.language]) {
      const region = new Intl.Locale(lang).region;
      if (region && byCode[region]) return region;
    }
    const zone = Intl.DateTimeFormat().resolvedOptions().timeZone;
    if (ZONES[zone]) return ZONES[zone];
  } catch {
    /* fall through */
  }
  return "US";
}

const RATE_URL = "https://api.coingecko.com/api/v3/simple/price";
const RATE_KEY = "tp.rates";
const RATE_TTL_MS = 10 * 60 * 1000;
const CURRENCIES = [...new Set(COUNTRIES.map((c) => c.currency))];

async function fetchRates() {
  const url = `${RATE_URL}?ids=avalanche-2&vs_currencies=${CURRENCIES.map((c) => c.toLowerCase()).join(",")}`;
  const res = await fetch(url);
  if (!res.ok) throw new Error(`rate API ${res.status}`);
  const json = await res.json();
  const rates = json["avalanche-2"];
  if (!rates) throw new Error("no AVAX rate in response");
  return rates;
}

/** English formatting with the customer's regional symbols and separators, e.g. en-ZA gives "R 1,20". */
function localeFor(code) {
  const tag = `en-${code}`;
  return Intl.NumberFormat.supportedLocalesOf(tag).length ? tag : undefined;
}

const CurrencyContext = createContext(null);
export const useCurrency = () => useContext(CurrencyContext);

export function CurrencyProvider({ children }) {
  const [countryCode, setCountryCodeState] = useState(() => {
    const saved = load("tp.country", null);
    return saved && byCode[saved] ? saved : detectCountry();
  });
  const [rates, setRates] = useState(() => load(RATE_KEY, null)); // { at, values }

  useEffect(() => {
    if (rates && Date.now() - rates.at < RATE_TTL_MS) return;
    let live = true;
    fetchRates()
      .then((values) => {
        const next = { at: Date.now(), values };
        save(RATE_KEY, next);
        if (live) setRates(next);
      })
      .catch(() => {
        /* keep any cached rates; otherwise prices stay in AVAX */
      });
    return () => {
      live = false;
    };
    // fetch once on mount, then only when the cache is stale at load
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const setCountry = useCallback((code) => {
    if (!byCode[code]) return;
    setCountryCodeState(code);
    save("tp.country", code);
  }, []);

  const country = byCode[countryCode];
  const rate = rates?.values?.[country.currency.toLowerCase()] ?? null; // fiat units per 1 AVAX

  const value = useMemo(() => {
    const avax = (wei) =>
      `${Number(formatEther(wei)).toLocaleString(undefined, { maximumFractionDigits: 4 })} ${symbol}`;

    /** Local-currency string for an amount of wei, or null while no rate is available. */
    const money = (v, extra = {}) => {
      try {
        return new Intl.NumberFormat(localeFor(countryCode), { style: "currency", currency: country.currency, ...extra }).format(v);
      } catch {
        return `${v.toFixed(2)} ${country.currency}`;
      }
    };

    const fiat = (wei) => {
      if (rate == null) return null;
      const v = Number(formatEther(wei)) * rate;
      return money(v, v > 0 && v < 0.01 ? { minimumFractionDigits: 4, maximumFractionDigits: 4 } : {});
    };

    const rateLabel = rate == null ? null : money(rate);

    return { country, countryCode, setCountry, rate, rateLabel, rateAt: rates?.at ?? null, fiat, avax };
  }, [country, countryCode, setCountry, rate, rates]);

  return <CurrencyContext.Provider value={value}>{children}</CurrencyContext.Provider>;
}
