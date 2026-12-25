import { useState, type ReactNode } from "react";
import { Link } from "@tanstack/react-router";
import {
  queryOptions,
  useMutation,
  useQueryClient,
  useSuspenseQuery,
  type UseSuspenseQueryOptions,
} from "@tanstack/react-query";
import {
  CheckCircle2,
  Eye,
  FileClock,
  RefreshCw,
  RotateCcw,
  ShieldCheck,
  Trash2,
  Wallet,
  Wifi,
  WifiOff,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { TraderError, TraderLoading } from "@/features/trader-pages";
import { portfolioService } from "@/services/portfolio.service";
import { demoAsOf } from "@/services/demo-trader";
import {
  computePortfolioSummary,
  filterHistory,
  historyTypes,
  settingsDefaults,
  supportedTimezones,
  validateSettings,
  type DemoHistoryRecord,
  type DemoPortfolioSnapshot,
  type DemoSettings,
  type HistoryFilters,
  type SettingsFieldErrors,
} from "@/services/workspace-demo";
import type { DataEnvelope } from "@/types/daytrader";
import { formatMoney, currencySymbol, currencyCode, getMarket } from "@/services/market";

export const portfolioDemoQuery = queryOptions({
  queryKey: ["workspace-portfolio-demo"],
  queryFn: () => portfolioService.loadPortfolio(),
  staleTime: Infinity,
});

export const historyDemoQuery = queryOptions({
  queryKey: ["workspace-history-demo"],
  queryFn: () => portfolioService.loadHistory(),
  staleTime: Infinity,
});

export const settingsDemoQuery = queryOptions({
  queryKey: ["workspace-settings-demo"],
  queryFn: () => portfolioService.loadSettings(),
  staleTime: Infinity,
});

const usd = (n: number) => formatMoney(n);

const signedUsd = (n: number) => `${n > 0 ? "+" : n < 0 ? "−" : ""}${usd(Math.abs(n))}`;

const signedPct = (n: number) => `${n > 0 ? "+" : n < 0 ? "−" : ""}${Math.abs(n).toFixed(2)}%`;

const formatEt = (iso: string) =>
  new Date(iso).toLocaleString("en-US", {
    timeZone: getMarket() === "in" ? "Asia/Kolkata" : "America/New_York",
    month: "short",
    day: "numeric",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  });

function WorkspaceFrame<T>({
  eyebrow,
  title,
  description,
  bannerTitle,
  bannerDescription,
  options,
  children,
}: {
  eyebrow: string;
  title: string;
  description: string;
  bannerTitle: string;
  bannerDescription: string;
  options: UseSuspenseQueryOptions<DataEnvelope<T>, Error, DataEnvelope<T>, string[]>;
  children: (data: T, set: (next: T | ((prev: T) => T)) => void) => ReactNode;
}) {
  const { data } = useSuspenseQuery(options);
  const client = useQueryClient();
  const set = (next: T | ((prev: T) => T)) =>
    client.setQueryData<DataEnvelope<T>>(options.queryKey, (prev) => {
      const base = prev ?? data;
      return {
        ...base,
        data: typeof next === "function" ? (next as (prev: T) => T)(base.data) : next,
      };
    });

  const reload = useMutation({
    mutationFn: () => {
      if (!options.queryFn) throw new Error("Demo loader unavailable.");
      return client.fetchQuery({
        queryKey: options.queryKey,
        queryFn: options.queryFn,
        staleTime: 0,
      });
    },
  });

  return (
    <div className="dt-page ws-page">
      <div className="dt-page-title-row">
        <div className="dt-page-title-copy">
          <div className="dt-eyebrow">{eyebrow}</div>
          <h1>{title}</h1>
          <p>{description}</p>
        </div>
        <Button
          className="dt-button"
          variant="outline"
          disabled={reload.isPending}
          onClick={() => reload.mutate()}
        >
          <RefreshCw size={15} />
          Reload demo data
        </Button>
      </div>

      <div className="dt-demo-banner" role="status">
        <ShieldCheck size={20} />
        <div>
          <strong>{bannerTitle}</strong>
          <p>{bannerDescription}</p>
        </div>
        <span className="dt-demo-label">DEMO DATA</span>
      </div>

      {reload.isPending ? (
        <TraderLoading />
      ) : reload.isError ? (
        <TraderError retry={() => reload.mutate()} />
      ) : (
        children(data.data, set)
      )}

      <div className="dt-source-note">
        <ShieldCheck size={14} />
        Analysis only · Demo snapshot {formatEt(demoAsOf)} ET · No database, broker connection, or
        trade execution
      </div>
    </div>
  );
}

function Panel({
  title,
  note,
  action,
  children,
}: {
  title: string;
  note?: string;
  action?: ReactNode;
  children: ReactNode;
}) {
  return (
    <section className="dt-panel">
      <div className="dt-panel-heading">
        <div>
          <h2>{title}</h2>
          {note && <p>{note}</p>}
        </div>
        {action}
      </div>
      {children}
    </section>
  );
}

// ---------------------------------------------------------------------------
// 1. Portfolio Page (Paper / analysis only)
// ---------------------------------------------------------------------------

function AllocationChart({
  segments,
  totalValue,
}: {
  segments: Array<{ label: string; value: number; percent: number; color: string }>;
  totalValue: number;
}) {
  if (totalValue <= 0 || segments.length === 0) {
    return (
      <div className="dt-empty-state">
        <span className="dt-empty-icon">
          <Wallet size={20} />
        </span>
        <h3>No allocation to display</h3>
        <p>Add or reload demo positions and cash to view the allocation breakdown.</p>
      </div>
    );
  }

  const radius = 64;
  const circumference = 2 * Math.PI * radius;
  let offset = 0;

  return (
    <div className="ws-allocation">
      <div className="ws-donut-wrap">
        <svg
          viewBox="0 0 180 180"
          className="ws-donut"
          role="img"
          aria-label="Demo portfolio allocation chart"
        >
          <circle
            cx="90"
            cy="90"
            r={radius}
            fill="none"
            stroke="var(--muted)"
            strokeWidth="22"
          />
          {segments.map((seg) => {
            const dash = (seg.percent / 100) * circumference;
            const currentOffset = offset;
            offset += dash;
            return (
              <circle
                key={seg.label}
                cx="90"
                cy="90"
                r={radius}
                fill="none"
                stroke={seg.color}
                strokeWidth="22"
                strokeDasharray={`${dash} ${circumference}`}
                strokeDashoffset={-currentOffset}
                transform="rotate(-90 90 90)"
              />
            );
          })}
        </svg>
        <div className="ws-donut-center">
          <span>TOTAL</span>
          <strong>{usd(totalValue)}</strong>
        </div>
      </div>

      <ul className="ws-allocation-list" aria-label="Allocation breakdown">
        {segments.map((seg) => (
          <li key={seg.label}>
            <div className="ws-allocation-row">
              <span className="ws-allocation-label">
                <i style={{ backgroundColor: seg.color }} aria-hidden="true" />
                <strong>{seg.label}</strong>
              </span>
              <span className="dt-number">
                {usd(seg.value)} · {seg.percent.toFixed(1)}%
              </span>
            </div>
            <div className="ws-bar-track" aria-hidden="true">
              <div
                className="ws-bar-fill"
                style={{ width: `${Math.min(100, Math.max(0, seg.percent))}%`, backgroundColor: seg.color }}
              />
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
}

export function PortfolioPage() {
  return (
    <WorkspaceFrame
      eyebrow="RESEARCH & RECORDS"
      title="Portfolio"
      description="Review paper holdings, unrealized P&L, cash balance, and allocation without a brokerage account."
      bannerTitle="Illustrative paper portfolio · not live data"
      bannerDescription="Fictional Dec 18, 2026 positions and cash balance for analysis only. No broker is connected and no orders can be placed."
      options={portfolioDemoQuery}
    >
      {(snapshot, setSnapshot) => (
        <PortfolioBody snapshot={snapshot} setSnapshot={setSnapshot} />
      )}
    </WorkspaceFrame>
  );
}

function PortfolioBody({
  snapshot,
  setSnapshot,
}: {
  snapshot: DemoPortfolioSnapshot;
  setSnapshot: (next: DemoPortfolioSnapshot) => void;
}) {
  const summary = computePortfolioSummary(snapshot);
  const pnlNegative = summary.totalPnlValue < 0;

  return (
    <>
      <div className="dt-overview-stat-grid ws-summary-grid">
        <div className="dt-metric-tile">
          <div className="dt-metric-top">
            <span>TOTAL VALUE</span>
            <span>PAPER</span>
          </div>
          <div className="dt-metric-value dt-number">{usd(summary.totalValue)}</div>
          <div className="dt-metric-footer">Invested equity + demo cash</div>
        </div>

        <div className="dt-metric-tile">
          <div className="dt-metric-top">
            <span>TOTAL P&amp;L</span>
            <span>UNREALIZED</span>
          </div>
          <div className={`dt-metric-value dt-number${pnlNegative ? " negative" : " dt-change-text"}`}>
            {signedUsd(summary.totalPnlValue)}
          </div>
          <div className={`dt-metric-footer dt-number${pnlNegative ? " negative" : " dt-change-text"}`}>
            {signedPct(summary.totalPnlPercent)} vs cost basis {usd(summary.costBasis)}
          </div>
        </div>

        <div className="dt-metric-tile">
          <div className="dt-metric-top">
            <span>CASH</span>
            <span>DEMO</span>
          </div>
          <div className="dt-metric-value dt-number">{usd(summary.cash)}</div>
          <div className="dt-metric-footer">
            {summary.totalValue > 0
              ? `${((summary.cash / summary.totalValue) * 100).toFixed(1)}% of total value`
              : "No capital allocated"}
          </div>
        </div>

        <div className="dt-metric-tile">
          <div className="dt-metric-top">
            <span>INVESTED VALUE</span>
            <span>{summary.positions.length} POSITIONS</span>
          </div>
          <div className="dt-metric-value dt-number">{usd(summary.investedValue)}</div>
          <div className="dt-metric-footer">Fictional Dec 18, 2026 marks</div>
        </div>
      </div>

      <div className="ws-portfolio-grid">
        <Panel
          title="Positions"
          note="Paper/analysis view only — no buy or sell actions."
          action={
            summary.positions.length > 0 ? (
              <Button
                variant="ghost"
                className="dt-button"
                onClick={() => setSnapshot({ cash: snapshot.cash, positions: [] })}
              >
                <Trash2 size={14} />
                Clear demo positions
              </Button>
            ) : undefined
          }
        >
          {summary.positions.length > 0 ? (
            <div className="dt-table-wrap" role="region" aria-label="Portfolio positions" tabIndex={0}>
              <table className="dt-table">
                <thead>
                  <tr>
                    <th scope="col">Symbol</th>
                    <th scope="col">Quantity</th>
                    <th scope="col">Avg price</th>
                    <th scope="col">Current price</th>
                    <th scope="col">Market value</th>
                    <th scope="col">P&amp;L ({currencySymbol()})</th>
                    <th scope="col">P&amp;L (%)</th>
                  </tr>
                </thead>
                <tbody>
                  {summary.positions.map((pos) => {
                    const isNeg = pos.pnlValue < 0;
                    return (
                      <tr key={pos.id}>
                        <td>
                          <div className="dt-stock-cell">
                            <span className="dt-symbol-badge" aria-hidden="true">
                              {pos.symbol.slice(0, 1)}
                            </span>
                            <span>
                              <strong>{pos.symbol}</strong>
                              <small>{pos.company}</small>
                            </span>
                          </div>
                        </td>
                        <td className="dt-number">{pos.quantity}</td>
                        <td className="dt-number">{usd(pos.avgPrice)}</td>
                        <td className="dt-number">{usd(pos.currentPrice)}</td>
                        <td className="dt-number">{usd(pos.marketValue)}</td>
                        <td className={`dt-number${isNeg ? " negative" : " dt-change-text"}`}>
                          {signedUsd(pos.pnlValue)}
                        </td>
                        <td className={`dt-number${isNeg ? " negative" : " dt-change-text"}`}>
                          {signedPct(pos.pnlPercent)}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          ) : (
            <div className="dt-empty-state">
              <span className="dt-empty-icon">
                <Wallet size={22} />
              </span>
              <h3>No portfolio positions</h3>
              <p>
                No paper holdings are currently shown. Use Reload demo data to restore the
                illustrative sample positions.
              </p>
            </div>
          )}
          <div className="dt-panel-bottom">
            <span>Demo marks align with the Dec 18, 2026 scanner fixture.</span>
            <span>Not a brokerage account</span>
          </div>
        </Panel>

        <Panel title="Allocation chart" note="Share of total paper portfolio value, including cash.">
          <AllocationChart segments={summary.allocation} totalValue={summary.totalValue} />
        </Panel>
      </div>
    </>
  );
}

// ---------------------------------------------------------------------------
// 2. Analysis History Page
// ---------------------------------------------------------------------------

export function HistoryPage({
  filters,
  onChange,
}: {
  filters: HistoryFilters;
  onChange: (next: HistoryFilters) => void;
}) {
  return (
    <WorkspaceFrame
      eyebrow="RESEARCH & RECORDS"
      title="Analysis history"
      description="Inspect past entry, exit, risk, replay, and position-sizing demo analyses."
      bannerTitle="Illustrative analysis history · not live records"
      bannerDescription="Fictional saved results for exploring filters and detail views. Demo analyses are not persisted to any database."
      options={historyDemoQuery}
    >
      {(records, setRecords) => (
        <HistoryBody
          records={records}
          setRecords={setRecords}
          filters={filters}
          onChange={onChange}
        />
      )}
    </WorkspaceFrame>
  );
}

function HistoryBody({
  records,
  setRecords,
  filters,
  onChange,
}: {
  records: DemoHistoryRecord[];
  setRecords: (next: DemoHistoryRecord[]) => void;
  filters: HistoryFilters;
  onChange: (next: HistoryFilters) => void;
}) {
  const [selected, setSelected] = useState<DemoHistoryRecord | null>(null);
  const visible = filterHistory(records, filters);
  const hasFilters = filters.type !== "all" || filters.query.trim().length > 0;

  return (
    <>
      <Panel
        title="Saved demo analyses"
        note={`${visible.length} of ${records.length} fictional records shown`}
        action={
          records.length > 0 ? (
            <Button
              variant="ghost"
              className="dt-button"
              onClick={() => {
                setSelected(null);
                setRecords([]);
              }}
            >
              <Trash2 size={14} />
              Clear demo history
            </Button>
          ) : undefined
        }
      >
        <div className="ws-toolbar">
          <div className="dt-field">
            <label htmlFor="history-search">Search history</label>
            <Input
              id="history-search"
              className="dt-input"
              placeholder="Search symbol, verdict, or summary…"
              value={filters.query}
              onChange={(e) => onChange({ ...filters, query: e.target.value })}
            />
          </div>

          <div className="dt-field">
            <label htmlFor="history-type">Analysis type</label>
            <Select
              value={filters.type}
              onValueChange={(type) => onChange({ ...filters, type })}
            >
              <SelectTrigger id="history-type" className="dt-select">
                <SelectValue>
                  {filters.type === "all" ? "All types" : filters.type}
                </SelectValue>
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All types</SelectItem>
                {historyTypes.map((type) => (
                  <SelectItem key={type} value={type}>
                    {type}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          {hasFilters && (
            <Button
              variant="outline"
              className="dt-button"
              onClick={() => onChange({ type: "all", query: "" })}
            >
              Reset filters
            </Button>
          )}
        </div>

        {records.length === 0 ? (
          <div className="dt-empty-state">
            <span className="dt-empty-icon">
              <FileClock size={22} />
            </span>
            <h3>No saved analyses</h3>
            <p>
              Demo history is currently empty. Use Reload demo data to restore sample records.
            </p>
          </div>
        ) : visible.length === 0 ? (
          <div className="dt-empty-state">
            <span className="dt-empty-icon">
              <FileClock size={22} />
            </span>
            <h3>No analyses match these filters</h3>
            <p>Change the analysis type or clear the search text to see demo records.</p>
            <Button
              variant="outline"
              className="dt-button"
              onClick={() => onChange({ type: "all", query: "" })}
            >
              Clear filters
            </Button>
          </div>
        ) : (
          <div className="dt-table-wrap" role="region" aria-label="Analysis history table" tabIndex={0}>
            <table className="dt-table">
              <thead>
                <tr>
                  <th scope="col">Symbol</th>
                  <th scope="col">Type</th>
                  <th scope="col">Date ({getMarket() === "in" ? "IST" : "ET"})</th>
                  <th scope="col">Verdict / result</th>
                  <th scope="col">Details</th>
                </tr>
              </thead>
              <tbody>
                {visible.map((record) => (
                  <tr key={record.id}>
                    <td>
                      <div className="dt-stock-cell">
                        <span className="dt-symbol-badge" aria-hidden="true">
                          {record.symbol.slice(0, 1)}
                        </span>
                        <strong>{record.symbol}</strong>
                      </div>
                    </td>
                    <td>
                      <span className="dt-setup-label">{record.type}</span>
                    </td>
                    <td className="dt-number">{formatEt(record.date)}</td>
                    <td>
                      <span className={`ws-verdict ws-verdict-${record.tone}`}>
                        {record.verdict}
                      </span>
                    </td>
                    <td>
                      <Button
                        variant="outline"
                        className="ws-row-button"
                        aria-label={`View details for ${record.symbol} ${record.type}`}
                        onClick={() => setSelected(record)}
                      >
                        <Eye size={14} />
                        View details
                      </Button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        <div className="dt-panel-bottom">
          <span>Sorted newest first</span>
          <span>No backend persistence</span>
        </div>
      </Panel>

      <Dialog
        open={selected !== null}
        onOpenChange={(open) => {
          if (!open) setSelected(null);
        }}
      >
        <DialogContent className="ws-detail-dialog">
          {selected && (
            <>
              <DialogHeader>
                <DialogTitle>
                  {selected.symbol} · {selected.type}
                </DialogTitle>
                <DialogDescription>
                  {formatEt(selected.date)} ET · Illustrative demo record (not live analysis)
                </DialogDescription>
              </DialogHeader>

              <div className="ws-detail-body">
                <div className="ws-detail-head">
                  <span className={`ws-verdict ws-verdict-${selected.tone}`}>
                    {selected.verdict}
                  </span>
                  <span className="dt-demo-label">DEMO RECORD</span>
                </div>

                <p className="ws-detail-summary">{selected.summary}</p>

                <dl className="ws-detail-metrics">
                  {selected.metrics.map((metric) => (
                    <div key={metric.label}>
                      <dt>{metric.label}</dt>
                      <dd className="dt-number">{metric.value}</dd>
                    </div>
                  ))}
                </dl>

                <div className="ws-detail-notes">
                  <h3>Assumptions &amp; notes</h3>
                  <ul>
                    {selected.notes.map((note) => (
                      <li key={note}>{note}</li>
                    ))}
                  </ul>
                </div>
              </div>

              <DialogFooter>
                <Button variant="outline" onClick={() => setSelected(null)}>
                  Close
                </Button>
              </DialogFooter>
            </>
          )}
        </DialogContent>
      </Dialog>
    </>
  );
}

// ---------------------------------------------------------------------------
// 3. Settings Page (Demo / local only)
// ---------------------------------------------------------------------------

export function SettingsPage() {
  return (
    <WorkspaceFrame
      eyebrow="WORKSPACE"
      title="Settings"
      description="Configure local demo defaults, API URL validation, paper mode preference, and timezone."
      bannerTitle="Local preview settings · no backend call"
      bannerDescription="Saving updates in-memory demo state for this browser session only. No request is sent to any server and trade execution remains disabled."
      options={settingsDemoQuery}
    >
      {(saved, setSaved) => <SettingsBody saved={saved} setSaved={setSaved} />}
    </WorkspaceFrame>
  );
}

function FieldError({ id, message }: { id: string; message?: string | undefined }) {
  if (!message) return null;
  return (
    <p id={id} className="ws-field-error" role="alert">
      {message}
    </p>
  );
}

function SettingsBody({
  saved,
  setSaved,
}: {
  saved: DemoSettings;
  setSaved: (next: DemoSettings) => void;
}) {
  const [draft, setDraft] = useState<DemoSettings>(saved);
  const [submitted, setSubmitted] = useState(false);
  const [errors, setErrors] = useState<SettingsFieldErrors>({});
  const [feedback, setFeedback] = useState("");

  const saveMutation = useMutation({
    mutationFn: (next: DemoSettings) => portfolioService.saveSettings(next),
    onSuccess: (envelope) => {
      setSaved(envelope.data);
      setDraft(envelope.data);
      setErrors({});
      setSubmitted(false);
      setFeedback(
        envelope.data.apiBaseUrl
          ? "Settings saved locally for this session (no backend call made)."
          : "Settings saved locally in demo mode (no backend call made).",
      );
    },
    onError: (err) => {
      setFeedback(err instanceof Error ? err.message : "Could not save local settings.");
    },
  });

  const update = <K extends keyof DemoSettings>(key: K, value: DemoSettings[K]) => {
    const next = { ...draft, [key]: value };
    setDraft(next);
    setFeedback("");
    if (submitted) setErrors(validateSettings(next));
  };

  const handleSubmit = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setSubmitted(true);
    const nextErrors = validateSettings(draft);
    setErrors(nextErrors);
    setFeedback("");
    if (Object.values(nextErrors).some(Boolean)) return;
    saveMutation.mutate(draft);
  };

  const handleReset = () => {
    setDraft({ ...settingsDefaults });
    setErrors({});
    setSubmitted(false);
    setFeedback("Defaults restored in the form. Click Save settings to apply locally.");
  };

  const hasSavedUrl = saved.apiBaseUrl.length > 0;
  const timezoneLabel =
    supportedTimezones.find((tz) => tz.value === draft.timezone)?.label ?? draft.timezone;

  return (
    <div className="ws-settings-grid">
      <Panel
        title="Workspace preferences"
        note="All values stay in this browser session only."
      >
        <form className="dt-filter-form" noValidate onSubmit={handleSubmit}>
          <div className="dt-field">
            <label htmlFor="settings-api-url">API base URL</label>
            <Input
              id="settings-api-url"
              className="dt-input"
              type="url"
              placeholder="http://localhost:8000 (default)"
              value={draft.apiBaseUrl}
              aria-invalid={Boolean(errors.apiBaseUrl)}
              aria-describedby={errors.apiBaseUrl ? "settings-api-url-error" : "settings-api-url-hint"}
              onChange={(e) => update("apiBaseUrl", e.target.value)}
            />
            <small id="settings-api-url-hint">
              Leave blank to use the default backend at http://localhost:8000. Pages use the
              backend when reachable and clearly labelled demo data otherwise.
            </small>
            <FieldError id="settings-api-url-error" message={errors.apiBaseUrl} />
          </div>

          <div className="ws-settings-section-title">Account &amp; risk defaults</div>

          <div className="ws-settings-fields-row">
            <div className="dt-field">
              <label htmlFor="settings-account-size">Account size ({currencyCode()})</label>
              <Input
                id="settings-account-size"
                className="dt-input"
                type="number"
                step="any"
                value={draft.accountSize}
                aria-invalid={Boolean(errors.accountSize)}
                aria-describedby={errors.accountSize ? "settings-account-size-error" : undefined}
                onChange={(e) => update("accountSize", e.target.value)}
              />
              <FieldError id="settings-account-size-error" message={errors.accountSize} />
            </div>

            <div className="dt-field">
              <label htmlFor="settings-max-loss">Max loss per trade ({currencyCode()})</label>
              <Input
                id="settings-max-loss"
                className="dt-input"
                type="number"
                step="any"
                value={draft.maxLossPerTrade}
                aria-invalid={Boolean(errors.maxLossPerTrade)}
                aria-describedby={errors.maxLossPerTrade ? "settings-max-loss-error" : undefined}
                onChange={(e) => update("maxLossPerTrade", e.target.value)}
              />
              <FieldError id="settings-max-loss-error" message={errors.maxLossPerTrade} />
            </div>

            <div className="dt-field">
              <label htmlFor="settings-daily-limit">Daily loss limit ({currencyCode()})</label>
              <Input
                id="settings-daily-limit"
                className="dt-input"
                type="number"
                step="any"
                value={draft.dailyLossLimit}
                aria-invalid={Boolean(errors.dailyLossLimit)}
                aria-describedby={errors.dailyLossLimit ? "settings-daily-limit-error" : undefined}
                onChange={(e) => update("dailyLossLimit", e.target.value)}
              />
              <FieldError id="settings-daily-limit-error" message={errors.dailyLossLimit} />
            </div>
          </div>

          <div className="dt-field">
            <label htmlFor="settings-market">Market</label>
            <Select
              value={draft.market ?? getMarket()}
              onValueChange={(value) => update("market", value)}
            >
              <SelectTrigger id="settings-market" className="dt-select">
                <SelectValue>{(draft.market ?? getMarket()) === "in" ? "India (NSE · INR · IST)" : "US (NYSE/Nasdaq · USD · ET)"}</SelectValue>
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="us">US (NYSE/Nasdaq · USD · ET)</SelectItem>
                <SelectItem value="in">India (NSE · INR · IST)</SelectItem>
              </SelectContent>
            </Select>
            <small>Switches scanner universe, symbols, currency and session times. Fundamentals and congressional trades stay US-only.</small>
          </div>

          <div className="dt-field">
            <label htmlFor="settings-timezone">Display timezone</label>
            <Select
              value={draft.timezone}
              onValueChange={(value) => update("timezone", value)}
            >
              <SelectTrigger id="settings-timezone" className="dt-select">
                <SelectValue>{timezoneLabel}</SelectValue>
              </SelectTrigger>
              <SelectContent>
                {supportedTimezones.map((tz) => (
                  <SelectItem key={tz.value} value={tz.value}>
                    {tz.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <FieldError id="settings-timezone-error" message={errors.timezone} />
          </div>

          <div className="ws-toggle-row">
            <div>
              <label htmlFor="settings-paper-mode">Paper mode</label>
              <p>
                Marks analysis preferences as paper-only. Live trade execution is permanently
                disabled in this frontend preview regardless of toggle state.
              </p>
            </div>
            <Switch
              id="settings-paper-mode"
              checked={draft.paperMode}
              onCheckedChange={(checked) => update("paperMode", checked)}
            />
          </div>

          {submitted && Object.values(errors).some(Boolean) && (
            <div className="ws-validation-summary" role="alert">
              <strong>Please fix the highlighted settings before saving.</strong>
            </div>
          )}

          {feedback && (
            <div className="ws-save-feedback" role="status">
              <CheckCircle2 size={16} />
              <span>{feedback}</span>
            </div>
          )}

          {saveMutation.isError && !feedback && (
            <TraderError retry={() => saveMutation.mutate(draft)} />
          )}

          <div className="ws-form-actions">
            <Button
              type="submit"
              className="dt-button dt-button-primary"
              disabled={saveMutation.isPending}
            >
              {saveMutation.isPending ? "Saving locally…" : "Save settings"}
            </Button>
            <Button type="button" variant="outline" className="dt-button" onClick={handleReset}>
              <RotateCcw size={14} />
              Reset defaults
            </Button>
          </div>
        </form>
      </Panel>

      <div className="ws-stack">
        <Panel title="Data-source status" note="Live connectivity is not tested in this preview.">
          <div className="ws-status-card">
            <div className="ws-status-header">
              {hasSavedUrl ? <Wifi size={18} /> : <WifiOff size={18} />}
              <div>
                <strong>{hasSavedUrl ? "API URL configured (local only)" : "Demo mode active"}</strong>
                <p>
                  {hasSavedUrl
                    ? `Session URL set to ${saved.apiBaseUrl}. No backend request has been sent.`
                    : "All pages currently render clearly labelled fictional fixtures."}
                </p>
              </div>
            </div>

            <dl className="ws-status-list">
              <div>
                <dt>Active source</dt>
                <dd>{hasSavedUrl ? "Demo fixtures (URL saved locally)" : "Demo fixtures"}</dd>
              </div>
              <div>
                <dt>Backend health check</dt>
                <dd>Not run in preview</dd>
              </div>
              <div>
                <dt>Execution mode</dt>
                <dd>Disabled (analysis only)</dd>
              </div>
              <div>
                <dt>Preference flag</dt>
                <dd>{saved.paperMode ? "Paper mode on" : "Paper mode off (still analysis only)"}</dd>
              </div>
              <div>
                <dt>Timezone</dt>
                <dd>{saved.timezone}</dd>
              </div>
            </dl>
          </div>
        </Panel>

        <Panel title="Preview and safety">
          <div className="dt-filter-form">
            <p className="ws-copy">
              Market, scanner, portfolio, and analysis history records are labelled demo data, not
              live quotes or broker records. Edits stay in memory and reset on browser reload.
            </p>
            <p className="ws-copy">
              No database is enabled and this frontend never submits broker orders or executes
              trades.
            </p>
            <Link to="/order-ticket" className="dt-inline-link">
              View disabled paper order ticket →
            </Link>
          </div>
        </Panel>
      </div>
    </div>
  );
}
