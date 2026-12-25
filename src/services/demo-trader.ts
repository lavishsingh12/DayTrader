import type { TraderNewsItem, TraderScannerRow } from "@/types/trader";
// Fixed, fictional market snapshot. Never represents current quotes or real headlines.
export const demoAsOf = "2026-12-18T21:00:00Z";
export const traderScannerRows: TraderScannerRow[] = [
  { symbol: "NVDA", company: "NVIDIA Corporation", price: 118.42, changePercent: 2.64, orHigh: 117.80, orLow: 114.90, volume: 42800000, relativeVolume: 1.42, setup: "20-day high", score: 88, universes: ["US stocks", "S&P 500", "Nasdaq 100"], availableAt: "10:00" },
  { symbol: "AAPL", company: "Apple Inc.", price: 213.07, changePercent: 1.14, orHigh: 212.60, orLow: 209.70, volume: 51300000, relativeVolume: 1.07, setup: "Flag", score: 76, universes: ["US stocks", "S&P 500", "Nasdaq 100"], availableAt: "11:00" },
  { symbol: "TSLA", company: "Tesla, Inc.", price: 177.54, changePercent: 3.08, orHigh: 175.40, orLow: 170.20, volume: 76500000, relativeVolume: 1.76, setup: "Opening-range breakout", score: 92, universes: ["US stocks", "S&P 500", "Nasdaq 100"], availableAt: "09:45" },
  { symbol: "AMD", company: "Advanced Micro Devices", price: 163.78, changePercent: -1.32, orHigh: 166.10, orLow: 161.30, volume: 36100000, relativeVolume: 1.18, setup: "Oversold bounce", score: 65, universes: ["US stocks", "S&P 500", "Nasdaq 100"], availableAt: "13:00" },
  { symbol: "PLTR", company: "Palantir Technologies", price: 24.62, changePercent: 4.12, orHigh: 24.10, orLow: 23.20, volume: 33200000, relativeVolume: 2.14, setup: "Opening-range breakout", score: 84, universes: ["US stocks"], availableAt: "10:30" },
  { symbol: "MSFT", company: "Microsoft Corporation", price: 425.31, changePercent: 0.87, orHigh: 426.10, orLow: 419.60, volume: 18600000, relativeVolume: 0.96, setup: "Flag", score: 71, universes: ["US stocks", "S&P 500", "Nasdaq 100"], availableAt: "14:00" },
];
export const traderNewsRows: TraderNewsItem[] = [
  { id: "n1", symbol: "NVDA", headline: "Demo: NVIDIA announces an earnings update", source: "Demo Market Wire", publishedAt: "2026-12-18T20:30:00Z", changePercent: 2.64, tags: ["earnings"], isNew: true },
  { id: "n2", symbol: "AAPL", headline: "Demo: Analyst raises Apple outlook", source: "Demo Research Desk", publishedAt: "2026-12-18T19:00:00Z", changePercent: 1.14, tags: ["analyst"], isNew: true },
  { id: "n3", symbol: "TSLA", headline: "Demo: Tesla outlines a supplier agreement", source: "Demo Market Wire", publishedAt: "2026-12-18T17:00:00Z", changePercent: 3.08, tags: ["deal"], isNew: false },
  { id: "n4", symbol: "AMD", headline: "Demo: AMD trading resumes after a brief halt", source: "Demo Exchange Bulletin", publishedAt: "2026-12-18T15:00:00Z", changePercent: -1.32, tags: ["halt"], isNew: true },
  { id: "n5", symbol: "MSFT", headline: "Demo: Microsoft files a quarterly report", source: "Demo SEC Feed", publishedAt: "2026-12-18T09:00:00Z", changePercent: 0.87, tags: ["SEC filing", "earnings"], isNew: false },
  { id: "n6", symbol: "PLTR", headline: "Demo: Palantir announces a contract extension", source: "Demo Market Wire", publishedAt: "2026-12-17T15:00:00Z", changePercent: 4.12, tags: ["deal"], isNew: true },
  { id: "n7", symbol: "NVDA", headline: "Demo: Analyst reviews NVIDIA sector demand", source: "Demo Research Desk", publishedAt: "2026-12-16T21:00:00Z", changePercent: 2.64, tags: ["analyst"], isNew: false },
];
