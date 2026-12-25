import { useState } from "react";
import { renderToString } from "react-dom/server";
import { hydrateRoot } from "react-dom/client";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { TraderScannerPage, TraderNewsPage } from "@/features/trader-pages";
import { scannerDefaults, newsDefaults } from "@/types/trader";
import { traderScannerRows, traderNewsRows } from "@/services/demo-trader";
import { scannerService } from "@/services/scanner.service";
import { researchService } from "@/services/research.service";
import { watchlistService } from "@/services/watchlist.service";
afterEach(() => { cleanup(); vi.restoreAllMocks(); });
function Harness({ news = false }: { news?: boolean }) {
  const [scanner, setScanner] = useState(scannerDefaults);
  const [filters, setFilters] = useState(newsDefaults);
  return news ? <TraderNewsPage filters={filters} onChange={setFilters} initialRows={traderNewsRows} /> : <TraderScannerPage filters={scanner} onChange={setScanner} initialRows={traderScannerRows} />;
}
function mount(news = false) { render(<QueryClientProvider client={new QueryClient({ defaultOptions: { mutations: { retry: false } } })}><Harness news={news} /></QueryClientProvider>); }
it.each([false, true])("hydrates the demo page without warnings for news=%s", async (news) => {
  const consoleError = vi.spyOn(console, "error").mockImplementation(() => {});
  const recoverableErrors: unknown[] = [];
  const tree = () => <QueryClientProvider client={new QueryClient()}><Harness news={news} /></QueryClientProvider>;
  const container = document.createElement("div");
  container.innerHTML = renderToString(tree());
  document.body.appendChild(container);
  const serverHeading = screen.getByRole("heading", { name: news ? "News & events" : "Market scanner" });
  if (!news) {
    expect(screen.getByRole("combobox", { name: "Universe" })).toHaveTextContent("US stocks");
    expect(screen.getByRole("combobox", { name: "Setup type" })).toHaveTextContent("All setup types");
  }
  let root: ReturnType<typeof hydrateRoot> | undefined;
  try {
    await act(async () => { root = hydrateRoot(container, tree(), { onRecoverableError: (error) => recoverableErrors.push(error) }); });
    expect(recoverableErrors).toEqual([]);
    expect(consoleError).not.toHaveBeenCalled();
    expect(screen.getByRole("heading", { name: news ? "News & events" : "Market scanner" })).toBe(serverHeading);
    fireEvent.change(screen.getByLabelText(news ? "Watched tickers" : "Symbol or company"), { target: { value: "ZZZZ" } });
    expect(screen.getByText(news ? "No news matches these filters" : "No symbols match these filters")).toBeVisible();
  } finally {
    await act(async () => { root?.unmount(); });
    container.remove();
  }
});
it.each([false, true])("shows loading, error and successful retry for news=%s", async (news) => {
  let reject: (e: Error) => void = () => {};
  const failLoad = () => new Promise<never>((_resolve, fail) => { reject = fail; });
  if (news) vi.spyOn(researchService, "loadNews").mockImplementationOnce(failLoad);
  else vi.spyOn(scannerService, "load").mockImplementationOnce(failLoad);
  mount(news);
  fireEvent.click(screen.getByRole("button", { name: news ? "Refresh news" : "Run scan" }));
  expect(await screen.findByText(news ? "Loading news…" : "Running demo scan…", { selector: "p" })).toBeVisible();
  reject(new Error("demo failure"));
  expect(await screen.findByText("Demo data could not be loaded")).toBeVisible();
  fireEvent.click(screen.getByRole("button", { name: "Retry demo load" }));
  expect(await screen.findByText(news ? "Demo: NVIDIA announces an earnings update" : "NVDA", { exact: true })).toBeVisible();
});
it("shows scanner validation and empty results", () => {
  mount(); fireEvent.change(screen.getByLabelText("Min price", { exact: true }), { target: { value: "-1" } });
  expect(screen.getByRole("alert")).toHaveTextContent("Min price must be a non-negative number");
  expect(screen.getByRole("button", { name: "Run scan" })).toBeDisabled();
  fireEvent.change(screen.getByLabelText("Min price", { exact: true }), { target: { value: "99999" } });
  expect(screen.getByText("No symbols match these filters")).toBeVisible();
});
it("shows add feedback and prevents duplicates", async () => {
  mount(); fireEvent.click(screen.getByRole("button", { name: "Add NVDA to demo watchlist" }));
  expect(await screen.findByText(/NVDA added to this page's demo watchlist preview/)).toBeVisible();
  expect(screen.getByRole("button", { name: "Add NVDA to demo watchlist" })).toBeDisabled();
});
it("shows add failure and allows retry", async () => {
  vi.spyOn(watchlistService, "previewAdd").mockRejectedValueOnce(new Error("failed"));
  mount(); fireEvent.click(screen.getByRole("button", { name: "Add NVDA to demo watchlist" }));
  expect(await screen.findByRole("alert")).toHaveTextContent("Could not add the symbol");
  fireEvent.click(screen.getByRole("button", { name: "Add NVDA to demo watchlist" }));
  expect(await screen.findByText(/NVDA added to this page/)).toBeVisible();
});
it("shows news validation, combined filters and empty state", () => {
  mount(true); fireEvent.change(screen.getByLabelText("Lookback hours", { exact: true }), { target: { value: "0" } });
  expect(screen.getByRole("alert")).toHaveTextContent("Lookback hours must be a whole number from 1 to 168");
  fireEvent.change(screen.getByLabelText("Lookback hours", { exact: true }), { target: { value: "24" } });
  fireEvent.click(screen.getByRole("checkbox", { name: "deal" }));
  expect(screen.getByText("Demo: Tesla outlines a supplier agreement")).toBeVisible();
  fireEvent.click(screen.getByRole("switch", { name: "Only new" }));
  expect(screen.getByText("No news matches these filters")).toBeVisible();
});
