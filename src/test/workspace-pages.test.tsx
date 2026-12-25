import { Suspense, useState } from "react";
import { renderToString } from "react-dom/server";
import { hydrateRoot } from "react-dom/client";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  HistoryPage,
  PortfolioPage,
  SettingsPage,
  historyDemoQuery,
  portfolioDemoQuery,
  settingsDemoQuery,
} from "@/features/workspace-pages";
import { portfolioService } from "@/services/portfolio.service";
import { configureApiBaseUrl } from "@/services/api";
import {
  computePortfolioSummary,
  filterHistory,
  historyFilterDefaults,
  historySamples,
  portfolioSamples,
  setSessionDemoSettings,
  settingsDefaults,
  validateSettings,
} from "@/services/workspace-demo";

vi.mock("@tanstack/react-router", () => ({
  Link: ({ children }: { children: React.ReactNode }) => <span>{children}</span>,
}));

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  setSessionDemoSettings(settingsDefaults);
  configureApiBaseUrl("");
});

function Harness({ page }: { page: "portfolio" | "history" | "settings" }) {
  const [filters, setFilters] = useState(historyFilterDefaults);
  if (page === "portfolio") return <PortfolioPage />;
  if (page === "history") return <HistoryPage filters={filters} onChange={setFilters} />;
  return <SettingsPage />;
}

async function mount(page: "portfolio" | "history" | "settings") {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  await Promise.all([
    client.ensureQueryData(portfolioDemoQuery),
    client.ensureQueryData(historyDemoQuery),
    client.ensureQueryData(settingsDemoQuery),
  ]);
  render(
    <QueryClientProvider client={client}>
      <Suspense fallback={<p>Loading initial demo</p>}>
        <Harness page={page} />
      </Suspense>
    </QueryClientProvider>,
  );
  return client;
}

describe("workspace demo helpers", () => {
  it("computes portfolio value, P&L, and allocation percentages summing to 100", () => {
    const summary = computePortfolioSummary(portfolioSamples());
    expect(summary.totalValue).toBeCloseTo(summary.investedValue + summary.cash, 2);
    expect(summary.totalPnlValue).toBeCloseTo(summary.investedValue - summary.costBasis, 2);
    const totalAllocation = summary.allocation.reduce((sum, s) => sum + s.percent, 0);
    expect(totalAllocation).toBeCloseTo(100, 2);
  });

  it("filters history by type and search query", () => {
    const rows = historySamples();
    expect(filterHistory(rows, { type: "Risk", query: "" }).every((r) => r.type === "Risk")).toBe(
      true,
    );
    expect(filterHistory(rows, { type: "all", query: "PLTR" }).map((r) => r.symbol)).toEqual([
      "PLTR",
    ]);
    expect(filterHistory(rows, { type: "Exit", query: "NVDA" })).toEqual([]);
  });

  it("validates API URL and risk default constraints", () => {
    expect(validateSettings(settingsDefaults)).toEqual({});
    expect(validateSettings({ ...settingsDefaults, apiBaseUrl: "not-a-url" }).apiBaseUrl).toMatch(
      /valid URL/i,
    );
    expect(validateSettings({ ...settingsDefaults, apiBaseUrl: "ftp://example.com" }).apiBaseUrl).toMatch(
      /http/i,
    );
    expect(validateSettings({ ...settingsDefaults, apiBaseUrl: "https://user:pass@api.example.com" }).apiBaseUrl).toMatch(
      /credentials/i,
    );
    expect(
      validateSettings({ ...settingsDefaults, accountSize: "100", maxLossPerTrade: "200" })
        .maxLossPerTrade,
    ).toMatch(/cannot exceed/i);
    expect(
      validateSettings({ ...settingsDefaults, maxLossPerTrade: "200", dailyLossLimit: "150" })
        .dailyLossLimit,
    ).toMatch(/at least/i);
  });

  it("labels portfolio, history, and settings demo services without calling fetch", async () => {
    const fetchSpy = vi.spyOn(globalThis, "fetch");
    const [portfolio, history, settings] = await Promise.all([
      portfolioService.loadDemoPortfolio(),
      portfolioService.loadDemoHistory(),
      portfolioService.loadDemoSettings(),
    ]);
    expect(portfolio.source).toBe("demo");
    expect(history.source).toBe("demo");
    expect(settings.source).toBe("demo");
    expect(fetchSpy).not.toHaveBeenCalled();
  });
});

it.each(["portfolio", "history", "settings"] as const)(
  "shows loading, failure, and retry states for %s",
  async (page) => {
    await mount(page);
    let reject: (e: Error) => void = () => {};
    const fail = () =>
      new Promise<never>((_, r) => {
        reject = r;
      });
    if (page === "portfolio") vi.spyOn(portfolioService, "loadPortfolio").mockImplementationOnce(fail);
    if (page === "history") vi.spyOn(portfolioService, "loadHistory").mockImplementationOnce(fail);
    if (page === "settings") vi.spyOn(portfolioService, "loadSettings").mockImplementationOnce(fail);

    fireEvent.click(screen.getByRole("button", { name: "Reload demo data" }));
    expect(await screen.findByText("Loading demo data…")).toBeVisible();
    await act(async () => reject(new Error("fixture failed")));
    expect(await screen.findByText("Demo data could not be loaded")).toBeVisible();
    fireEvent.click(screen.getByRole("button", { name: "Retry demo load" }));
    expect(await screen.findByRole("button", { name: "Reload demo data" })).toBeEnabled();
  },
);

