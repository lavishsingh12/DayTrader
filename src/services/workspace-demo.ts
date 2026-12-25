import { demoAsOf, traderScannerRows } from "./demo-trader";
import type { DataEnvelope } from "@/types/daytrader";

export const workspaceEnvelope = <T,>(data: T): DataEnvelope<T> => ({
  data,
  source: "demo",
  updatedAt: demoAsOf,
});

// ---------------------------------------------------------------------------
// Portfolio (paper / analysis only)
// ---------------------------------------------------------------------------

export interface DemoPortfolioPosition {
  id: string;
  symbol: string;
  company: string;
  quantity: number;
  avgPrice: number;
  currentPrice: number;
  notes: string;
}

export interface DemoPortfolioSnapshot {
  cash: number;
  positions: DemoPortfolioPosition[];
}

export interface PortfolioPositionMetrics extends DemoPortfolioPosition {
  costBasis: number;
  marketValue: number;
  pnlValue: number;
  pnlPercent: number;
  allocationPercent: number;
}

export interface PortfolioSummary {
  totalValue: number;
  investedValue: number;
  costBasis: number;
  cash: number;
  totalPnlValue: number;
  totalPnlPercent: number;
  positions: PortfolioPositionMetrics[];
  allocation: Array<{ label: string; value: number; percent: number; color: string }>;
}

const CHART_COLORS = [
  "var(--chart-1)",
  "var(--chart-2)",
  "var(--chart-3)",
  "var(--chart-4)",
  "var(--chart-5)",
] as const;

function quotePrice(symbol: string, fallback: number): number {
  return traderScannerRows.find((r) => r.symbol === symbol)?.price ?? fallback;
}

export function portfolioSamples(): DemoPortfolioSnapshot {
  return {
    cash: 14_250.0,
    positions: [
      {
        id: "pos-1",
        symbol: "NVDA",
        company: "NVIDIA Corporation",
        quantity: 80,
        avgPrice: 109.5,
        currentPrice: quotePrice("NVDA", 118.42),
        notes: "Demo breakout study position.",
      },
      {
        id: "pos-2",
        symbol: "AAPL",
        company: "Apple Inc.",
        quantity: 35,
        avgPrice: 206.8,
        currentPrice: quotePrice("AAPL", 213.07),
        notes: "Demo bull-flag sample.",
      },
      {
        id: "pos-3",
        symbol: "MSFT",
        company: "Microsoft Corporation",
        quantity: 16,
        avgPrice: 432.15,
        currentPrice: quotePrice("MSFT", 425.31),
        notes: "Demo MA20 reclaim watch.",
      },
      {
        id: "pos-4",
        symbol: "AMD",
        company: "Advanced Micro Devices",
        quantity: 30,
        avgPrice: 168.4,
        currentPrice: quotePrice("AMD", 163.78),
        notes: "Demo mean-reversion example.",
      },
      {
        id: "pos-5",
        symbol: "PLTR",
        company: "Palantir Technologies",
        quantity: 120,
        avgPrice: 21.85,
        currentPrice: quotePrice("PLTR", 24.62),
        notes: "Demo momentum example.",
      },
    ],
  };
}

export function computePortfolioSummary(snapshot: DemoPortfolioSnapshot): PortfolioSummary {
  const rawPositions = snapshot.positions.map((pos) => {
    const costBasis = pos.quantity * pos.avgPrice;
    const marketValue = pos.quantity * pos.currentPrice;
    const pnlValue = marketValue - costBasis;
    const pnlPercent = costBasis > 0 ? (pnlValue / costBasis) * 100 : 0;
    return { ...pos, costBasis, marketValue, pnlValue, pnlPercent };
  });

  const investedValue = rawPositions.reduce((sum, p) => sum + p.marketValue, 0);
  const costBasis = rawPositions.reduce((sum, p) => sum + p.costBasis, 0);
  const totalValue = investedValue + snapshot.cash;
  const totalPnlValue = investedValue - costBasis;
  const totalPnlPercent = costBasis > 0 ? (totalPnlValue / costBasis) * 100 : 0;

  const positions: PortfolioPositionMetrics[] = rawPositions.map((p) => ({
    ...p,
    allocationPercent: totalValue > 0 ? (p.marketValue / totalValue) * 100 : 0,
  }));

  const sortedByValue = positions.slice().sort((a, b) => b.marketValue - a.marketValue);
  const allocation: PortfolioSummary["allocation"] = sortedByValue.map((p, index) => ({
    label: p.symbol,
    value: p.marketValue,
    percent: p.allocationPercent,
    color: CHART_COLORS[index % CHART_COLORS.length] ?? "var(--chart-1)",
  }));

  if (snapshot.cash > 0 && totalValue > 0) {
    allocation.push({
      label: "Cash",
      value: snapshot.cash,
      percent: (snapshot.cash / totalValue) * 100,
      color: "var(--muted-foreground)",
    });
  }

  return {
    totalValue,
    investedValue,
    costBasis,
    cash: snapshot.cash,
    totalPnlValue,
    totalPnlPercent,
    positions,
    allocation,
  };
}

