import { envelope } from './research-demo';
import { traderScannerRows, traderNewsRows } from './demo-trader';
import type { DataEnvelope, OverviewSnapshot } from "@/types/daytrader";
import { apiRequest, isApiConfigured, withDemoFallback } from "./api";
import { demoOverview } from "./demo-data";
import { getMarket } from "./market";

export const marketService = {
  loadDemoOverview: async () => envelope({ market: { ...demoOverview }, setups: traderScannerRows.slice().sort((a,b) => b.score - a.score).slice(0,3), news: traderNewsRows.slice().sort((a,b) => b.publishedAt.localeCompare(a.publishedAt)).slice(0,3), risk: 'Not checked' }),
  loadOverview: () =>
    withDemoFallback(
      () => apiRequest<Awaited<ReturnType<typeof marketService.loadDemoOverview>>>(`/api/overview/ui?market=${getMarket()}`),
      () => marketService.loadDemoOverview()),
  getOverview(): Promise<DataEnvelope<OverviewSnapshot>> {
    return withDemoFallback(
      () => apiRequest<DataEnvelope<OverviewSnapshot>>(`/api/market/overview?market=${getMarket()}`),
      async () => ({ data: demoOverview, source: "demo" as const, updatedAt: null }));
  },
};