/**
 * Market selection: US (NYSE/Nasdaq, USD) or India (NSE, INR).
 * Persisted in localStorage; switching fires `daytrader-market` so the shell
 * and pages can re-render / refetch. Default is US so existing behaviour and
 * tests are unchanged.
 */
export type Market = "us" | "in";

const STORAGE_KEY = "daytrader-market";
let current: Market | null = null;

export function getMarket(): Market {
  if (current) return current;
  if (typeof window !== "undefined") {
    try {
      const saved = window.localStorage.getItem(STORAGE_KEY);
      if (saved === "in" || saved === "us") {
        current = saved;
        return current;
      }
    } catch {
      /* storage unavailable */
    }
  }
  current = "us";
  return current;
}

export function setMarket(market: Market) {
  current = market;
  if (typeof window !== "undefined") {
    try {
      window.localStorage.setItem(STORAGE_KEY, market);
    } catch {
      /* storage unavailable */
    }
    window.dispatchEvent(new Event("daytrader-market"));
  }
}

export const isIndia = () => getMarket() === "in";
export const currencyCode = (market: Market = getMarket()) => (market === "in" ? "INR" : "USD");
export const currencySymbol = (market: Market = getMarket()) => (market === "in" ? "₹" : "$");
export const marketLabel = (market: Market = getMarket()) =>
  market === "in" ? "INDIA · NSE" : "US EQUITIES";
export const sessionLabel = (market: Market = getMarket()) =>
  market === "in" ? "09:15–15:30 IST" : "09:30–16:00 ET";

/** ₹1,228.80 / $118.42 style formatting for the selected market. */
export function formatMoney(value: number | null | undefined, market: Market = getMarket()): string {
  if (value === null || value === undefined || Number.isNaN(value)) return "—";
  return value.toLocaleString(market === "in" ? "en-IN" : "en-US", {
    style: "currency",
    currency: currencyCode(market),
  });
}

/** Compact price with symbol, e.g. ₹1228.80. */
export const money = (value: number, market: Market = getMarket()) =>
  `${currencySymbol(market)}${value.toFixed(2)}`;

/** Default symbol per market for page inputs. */
export const defaultSymbol = (market: Market = getMarket()) => (market === "in" ? "RELIANCE" : "NVDA");

/** Ticker validation for the selected market (NSE allows &, -, digits). */
export function isValidSymbol(symbol: string, market: Market = getMarket()): boolean {
  const sym = symbol.trim().toUpperCase();
  if (market === "in") return /^[A-Z0-9][A-Z0-9&.\-]{0,19}$/.test(sym);
  return /^[A-Z]{1,5}([.-][A-Z]{1,2})?$/.test(sym);
}