it.each(["portfolio", "history", "settings"] as const)(
  "hydrates %s without React warnings",
  async (page) => {
    const client = new QueryClient({
      defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
    });
    await Promise.all([
      client.ensureQueryData(portfolioDemoQuery),
      client.ensureQueryData(historyDemoQuery),
      client.ensureQueryData(settingsDemoQuery),
    ]);
    const tree = () => (
      <QueryClientProvider client={client}>
        <Suspense fallback={<p>Loading</p>}>
          <Harness page={page} />
        </Suspense>
      </QueryClientProvider>
    );
    const errors = vi.spyOn(console, "error").mockImplementation(() => {});
    const host = document.createElement("div");
    document.body.append(host);
    host.innerHTML = renderToString(tree());
    let root: ReturnType<typeof hydrateRoot> | undefined;
    await act(async () => {
      root = hydrateRoot(host, tree());
    });
    expect(errors).not.toHaveBeenCalled();
    await act(async () => root?.unmount());
    host.remove();
  },
);

it("renders portfolio summary cards, positions table, allocation chart, and empty state", async () => {
  await mount("portfolio");
  expect(screen.getByText("TOTAL VALUE")).toBeVisible();
  expect(screen.getByText("TOTAL P&L")).toBeVisible();
  expect(screen.getByText("CASH")).toBeVisible();
  const table = screen.getByRole("table");
  expect(table).toBeVisible();
  expect(screen.getByRole("img", { name: "Demo portfolio allocation chart" })).toBeVisible();
  expect(within(table).getByText("NVDA")).toBeVisible();
  expect(within(table).getByText("PLTR")).toBeVisible();

  fireEvent.click(screen.getByRole("button", { name: "Clear demo positions" }));
  expect(await screen.findByText("No portfolio positions")).toBeVisible();
});

it("filters analysis history, opens detail dialog, and shows empty states", async () => {
  await mount("history");
  expect(screen.getByRole("table")).toBeVisible();

  fireEvent.change(screen.getByLabelText("Search history"), { target: { value: "TSLA" } });
  expect(screen.getByText("TSLA")).toBeVisible();
  expect(screen.queryByText("AAPL")).not.toBeInTheDocument();

  fireEvent.click(screen.getByRole("button", { name: "View details for TSLA Risk" }));
  const dialog = await screen.findByRole("dialog");
  expect(within(dialog).getByText(/TSLA · Risk/)).toBeVisible();
  expect(within(dialog).getByText(/31\.2% > 25\.0%/)).toBeVisible();
  fireEvent.click(within(dialog).getAllByRole("button", { name: "Close" })[0]!);

  fireEvent.change(screen.getByLabelText("Search history"), { target: { value: "ZZZZ" } });
  expect(screen.getByText("No analyses match these filters")).toBeVisible();

  fireEvent.click(screen.getByRole("button", { name: "Clear demo history" }));
  expect(await screen.findByText("No saved analyses")).toBeVisible();
});

it("validates settings, saves with backend fallback, toggles paper mode, and resets defaults", async () => {
  const fetchSpy = vi.spyOn(globalThis, "fetch");
  await mount("settings");

  expect(screen.getByText("Demo mode active")).toBeVisible();

  fireEvent.change(screen.getByLabelText("API base URL"), { target: { value: "invalid-url" } });
  fireEvent.change(screen.getByLabelText("Max loss per trade (USD)"), { target: { value: "500" } });
  fireEvent.change(screen.getByLabelText("Daily loss limit (USD)"), { target: { value: "200" } });
  fireEvent.click(screen.getByRole("button", { name: "Save settings" }));

  expect(screen.getByText(/Enter a valid URL/i)).toBeVisible();
  expect(screen.getByText(/at least max loss per trade/i)).toBeVisible();

  fireEvent.change(screen.getByLabelText("API base URL"), {
    target: { value: "https://api.example.com" },
  });
  fireEvent.change(screen.getByLabelText("Daily loss limit (USD)"), { target: { value: "1000" } });
  fireEvent.click(screen.getByRole("switch", { name: "Paper mode" }));
  fireEvent.click(screen.getByRole("button", { name: "Save settings" }));

  expect(
    await screen.findByText("Settings saved locally for this session (no backend call made)."),
  ).toBeVisible();
  expect(screen.getByText("API URL configured (local only)")).toBeVisible();
  expect(screen.getByText("Paper mode off (still analysis only)")).toBeVisible();
  expect(fetchSpy).toHaveBeenCalled(); // backend save attempted; unreachable in tests

  fireEvent.click(screen.getByRole("button", { name: "Reset defaults" }));
  expect(
    screen.getByText("Defaults restored in the form. Click Save settings to apply locally."),
  ).toBeVisible();
});
