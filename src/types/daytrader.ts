export type DataSource = "demo" | "backend";

export interface DataEnvelope<T> {
  data: T;
  source: DataSource;
  updatedAt: string | null;
}

export interface MarketIndex {
  symbol: string;
  name: string;
  value: number;
  change: number;
  changePercent: number;
}

export interface WatchlistStock {
  symbol: string;
  company: string;
  price: number;
  changePercent: number;
  rsi: number;
  relativeVolume: number;
  setup: string;
  status: string;
}

export interface OverviewSnapshot {
  indices: MarketIndex[];
  totalWatchlist: number;
  activeSessions: number;
  portfolioValue: number | null;
  dailyPnl: number | null;
  riskStatus: string;
  updatedAt: string | null;
}

export interface ScannerRow extends WatchlistStock {
  volume: number;
  marketCap: number;
}

export interface ScannerFilters {
  query: string;
  setup: string;
  minPrice: number | null;
  maxPrice: number | null;
  minVolume: number | null;
  minChange: number | null;
  maxChange: number | null;
  minRsi: number | null;
  maxRsi: number | null;
}

export interface PortfolioPosition {
  id: string;
  symbol: string;
  shares: number;
  averageEntry: number;
  notes: string;
}

export interface PriceLevel {
  label: string;
  price: number;
}

export interface EntryAnalysisResult {
  symbol: string;
  currentPrice: number;
  detectedSetup: string | null;
  entryZone: string | null;
  observations: string[];
  confirmationConditions: string[];
  invalidatingConditions: string[];
  analyzedAt: string;
  status: string;
}

export interface ExitPlanResult {
  symbol: string;
  currentPrice: number;
  entryPrice: number | null;
  stopLoss: number | null;
  targets: PriceLevel[];
  riskReward: string | null;
  invalidationConditions: string[];
  positionStatus: string;
  considerations: string[];
}

export interface RiskCheckResult {
  verdict: "Approved" | "Warning" | "Rejected" | "Needs attention";
  checks: Array<{
    name: string;
    result: string;
    explanation: string;
    threshold: string | null;
    action: string | null;
  }>;
}

export interface TimeMachineResult {
  simulations: number;
  winLossDistribution: Array<{ label: string; count: number }>;
  averageReturn: number | null;
  maxDrawdown: number | null;
  assumptions: string[];
  dataCoverage: string | null;
  warnings: string[];
  equityCurve?: Array<{ time: string; value: number }>;
  drawdown?: Array<{ time: string; value: number }>;
}

export interface BudgetResult {
  shares: number;
  capitalRequired: number;
  maximumRisk: number;
  stopLossExposure: number;
  summary: string;
}

export interface NewsItem {
  headline: string;
  source: string;
  publishedAt: string;
  symbol: string;
  summary: string | null;
  url: string;
  type: "news" | "sec_filing";
}

export interface FundamentalReport {
  symbol: string;
  companyName: string;
  metrics: Array<{ name: string; value: string | number | null; period: string | null }>;
  filings: Array<{ form: string; filedAt: string; url: string }>;
}

export interface CongressionalDisclosure {
  memberName: string;
  symbol: string;
  transactionType: string;
  amountRange: string;
  transactionDate: string;
  filedAt: string;
  sourceUrl: string;
}

export interface AlertRecord {
  id: string;
  symbol: string;
  type: "Price" | "Stop-loss" | "Target" | "Flat by close";
  threshold: number | null;
  enabled: boolean;
  createdAt: string;
}