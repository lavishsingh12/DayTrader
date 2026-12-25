import { envelope, fundamentalSamples, disclosureSamples } from './research-demo';
import type { DataEnvelope, CongressionalDisclosure, FundamentalReport, NewsItem } from "@/types/daytrader";
import { apiRequest, withDemoFallback } from "./api";
import { demoAsOf, traderNewsRows } from "./demo-trader";
import type { TraderNewsItem } from "@/types/trader";
import { getMarket } from "./market";

export const researchService = {
  loadNews: () =>
    withDemoFallback(
      () => apiRequest<DataEnvelope<TraderNewsItem[]>>(`/api/news/ui?market=${getMarket()}`),
      () => researchService.loadDemoNews()),
  loadFundamentals: () =>
    withDemoFallback(
      () => apiRequest<Awaited<ReturnType<typeof researchService.loadDemoFundamentals>>>(`/api/fundamentals/ui?market=${getMarket()}`),
      () => researchService.loadDemoFundamentals()),
  loadDisclosures: () =>
    withDemoFallback(
      () => apiRequest<Awaited<ReturnType<typeof researchService.loadDemoDisclosures>>>(`/api/congressional/ui?market=${getMarket()}`),
      () => researchService.loadDemoDisclosures()),
  loadDemoFundamentals: async () => envelope(structuredClone(fundamentalSamples)),
  loadDemoDisclosures: async () => envelope(disclosureSamples.map(r => ({ ...r }))),
  async loadDemoNews(): Promise<DataEnvelope<TraderNewsItem[]>> {
    return { data: traderNewsRows.map((row) => ({ ...row })), source: "demo", updatedAt: demoAsOf };
  },
  news: (symbol = "") => apiRequest<DataEnvelope<NewsItem[]>>(`/api/news?${new URLSearchParams({ symbol, market: getMarket() })}`),
  fundamentals: (symbol: string) => apiRequest<FundamentalReport>(`/api/analyst/analyze?${new URLSearchParams({ symbol, market: getMarket() })}`),
  congressional: (query = "") => apiRequest<DataEnvelope<CongressionalDisclosure[]>>(`/api/congressional/disclosures?${new URLSearchParams({ q: query, market: getMarket() })}`),
};