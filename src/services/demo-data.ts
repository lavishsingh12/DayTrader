import type { OverviewSnapshot, ScannerRow, WatchlistStock } from "@/types/daytrader";

export const demoOverview: OverviewSnapshot = {
  indices: [
    { symbol: "SPX", name: "S&P 500", value: 5283.41, change: 26.84, changePercent: 0.51 },
    { symbol: "NDX", name: "Nasdaq", value: 18496.12, change: 142.36, changePercent: 0.78 },
    { symbol: "DJI", name: "Dow Jones", value: 39110.24, change: -56.19, changePercent: -0.14 },
    { symbol: "RUT", name: "Russell 2000", value: 2078.63, change: 9.2, changePercent: 0.44 },
  ],
  totalWatchlist: 12,
  activeSessions: 3,
  portfolioValue: null,
  dailyPnl: null,
  riskStatus: "Not checked",
  updatedAt: null,
};

export const demoWatchlist: WatchlistStock[] = [
  { symbol: "NVDA", company: "NVIDIA Corporation", price: 118.42, changePercent: 2.64, rsi: 63.8, relativeVolume: 1.42, setup: "20-day closing high breakout", status: "Watch" },
  { symbol: "MSFT", company: "Microsoft Corporation", price: 425.31, changePercent: 0.87, rsi: 57.2, relativeVolume: 0.96, setup: "MA20 reclaim", status: "Reviewed" },
  { symbol: "AMD", company: "Advanced Micro Devices", price: 163.78, changePercent: -1.32, rsi: 44.6, relativeVolume: 1.18, setup: "—", status: "Watch" },
  { symbol: "AAPL", company: "Apple Inc.", price: 213.07, changePercent: 1.14, rsi: 59.4, relativeVolume: 1.07, setup: "Bull flag", status: "Reviewed" },
  { symbol: "META", company: "Meta Platforms, Inc.", price: 494.88, changePercent: -0.46, rsi: 48.9, relativeVolume: 0.82, setup: "—", status: "Watch" },
  { symbol: "TSLA", company: "Tesla, Inc.", price: 177.54, changePercent: 3.08, rsi: 68.3, relativeVolume: 1.76, setup: "Intraday opening-range breakout", status: "Watch" },
  { symbol: "AMZN", company: "Amazon.com, Inc.", price: 186.21, changePercent: 0.34, rsi: 54.1, relativeVolume: 0.91, setup: "—", status: "Reviewed" },
  { symbol: "PLTR", company: "Palantir Technologies", price: 24.62, changePercent: 4.12, rsi: 71.8, relativeVolume: 2.14, setup: "Oversold bounce", status: "Watch" },
];

export const demoScannerRows: ScannerRow[] = demoWatchlist.map((stock, index) => ({
  ...stock,
  volume: [42_800_000, 18_600_000, 36_100_000, 51_300_000, 11_400_000, 76_500_000, 28_700_000, 33_200_000][index] ?? 0,
  marketCap: [2_900_000_000_000, 3_100_000_000_000, 264_000_000_000, 3_200_000_000_000, 1_250_000_000_000, 565_000_000_000, 1_950_000_000_000, 54_000_000_000][index] ?? 0,
}));