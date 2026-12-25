import { useState, type ReactNode } from "react";
import { queryOptions, useMutation } from "@tanstack/react-query";
import { LoaderCircle, RefreshCw, Search, ShieldCheck } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { scannerService } from "@/services/scanner.service";
import { researchService } from "@/services/research.service";
import { watchlistService } from "@/services/watchlist.service";
import { demoAsOf } from "@/services/demo-trader";
import { getMarket, money as moneyFmt, currencyCode, sessionLabel } from "@/services/market";
import { filterNews, filterScanner, validateNews, validateScanner } from "@/services/trader-filters";
import { newsTags, setupTypes, universes, type TraderNewsFilters, type TraderNewsItem, type TraderScannerFilters, type TraderScannerRow } from "@/types/trader";

export const scannerDemoQuery = queryOptions({ queryKey: ["trader-scanner-demo"], queryFn: () => scannerService.load(), staleTime: Infinity });
export const newsDemoQuery = queryOptions({ queryKey: ["trader-news-demo"], queryFn: () => researchService.loadNews(), staleTime: Infinity });
const money = (v: number) => moneyFmt(v);
const percent = (v: number) => `${v >= 0 ? "+" : ""}${v.toFixed(2)}%`;
function Panel({ title, note, children }: { title: string; note: string; children: ReactNode }) {
  return <section className="dt-panel"><div className="dt-panel-heading"><div><h2>{title}</h2><p>{note}</p></div></div>{children}</section>;
}
function Header({ title, description }: { title: string; description: string }) {
  return <><div className="dt-page-title-row"><div className="dt-page-title-copy"><div className="dt-eyebrow">RESEARCH WORKSPACE</div><h1>{title}</h1><p>{description}</p></div><span className="dt-demo-label">ILLUSTRATIVE DEMO</span></div><div className="dt-demo-banner"><ShieldCheck size={20} /><div><strong>Demo data · not live market information</strong><p>Fictional snapshot: Dec 18, 2026, 16:00 ET. No external requests, trade execution, or saved records.</p></div></div></>;
}
function TextField({ label, value, onChange, type = "text", hint, invalid }: { label: string; value: string; onChange: (v: string) => void; type?: string; hint?: string; invalid: boolean }) {
  const id = `trader-${label.toLowerCase().replaceAll(" ", "-")}`;
  return <div className="dt-field"><label htmlFor={id}>{label}</label><Input id={id} className="dt-input" type={type} value={value} onChange={(e) => onChange(e.target.value)} aria-invalid={invalid} aria-describedby={hint ? `${id}-hint` : undefined} />{hint && <small id={`${id}-hint`}>{hint}</small>}</div>;
}
function Choice({ label, value, options, onChange }: { label: string; value: string; options: readonly string[]; onChange: (v: string) => void }) {
  const id = `trader-${label.toLowerCase().replaceAll(" ", "-")}`;
  return <div className="dt-field"><label htmlFor={id}>{label}</label><Select value={value} onValueChange={onChange}><SelectTrigger id={id} className="dt-select"><SelectValue>{value === "all" ? "All setup types" : value}</SelectValue></SelectTrigger><SelectContent>{options.map((option) => <SelectItem key={option} value={option}>{option === "all" ? "All setup types" : option}</SelectItem>)}</SelectContent></Select></div>;
}
export function TraderLoading({ text = "Loading demo data…" }: { text?: string }) { return <div className="dt-empty-state" role="status"><LoaderCircle className="dt-spin" size={22} /><p>{text}</p></div>; }
export function TraderError({ retry }: { retry: () => void }) { return <div className="dt-empty-state" role="alert"><h3>Demo data could not be loaded</h3><p>Please retry. No live service is contacted.</p><Button variant="outline" onClick={retry}>Retry demo load</Button></div>; }
function Validation({ errors }: { errors: string[] }) { return errors.length ? <div className="trader-validation" role="alert"><strong>Check your filters</strong><ul>{errors.map((error) => <li key={error}>{error}</li>)}</ul></div> : null; }
function Empty({ title, description }: { title: string; description: string }) { return <div className="dt-empty-state"><Search size={22} /><h3>{title}</h3><p>{description}</p></div>; }

