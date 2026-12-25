export const setupTypes = ["Opening-range breakout", "Flag", "Oversold bounce", "20-day high"] as const;
export const universes = ["US stocks", "S&P 500", "Nasdaq 100", "Nifty 50"] as const;
export const newsTags = ["earnings", "analyst", "deal", "halt", "SEC filing"] as const;
export type NewsTag = typeof newsTags[number];
export interface TraderScannerRow {
  symbol: string; company: string; price: number; changePercent: number;
  orHigh: number; orLow: number; volume: number; relativeVolume: number;
  setup: typeof setupTypes[number]; score: number; universes: string[]; availableAt: string;
}
export interface TraderScannerFilters {
  q: string; universe: string; setup: string; minPrice: string; minVolume: string; relativeVolume: string; scanTime: string;
}
export interface TraderNewsItem {
  id: string; headline: string; source: string; publishedAt: string; symbol: string;
  changePercent: number; tags: NewsTag[]; isNew: boolean;
}
export interface TraderNewsFilters { tickers: string; hours: string; tags: string[]; onlyNew: boolean }
export const scannerDefaults: TraderScannerFilters = { q: "", universe: "US stocks", setup: "all", minPrice: "", minVolume: "", relativeVolume: "", scanTime: "16:00" };
export const newsDefaults: TraderNewsFilters = { tickers: "NVDA, AAPL, TSLA, MSFT, AMD, PLTR", hours: "24", tags: [], onlyNew: false };
