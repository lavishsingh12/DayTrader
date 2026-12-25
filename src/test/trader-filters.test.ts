import { describe, expect, it } from "vitest";
import { scannerDefaults, newsDefaults, newsTags, setupTypes } from "@/types/trader";
import { traderScannerRows, traderNewsRows } from "@/services/demo-trader";
import { filterScanner, filterNews, validateScanner, validateNews } from "@/services/trader-filters";
import { scannerService } from "@/services/scanner.service";
import { researchService } from "@/services/research.service";
import { watchlistService } from "@/services/watchlist.service";
describe("Scanner demo rules", () => {
  it("filters universe membership", () => { expect(filterScanner(traderScannerRows, { ...scannerDefaults, universe: "Nasdaq 100" }).map((r) => r.symbol)).not.toContain("PLTR"); });
  it.each(setupTypes)("filters setup %s", (setup) => { const rows = filterScanner(traderScannerRows, { ...scannerDefaults, setup }); expect(rows.length).toBeGreaterThan(0); expect(rows.every((r) => r.setup === setup)).toBe(true); });
  it("filters min price", () => { expect(filterScanner(traderScannerRows, { ...scannerDefaults, minPrice: "400" }).map((r) => r.symbol)).toEqual(["MSFT"]); });
  it("filters min volume", () => { expect(filterScanner(traderScannerRows, { ...scannerDefaults, minVolume: "70000000" }).map((r) => r.symbol)).toEqual(["TSLA"]); });
  it("filters relative volume", () => { expect(filterScanner(traderScannerRows, { ...scannerDefaults, relativeVolume: "2" }).map((r) => r.symbol)).toEqual(["PLTR"]); });
  it("filters scan time availability", () => { expect(filterScanner(traderScannerRows, { ...scannerDefaults, scanTime: "09:45" }).map((r) => r.symbol)).toEqual(["TSLA"]); });
  it("retains global symbol search", () => { expect(filterScanner(traderScannerRows, { ...scannerDefaults, q: "nvda" }).map((r) => r.symbol)).toEqual(["NVDA"]); });
  it.each(["minPrice", "minVolume", "relativeVolume"] as const)("rejects negative %s", (key) => { expect(validateScanner({ ...scannerDefaults, [key]: "-1" }).length).toBeGreaterThan(0); });
  it("rejects fractional share volume", () => { expect(validateScanner({ ...scannerDefaults, minVolume: "1.5" })).toContain("Min volume must be a whole number."); });
  it.each(["09:00", "17:00", "bad"])("rejects invalid scan time %s", (scanTime) => { expect(validateScanner({ ...scannerDefaults, scanTime }).length).toBeGreaterThan(0); });
  it("has an empty state input", () => { expect(filterScanner(traderScannerRows, { ...scannerDefaults, minPrice: "99999" })).toEqual([]); });
});
describe("News demo rules", () => {
  it("filters watched tickers case-insensitively", () => { expect(filterNews(traderNewsRows, { ...newsDefaults, tickers: "aapl" }).map((r) => r.symbol)).toEqual(["AAPL"]); });
  it("filters lookback from fixed snapshot", () => { expect(filterNews(traderNewsRows, { ...newsDefaults, hours: "1" }).map((r) => r.id)).toEqual(["n1"]); });
  it.each(newsTags)("filters tag %s", (tag) => { const rows = filterNews(traderNewsRows, { ...newsDefaults, tags: [tag] }); expect(rows.length).toBeGreaterThan(0); expect(rows.every((r) => r.tags.includes(tag))).toBe(true); });
  it("matches any selected tag", () => { expect(filterNews(traderNewsRows, { ...newsDefaults, tags: ["analyst", "halt"] }).map((r) => r.id)).toEqual(["n2", "n4"]); });
  it("filters only new", () => { expect(filterNews(traderNewsRows, { ...newsDefaults, onlyNew: true }).map((r) => r.id)).toEqual(["n1", "n2", "n4"]); });
  it("combines filters", () => { expect(filterNews(traderNewsRows, { ...newsDefaults, tickers: "NVDA", tags: ["earnings"], onlyNew: true, hours: "1" }).map((r) => r.id)).toEqual(["n1"]); });
  it("blank ticker input includes all", () => { expect(filterNews(traderNewsRows, { ...newsDefaults, tickers: "" })).toHaveLength(5); });
  it.each(["0", "169", "1.5", ""])("rejects invalid lookback %s", (hours) => { expect(validateNews({ ...newsDefaults, hours }).length).toBeGreaterThan(0); });
  it("rejects invalid tickers", () => { expect(validateNews({ ...newsDefaults, tickers: "AAPL,$bad" }).length).toBeGreaterThan(0); });
  it("has empty state input", () => { expect(filterNews(traderNewsRows, { ...newsDefaults, tickers: "ZZZZ" })).toEqual([]); });
});
it("loads demo data and watchlist acknowledgements without fetch", async () => {
  const spy = vi.spyOn(globalThis, "fetch");
  expect((await scannerService.loadDemo()).source).toBe("demo");
  expect((await researchService.loadDemoNews()).source).toBe("demo");
  expect(await watchlistService.previewAdd("NVDA")).toEqual({ symbol: "NVDA", source: "demo" });
  expect(spy).not.toHaveBeenCalled(); spy.mockRestore();
});