export function TraderScannerPage({ filters, onChange, initialRows }: { filters: TraderScannerFilters; onChange: (f: TraderScannerFilters) => void; initialRows: TraderScannerRow[] }) {
  const load = useMutation({ mutationFn: () => scannerService.load() });
  const [added, setAdded] = useState<string[]>([]);
  const [feedback, setFeedback] = useState("");
  const add = useMutation({ mutationFn: (symbol: string) => watchlistService.previewAdd(symbol), onSuccess: ({ symbol }) => { setAdded((prev) => [...prev, symbol]); setFeedback(`${symbol} added to this page's demo watchlist preview. Not saved; resets when you leave.`); }, onError: () => setFeedback("Could not add the symbol to the demo preview. Please retry.") });
  const errors = validateScanner(filters);
  const rows = filterScanner(load.data?.data ?? initialRows, filters);
  const set = (key: keyof TraderScannerFilters, value: string) => onChange({ ...filters, [key]: value });
  return <div className="dt-page trader-scanner" data-testid="trader-scanner"><Header title="Market scanner" description="Screen illustrative stock setups by universe, price, volume, and time. No live scan is performed." /><div className="dt-scanner-layout"><Panel title="Scanner filters" note="Filters apply to the fixed demo snapshot."><form noValidate className="dt-filter-form" onSubmit={(e) => { e.preventDefault(); if (!errors.length) load.mutate(); }}>
    <TextField label="Symbol or company" value={filters.q} onChange={(v) => set("q", v)} invalid={false} />
    <Choice label="Universe" value={filters.universe} options={universes} onChange={(v) => set("universe", v)} />
    <Choice label="Setup type" value={filters.setup} options={["all", ...setupTypes]} onChange={(v) => set("setup", v)} />
    <TextField label="Min price" value={filters.minPrice} onChange={(v) => set("minPrice", v)} invalid={errors.some((e) => e.startsWith("Min price"))} type="number" hint={`${currencyCode()} · blank means no minimum`} />
    <TextField label="Min volume" value={filters.minVolume} onChange={(v) => set("minVolume", v)} invalid={errors.some((e) => e.startsWith("Min volume"))} type="number" hint="Shares · whole numbers only" />
    <TextField label="Relative volume" value={filters.relativeVolume} onChange={(v) => set("relativeVolume", v)} invalid={errors.some((e) => e.startsWith("Relative volume"))} type="number" hint="Minimum multiple, for example 1.5×" />
    <TextField label="Scan time" value={filters.scanTime} onChange={(v) => set("scanTime", v)} invalid={errors.some((e) => e.startsWith("Scan time"))} type="time" hint={`${sessionLabel()}; only setups available by this time are shown.`} />
    <Validation errors={errors} /><Button type="submit" className="dt-button dt-button-primary" disabled={load.isPending || !!errors.length}><RefreshCw size={15} />{load.isPending ? "Running demo scan…" : "Run scan"}</Button>
  </form></Panel><Panel title="Scan results" note={`${rows.length} matching symbols · scores are illustrative, not recommendations`}>
    {load.isPending ? <TraderLoading text="Running demo scan…" /> : load.isError ? <TraderError retry={() => load.mutate()} /> : errors.length ? <Empty title="Correct the scanner filters" description="Valid filters are required to display results." /> : rows.length ? <div className="dt-table-wrap" role="region" aria-label="Scrollable scan results" tabIndex={0}><table className="dt-table"><thead><tr>{["Symbol", "Price", "% change", "OR high", "OR low", "Volume", "Setup", "Score", "Watchlist"].map((h) => <th key={h} scope="col">{h}</th>)}</tr></thead><tbody>{rows.map((r) => <tr key={r.symbol}><td><div className="dt-stock-cell"><span><strong>{r.symbol}</strong><small>{r.company}</small></span></div></td><td>{money(r.price)}</td><td className={`dt-change-text${r.changePercent < 0 ? " negative" : ""}`}>{percent(r.changePercent)}</td><td>{money(r.orHigh)}</td><td>{money(r.orLow)}</td><td>{r.volume.toLocaleString("en-US")}</td><td><span className="dt-setup-label">{r.setup}</span></td><td>{r.score}/100</td><td><Button variant="outline" className="trader-row-button" disabled={added.includes(r.symbol) || add.isPending} aria-label={`Add ${r.symbol} to demo watchlist`} onClick={() => add.mutate(r.symbol)}>{added.includes(r.symbol) ? "Added ✓" : add.isPending && add.variables === r.symbol ? "Adding…" : "Add to watchlist"}</Button></td></tr>)}</tbody></table></div> : <Empty title="No symbols match these filters" description="Widen the price or volume limits, select another setup, or choose a later scan time." />}
    <div className="dt-panel-bottom">OR = opening range · {getMarket() === "in" ? "09:15–09:30 IST · Nifty 50 universe" : "09:30–09:45 ET"}. No orders are placed.</div><p className="trader-feedback" role={add.isError ? "alert" : "status"}>{feedback}</p>
  </Panel></div><div className="dt-source-note">Watchlist actions are this-page-only demo previews, not saved watchlist changes.</div></div>;
}