// ---------------------------------------------------------------------------
// Analysis history
// ---------------------------------------------------------------------------

export const historyTypes = ["Entry", "Exit", "Risk", "Time Machine", "Position Sizing"] as const;
export type HistoryType = (typeof historyTypes)[number];

export interface DemoHistoryRecord {
  id: string;
  symbol: string;
  type: HistoryType;
  date: string;
  verdict: string;
  tone: "positive" | "warning" | "negative" | "neutral";
  summary: string;
  metrics: Array<{ label: string; value: string }>;
  notes: string[];
}

export interface HistoryFilters {
  type: string;
  query: string;
}

export const historyFilterDefaults: HistoryFilters = {
  type: "all",
  query: "",
};

export function historySamples(): DemoHistoryRecord[] {
  return [
    {
      id: "hist-1",
      symbol: "NVDA",
      type: "Entry",
      date: "2026-12-18T20:15:00Z",
      verdict: "Triggered",
      tone: "positive",
      summary: "Fictional 5-minute opening-range close above $117.80 trigger level.",
      metrics: [
        { label: "Setup", value: "20-day high" },
        { label: "Trigger level", value: "$117.80" },
        { label: "Latest close", value: "$118.42" },
        { label: "Interval", value: "5m" },
      ],
      notes: [
        "Simulated bar-by-bar demo check only; no live market feed connected.",
        "Relative volume of 1.42× included as illustrative context.",
      ],
    },
    {
      id: "hist-2",
      symbol: "TSLA",
      type: "Risk",
      date: "2026-12-18T19:40:00Z",
      verdict: "BLOCK",
      tone: "negative",
      summary: "Proposed paper trade exceeded the illustrative max position % limit.",
      metrics: [
        { label: "Account size", value: "$25,000.00" },
        { label: "Position %", value: "31.2%" },
        { label: "Limit", value: "25.0%" },
        { label: "Reward:Risk", value: "2.10:1" },
      ],
      notes: [
        "Blocked by demo max position guard (31.2% > 25.0%).",
        "Paper analysis only; no order was created or blocked at a broker.",
      ],
    },
    {
      id: "hist-3",
      symbol: "AAPL",
      type: "Exit",
      date: "2026-12-18T18:20:00Z",
      verdict: "2.5R Plan",
      tone: "neutral",
      summary: "Long-side exit plan anchored to illustrative opening-range midpoint stop.",
      metrics: [
        { label: "Entry price", value: "$213.07" },
        { label: "Stop price", value: "$211.15" },
        { label: "Target price", value: "$217.87" },
        { label: "Risk / share", value: "$1.92" },
      ],
      notes: [
        "Flat-by time set to 15:45 ET as a planning note, not an automatic exit.",
        "Fees, slippage, and gaps are excluded from demo math.",
      ],
    },
    {
      id: "hist-4",
      symbol: "NVDA",
      type: "Time Machine",
      date: "2026-12-17T21:00:00Z",
      verdict: "Illustrative",
      tone: "neutral",
      summary: "Fixed 10,000-outcome fictional replay sample for opening-range breakout.",
      metrics: [
        { label: "Simulations", value: "10,000" },
        { label: "Target-first", value: "56%" },
        { label: "Stop-first", value: "32%" },
        { label: "Still-open", value: "12%" },
      ],
      notes: [
        "Sample counts are deliberately fixed fixtures, never predictions.",
        "Historical fires: 50 (28 hits, 16 misses, 6 unresolved).",
      ],
    },
    {
      id: "hist-5",
      symbol: "MSFT",
      type: "Position Sizing",
      date: "2026-12-17T16:50:00Z",
      verdict: "50 shares",
      tone: "positive",
      summary: "Whole-share sizing capped by $100 max loss budget on a $2.00 stop distance.",
      metrics: [
        { label: "Account size", value: "$25,000.00" },
        { label: "Max loss", value: "$100.00" },
        { label: "Position value", value: "$5,000.00" },
        { label: "Loss at stop", value: "$100.00" },
      ],
      notes: [
        "Calculated with hypothetical entry $100.00 and stop $98.00.",
        "Stops do not guarantee exact loss limits in live markets.",
      ],
    },
    {
      id: "hist-6",
      symbol: "AMD",
      type: "Risk",
      date: "2026-12-16T15:10:00Z",
      verdict: "PASS",
      tone: "positive",
      summary: "All 8 simplified paper risk guards passed inside the 09:30–15:30 ET window.",
      metrics: [
        { label: "Entry time", value: "10:15 ET" },
        { label: "Loss at stop", value: "$84.00" },
        { label: "Daily limit", value: "$300.00" },
        { label: "Reward:Risk", value: "2.40:1" },
      ],
      notes: [
        "PASS does not approve, queue, or execute any trade.",
        "PDT guard check was evaluated under the simplified demo rule.",
      ],
    },
    {
      id: "hist-7",
      symbol: "PLTR",
      type: "Entry",
      date: "2026-12-15T17:30:00Z",
      verdict: "Expired",
      tone: "warning",
      summary: "Demo watch reached final bar without closing at or above the trigger.",
      metrics: [
        { label: "Setup", value: "Opening-range breakout" },
        { label: "Trigger level", value: "$25.40" },
        { label: "Final close", value: "$24.62" },
        { label: "Interval", value: "15m" },
      ],
      notes: [
        "Manual bar playback demo; no background alert monitoring ran.",
      ],
    },
  ];
}

