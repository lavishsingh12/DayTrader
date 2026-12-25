import { demoAsOf } from "./demo-trader";
import { getMarket, isValidSymbol } from "./market";
import { newsTags, setupTypes, universes, type TraderNewsFilters, type TraderNewsItem, type TraderScannerFilters, type TraderScannerRow } from "@/types/trader";

export function validateScanner(f: TraderScannerFilters): string[] {
  const errors: string[] = [];
  if (!universes.some((v) => v === f.universe)) errors.push("Select a supported universe.");
  if (f.setup !== "all" && !setupTypes.some((v) => v === f.setup)) errors.push("Select a supported setup type.");
  for (const [label, value] of [["Min price", f.minPrice], ["Min volume", f.minVolume], ["Relative volume", f.relativeVolume]]) {
    if (value?.trim() && (!Number.isFinite(Number(value)) || Number(value) < 0)) errors.push(`${label} must be a non-negative number.`);
  }
  if (f.minVolume.trim() && !Number.isInteger(Number(f.minVolume))) errors.push("Min volume must be a whole number.");
  const india = getMarket() === "in";
  const [open, close, tz] = india ? ["09:15", "15:30", "IST"] : ["09:30", "16:00", "ET"];
  if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(f.scanTime) || f.scanTime < open || f.scanTime > close) errors.push(`Scan time must be between ${open} and ${close} ${tz}.`);
  return errors;
}
export function filterScanner(rows: TraderScannerRow[], f: TraderScannerFilters) {
  if (validateScanner(f).length) return [];
  const term = f.q.trim().toUpperCase();
  return rows.filter((r) => (!term || r.symbol.includes(term) || r.company.toUpperCase().includes(term)) && r.universes.includes(f.universe) && (f.setup === "all" || r.setup === f.setup) && r.price >= Number(f.minPrice) && r.volume >= Number(f.minVolume) && r.relativeVolume >= Number(f.relativeVolume) && r.availableAt <= f.scanTime).sort((a, b) => b.score - a.score);
}
export function parseTickers(tickers: string) { return tickers.split(/[\s,]+/).filter(Boolean).map((t) => t.toUpperCase()); }
export function validateNews(f: TraderNewsFilters): string[] {
  const errors: string[] = [];
  if (parseTickers(f.tickers).some((t) => !isValidSymbol(t))) errors.push(getMarket() === "in" ? "Use valid NSE ticker symbols separated by commas or spaces (for example RELIANCE, TCS)." : "Use valid ticker symbols separated by commas or spaces (for example NVDA, AAPL).");
  if (!f.hours.trim() || !Number.isFinite(Number(f.hours)) || Number(f.hours) < 1 || Number(f.hours) > 168 || !Number.isInteger(Number(f.hours))) errors.push("Lookback hours must be a whole number from 1 to 168.");
  if (f.tags.some((tag) => !newsTags.some((t) => t === tag))) errors.push("Choose supported news tags.");
  return errors;
}
export function filterNews(rows: TraderNewsItem[], f: TraderNewsFilters) {
  if (validateNews(f).length) return [];
  const tickers = parseTickers(f.tickers);
  const asOf = Date.parse(demoAsOf);
  return rows.filter((r) => (!tickers.length || tickers.includes(r.symbol)) && Date.parse(r.publishedAt) <= asOf && asOf - Date.parse(r.publishedAt) <= Number(f.hours) * 3600000 && (!f.tags.length || r.tags.some((tag) => f.tags.includes(tag))) && (!f.onlyNew || r.isNew)).sort((a, b) => b.publishedAt.localeCompare(a.publishedAt));
}