export function TraderNewsPage({ filters, onChange, initialRows }: { filters: TraderNewsFilters; onChange: (f: TraderNewsFilters) => void; initialRows: TraderNewsItem[] }) {
  const load = useMutation({ mutationFn: () => researchService.loadNews() });
  const errors = validateNews(filters);
  const rows = filterNews(load.data?.data ?? initialRows, filters);
  return <div className="dt-page trader-news" data-testid="trader-news"><Header title="News & events" description="Filter fictional stock headlines, corporate events, and filing notices for your watched tickers." /><div className="dt-scanner-layout"><Panel title="News filters" note="Changes immediately filter the demo headlines."><form className="dt-filter-form" noValidate onSubmit={(e) => { e.preventDefault(); if (!errors.length) load.mutate(); }}>
    <TextField label="Watched tickers" value={filters.tickers} onChange={(tickers) => onChange({ ...filters, tickers })} invalid={errors.some((e) => e.startsWith("Use valid"))} hint="Comma or space separated; blank includes all demo tickers." />
    <TextField label="Lookback hours" type="number" value={filters.hours} onChange={(hours) => onChange({ ...filters, hours })} invalid={errors.some((e) => e.startsWith("Lookback"))} hint="1–168 hours before the fixed demo snapshot, not today's date." />
    <fieldset className="trader-tags"><legend>Tag filters</legend>{newsTags.map((tag) => <label key={tag}><input type="checkbox" checked={filters.tags.includes(tag)} onChange={(e) => onChange({ ...filters, tags: e.target.checked ? [...filters.tags, tag] : filters.tags.filter((t) => t !== tag) })} />{tag}</label>)}<small>Any selected tag matches; none selected includes all tags.</small></fieldset>
    <label className="trader-toggle"><input type="checkbox" role="switch" checked={filters.onlyNew} onChange={(e) => onChange({ ...filters, onlyNew: e.target.checked })} />Only new</label><small>New means marked new in the demo feed. Refreshing does not mark items as read.</small>
    <Validation errors={errors} /><Button type="submit" className="dt-button dt-button-primary" disabled={load.isPending || !!errors.length}><RefreshCw size={15} />{load.isPending ? "Loading news…" : "Refresh news"}</Button>
  </form></Panel><Panel title="News feed" note={`${rows.length} matching events · all headlines and sources are fictional`}>
    {load.isPending ? <TraderLoading text="Loading news…" /> : load.isError ? <TraderError retry={() => load.mutate()} /> : errors.length ? <Empty title="Correct the news filters" description="Valid tickers and lookback hours are required to display the feed." /> : rows.length ? <ul className="trader-news-list">{rows.map((r) => <li key={r.id}><article><div className="trader-news-copy"><h3>{r.headline}</h3><div className="trader-news-meta"><span>{r.source}</span><time dateTime={r.publishedAt}>{new Date(r.publishedAt).toLocaleString("en-US", { timeZone: "America/New_York", month: "short", day: "numeric", hour: "2-digit", minute: "2-digit", hour12: false })} ET</time>{r.isNew && <span className="dt-stage-chip">New</span>}</div><div className="trader-news-tags">{r.tags.map((tag) => <span className="dt-setup-label" key={tag}>{tag}</span>)}</div></div><div className="trader-news-ticker"><strong>{r.symbol}</strong><span className={`dt-change-text${r.changePercent < 0 ? " negative" : ""}`}>{percent(r.changePercent)}</span><small>Demo move</small></div></article></li>)}</ul> : <Empty title="No news matches these filters" description="Try more tickers, a longer lookback, fewer tags, or turn off Only new." />}
    <div className="dt-panel-bottom">Snapshot {demoAsOf} · ticker moves are fictional daily changes.</div>
  </Panel></div></div>;
}
