import { envelope, watchSamples, addWatchSymbol, type DemoWatchStock } from './research-demo';
import type { DataEnvelope, WatchlistStock } from "@/types/daytrader";
import { apiRequest, isApiConfigured, postJson, withDemoFallback } from "./api";
import { demoWatchlist } from "./demo-data";
import { getMarket, isValidSymbol } from "./market";

export const watchlistService = {
  load: () =>
    withDemoFallback(
      () => apiRequest<Awaited<ReturnType<typeof watchlistService.loadDemo>>>(`/api/watchlist/ui?market=${getMarket()}`),
      () => watchlistService.loadDemo()),
  loadDemo: async () => envelope(watchSamples()),
  addDemo: async (rows: DemoWatchStock[], symbol: string) => addWatchSymbol(rows, symbol),
  async previewAdd(symbol: string): Promise<{ symbol: string; source: "demo" }> {
    if (!isValidSymbol(symbol)) throw new Error("Enter a valid ticker symbol.");
    return { symbol, source: "demo" };
  },
  getStocks(): Promise<DataEnvelope<WatchlistStock[]>> {
    return withDemoFallback(
      () => apiRequest<DataEnvelope<WatchlistStock[]>>(`/api/watchlists?market=${getMarket()}`),
      async () => ({ data: demoWatchlist, source: "demo" as const, updatedAt: null }));
  },
  addStock(symbol: string) {
    return postJson<DataEnvelope<WatchlistStock>>("/api/watchlists", { symbol, market: getMarket() });
  },
};