import type { DataEnvelope, ScannerFilters, ScannerRow } from "@/types/daytrader";
import { apiRequest, isApiConfigured, postJson, withDemoFallback } from "./api";
import { demoScannerRows } from "./demo-data";
import { demoAsOf, traderScannerRows } from "./demo-trader";
import { getMarket } from "./market";
import type { TraderScannerRow } from "@/types/trader";

export const scannerService = {
  async loadDemo(): Promise<DataEnvelope<TraderScannerRow[]>> {
    return { data: traderScannerRows.map((row) => ({ ...row })), source: "demo", updatedAt: demoAsOf };
  },
  load: () =>
    withDemoFallback(
      () => apiRequest<DataEnvelope<TraderScannerRow[]>>(`/api/scanner/ui?market=${getMarket()}`),
      () => scannerService.loadDemo()),
  async getResults(filters: ScannerFilters): Promise<DataEnvelope<ScannerRow[]>> {
    if (isApiConfigured()) {
      try {
        return await apiRequest<DataEnvelope<ScannerRow[]>>(`/api/scanner/results?${new URLSearchParams({ q: filters.query, setup: filters.setup, market: getMarket() })}`);
      } catch {
        /* labelled demo fallback below */
      }
    }
    const query = filters.query.trim().toUpperCase();
    const rows = demoScannerRows.filter((row) => {
      if (query && !row.symbol.includes(query) && !row.company.toUpperCase().includes(query)) return false;
      if (filters.setup && filters.setup !== "all" && row.setup !== filters.setup) return false;
      if (filters.minPrice !== null && row.price < filters.minPrice) return false;
      if (filters.maxPrice !== null && row.price > filters.maxPrice) return false;
      if (filters.minVolume !== null && row.volume < filters.minVolume) return false;
      if (filters.minChange !== null && row.changePercent < filters.minChange) return false;
      if (filters.maxChange !== null && row.changePercent > filters.maxChange) return false;
      if (filters.minRsi !== null && row.rsi < filters.minRsi) return false;
      if (filters.maxRsi !== null && row.rsi > filters.maxRsi) return false;
      return true;
    });
    return { data: rows, source: "demo", updatedAt: null };
  },
  runScan(filters: ScannerFilters) {
    return withDemoFallback(
      () => postJson<DataEnvelope<ScannerRow[]>>("/api/scanner/run", { ...filters, market: getMarket() }),
      () => scannerService.getResults(filters));
  },
};