export function filterHistory(rows: DemoHistoryRecord[], filters: HistoryFilters): DemoHistoryRecord[] {
  const q = filters.query.trim().toLowerCase();
  return rows
    .filter((row) => {
      const typeMatch = filters.type === "all" || row.type === filters.type;
      const queryMatch =
        !q ||
        `${row.symbol} ${row.type} ${row.verdict} ${row.summary}`.toLowerCase().includes(q);
      return typeMatch && queryMatch;
    })
    .slice()
    .sort((a, b) => b.date.localeCompare(a.date));
}

// ---------------------------------------------------------------------------
// Settings (local / demo only)
// ---------------------------------------------------------------------------

export const supportedTimezones = [
  { value: "Asia/Kolkata", label: "India Time (IST · Asia/Kolkata)" },
  { value: "America/New_York", label: "Eastern Time (ET · America/New_York)" },
  { value: "America/Chicago", label: "Central Time (CT · America/Chicago)" },
  { value: "America/Denver", label: "Mountain Time (MT · America/Denver)" },
  { value: "America/Los_Angeles", label: "Pacific Time (PT · America/Los_Angeles)" },
  { value: "UTC", label: "Coordinated Universal Time (UTC)" },
] as const;

export interface DemoSettings {
  market?: string;
  apiBaseUrl: string;
  accountSize: string;
  maxLossPerTrade: string;
  dailyLossLimit: string;
  paperMode: boolean;
  timezone: string;
}

export interface SettingsFieldErrors {
  apiBaseUrl?: string;
  accountSize?: string;
  maxLossPerTrade?: string;
  dailyLossLimit?: string;
  timezone?: string;
}

export const settingsDefaults: DemoSettings = {
  market: "us",
  apiBaseUrl: "",
  accountSize: "25000",
  maxLossPerTrade: "100",
  dailyLossLimit: "300",
  paperMode: true,
  timezone: "America/New_York",
};

const isPositiveFinite = (value: string) => {
  if (!value.trim()) return false;
  const num = Number(value);
  return Number.isFinite(num) && num > 0 && num <= 1_000_000_000;
};

export function validateSettings(input: DemoSettings): SettingsFieldErrors {
  const errors: SettingsFieldErrors = {};
  const trimmedUrl = input.apiBaseUrl.trim();

  if (trimmedUrl) {
    if (/\s/.test(trimmedUrl)) {
      errors.apiBaseUrl = "API base URL must not contain spaces.";
    } else {
      try {
        const parsed = new URL(trimmedUrl);
        if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
          errors.apiBaseUrl = "Use an http:// or https:// URL.";
        } else if (parsed.username || parsed.password) {
          errors.apiBaseUrl = "Do not embed credentials in the API base URL.";
        }
      } catch {
        errors.apiBaseUrl = "Enter a valid URL (for example https://api.example.com) or leave blank for demo mode.";
      }
    }
  }

  const acctOk = isPositiveFinite(input.accountSize);
  const maxLossOk = isPositiveFinite(input.maxLossPerTrade);
  const dailyOk = isPositiveFinite(input.dailyLossLimit);

  if (!acctOk) {
    errors.accountSize = "Account size must be a positive number up to 1,000,000,000.";
  }
  if (!maxLossOk) {
    errors.maxLossPerTrade = "Max loss per trade must be a positive number.";
  }
  if (!dailyOk) {
    errors.dailyLossLimit = "Daily loss limit must be a positive number.";
  }

  const acct = Number(input.accountSize);
  const maxLoss = Number(input.maxLossPerTrade);
  const daily = Number(input.dailyLossLimit);

  if (acctOk && maxLossOk && maxLoss > acct) {
    errors.maxLossPerTrade = "Max loss per trade cannot exceed account size.";
  }
  if (acctOk && dailyOk && daily > acct) {
    errors.dailyLossLimit = "Daily loss limit cannot exceed account size.";
  } else if (maxLossOk && dailyOk && daily < maxLoss) {
    errors.dailyLossLimit = "Daily loss limit must be at least max loss per trade.";
  }

  if (!supportedTimezones.some((tz) => tz.value === input.timezone)) {
    errors.timezone = "Select a supported timezone.";
  }

  return errors;
}

let sessionDemoSettings: DemoSettings = { ...settingsDefaults };

export function getSessionDemoSettings(): DemoSettings {
  return { ...sessionDemoSettings };
}

export function setSessionDemoSettings(next: DemoSettings): DemoSettings {
  sessionDemoSettings = {
    ...next,
    apiBaseUrl: next.apiBaseUrl.trim().replace(/\/$/, ""),
  };
  return { ...sessionDemoSettings };
}
