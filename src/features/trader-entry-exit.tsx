import { useState, type ReactNode } from "react";
import { useMutation } from "@tanstack/react-query";
import { ShieldCheck } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { TraderLoading } from "@/features/trader-pages";
import { analysisService } from "@/services/analysis.service";
import { openingRange, validateEntry, validateExit, watchStatus } from "@/services/trader-analysis-demo";
import { setupTypes } from "@/types/trader";
import { getMarket, money as moneyFmt, sessionLabel } from "@/services/market";
import { barIntervals, stopMethods, type EntryInputs, type ExitInputs } from "@/types/trader-analysis";

const money = (n: number) => moneyFmt(n);
function Layout({ title, description, name, children }: { title: string; description: string; name: string; children: ReactNode }) {
  return <div className={`dt-page ${name}`} data-testid={name}><div className="dt-page-title-row"><div className="dt-page-title-copy"><div className="dt-eyebrow">ANALYSIS WORKSPACE</div><h1>{title}</h1><p>{description}</p></div><span className="dt-demo-label">ILLUSTRATIVE DEMO</span></div><div className="dt-demo-banner"><ShieldCheck size={20} /><div><strong>Demo data · long-side analysis only</strong><p>Fictional Dec 18, 2026 snapshot. No live monitoring, saved records, broker connection, or trade execution.</p></div></div><div className="dt-workspace-layout">{children}</div></div>;
}
function Panel({ title, children }: { title: string; children: ReactNode }) { return <section className="dt-panel"><div className="dt-panel-heading"><h2>{title}</h2></div>{children}</section>; }
function Field({ label, value, change, type = "text" }: { label: string; value: string; change: (value: string) => void; type?: string }) {
  const id = `analysis-${label.toLowerCase().replaceAll(" ", "-")}`;
  return <div className="dt-field"><label htmlFor={id}>{label}</label><Input className="dt-input" id={id} type={type} step={type === "number" ? "any" : undefined} value={value} onChange={(e) => change(e.target.value)} /></div>;
}
function Choice({ label, value, options, change }: { label: string; value: string; options: readonly string[]; change: (value: string) => void }) {
  const id = `analysis-${label.toLowerCase().replaceAll(" ", "-")}`;
  return <div className="dt-field"><label htmlFor={id}>{label}</label><Select value={value} onValueChange={change}><SelectTrigger id={id} className="dt-select"><SelectValue>{value}</SelectValue></SelectTrigger><SelectContent>{options.map((option) => <SelectItem key={option} value={option}>{option}</SelectItem>)}</SelectContent></Select></div>;
}
function Errors({ errors }: { errors: string[] }) { return errors.length ? <div className="analysis-validation" role="alert"><strong>Check your inputs</strong><ul>{errors.map((error) => <li key={error}>{error}</li>)}</ul></div> : null; }
function Empty({ title, text }: { title: string; text: string }) { return <div className="dt-empty-state"><h3>{title}</h3><p>{text}</p></div>; }
function Failure({ retry }: { retry: () => void }) { return <div className="dt-empty-state" role="alert"><h3>Demo analysis could not be loaded</h3><p>No live service was contacted. Try the demo again.</p><Button variant="outline" onClick={retry}>Retry demo analysis</Button></div>; }

export function TraderEntryPage({ inputs, onChange }: { inputs: EntryInputs; onChange: (f: EntryInputs) => void }) {
  const [revealed, setRevealed] = useState(0);
  const load = useMutation({ mutationFn: () => analysisService.loadEntry(inputs), onSuccess: () => setRevealed(0) });
  const errors = validateEntry(inputs);
  const set = (key: keyof EntryInputs, value: string) => onChange({ ...inputs, [key]: value });
  const bars = load.data?.data.bars ?? [];
  const latest = bars[revealed - 1];
  const status = bars.length ? watchStatus(bars, Number(inputs.trigger), revealed) : "waiting";
  return <Layout title="Entry analysis" description="Watch fictional candle closes against a long-side trigger, one bar at a time." name="trader-entry"><Panel title="Entry inputs"><form className="dt-filter-form" noValidate onSubmit={(e) => { e.preventDefault(); if (!errors.length) load.mutate(); }}>
    <Field label="Symbol" value={inputs.symbol} change={(v) => set("symbol", v)} />
    <Choice label="Setup" value={inputs.setup} options={setupTypes} change={(v) => set("setup", v)} />
    <Field label="Trigger level" type="number" value={inputs.trigger} change={(v) => set("trigger", v)} />
    <Choice label="Bar interval" value={inputs.interval} options={barIntervals} change={(v) => set("interval", v)} />
    <small>{getMarket() === "in" ? "NSE symbols, for example RELIANCE, TCS, HDFCBANK. Bars are IST session bars." : "Demo symbols: NVDA, AAPL, TSLA."} All setups use the same illustrative close-at-or-above-trigger rule.</small><Errors errors={errors} />
    <Button type="submit" className="dt-button dt-button-primary" disabled={!!errors.length || load.isPending}>{load.isPending ? "Loading entry demo…" : "Start demo watch"}</Button>
  </form></Panel><Panel title="Entry watch">
    {load.isPending ? <TraderLoading text="Loading entry demo…" /> : load.isError ? <Failure retry={() => load.mutate()} /> : !load.data ? <Empty title="No entry watch yet" text="Choose valid inputs and start a manual demo watch. Nothing runs in the background." /> : !bars.length ? <Empty title="No demo candles for this symbol" text="Use NVDA, AAPL, or TSLA to explore a fictional watch sequence." /> : <div className="analysis-results"><p>{load.data.data.symbol} · {inputs.setup} · {inputs.interval} · demo</p><p role="status">Status: <strong>{status}</strong></p><dl className="analysis-metrics"><div><dt>Latest candle close</dt><dd>{latest ? money(latest.close) : "Awaiting first bar"}</dd></div><div><dt>Distance to trigger</dt><dd>{latest ? `${money(Math.abs(Number(inputs.trigger) - latest.close))} ${latest.close < Number(inputs.trigger) ? "below" : latest.close > Number(inputs.trigger) ? "above" : "at"} trigger` : "—"}</dd></div></dl><p>Triggered on any close ≥ {money(Number(inputs.trigger))}; stays triggered thereafter. Expires after the final demo bar if never triggered.</p><div className="analysis-actions"><Button onClick={() => setRevealed((n) => Math.min(n + 1, bars.length))} disabled={revealed >= bars.length}>Next demo bar</Button><Button variant="outline" onClick={() => setRevealed(0)}>Reset watch</Button></div><h3>Bar-by-bar watch state</h3><p>{revealed}/{bars.length} bars revealed · manual playback, no timer</p><ol className="analysis-bars">{bars.slice(0, revealed).map((bar, index) => <li key={bar.time}><span>{bar.time}</span><strong>{money(bar.close)}</strong><span>{watchStatus(bars, Number(inputs.trigger), index + 1)}</span></li>)}</ol>{revealed === 0 && <p>No bars revealed yet. Select Next demo bar.</p>}</div>}
  </Panel></Layout>;
}
export function TraderExitPage({ inputs, onChange }: { inputs: ExitInputs; onChange: (f: ExitInputs) => void }) {
  const load = useMutation({ mutationFn: () => analysisService.buildExit(inputs) });
  const errors = validateExit(inputs);
  const set = (key: keyof ExitInputs, value: string) => onChange({ ...inputs, [key]: value });
  const plan = load.data?.data;
  return <Layout title="Exit planning" description="Calculate an illustrative long-side stop, risk per share, and target in R." name="trader-exit"><Panel title="Exit inputs"><form className="dt-filter-form" noValidate onSubmit={(e) => { e.preventDefault(); if (!errors.length) load.mutate(); }}>
    <Field label="Symbol" value={inputs.symbol ?? ""} change={(v) => set("symbol", v)} />
    <Field label="Entry price" type="number" value={inputs.entryPrice} change={(v) => set("entryPrice", v)} />
    <Choice label="Stop method" value={inputs.stopMethod} options={stopMethods} change={(v) => set("stopMethod", v)} />
    {inputs.stopMethod === "Custom" && <Field label="Custom stop" type="number" value={inputs.customStop} change={(v) => set("customStop", v)} />}
    <small>Fictional NVDA opening range: high {money(openingRange.high)}, low {money(openingRange.low)}. Midpoint = (high + low) ÷ 2. Custom stops are hypothetical.</small>
    <Field label="Target in R" type="number" value={inputs.targetR} change={(v) => set("targetR", v)} />
    <Field label="Flat-by time" type="time" value={inputs.flatBy} change={(v) => set("flatBy", v)} />
    <small>{sessionLabel()}. Flat-by is a planning note, not an automatic exit.</small><Errors errors={errors} /><Button className="dt-button dt-button-primary" type="submit" disabled={!!errors.length || load.isPending}>{load.isPending ? "Calculating demo plan…" : "Calculate demo plan"}</Button>
  </form></Panel><Panel title="Exit plan">{load.isPending ? <TraderLoading text="Calculating demo plan…" /> : load.isError ? <Failure retry={() => load.mutate()} /> : !plan ? <Empty title="No exit plan yet" text="Enter valid inputs and calculate a hypothetical plan. No position or order is created." /> : <div className="analysis-results"><span className="dt-demo-label">DEMO PLAN · NOT A RECOMMENDATION</span><dl className="analysis-metrics"><div><dt>Risk per share</dt><dd>{money(plan.riskPerShare)}</dd></div><div><dt>Stop price</dt><dd>{money(plan.stopPrice)}</dd></div><div><dt>Target price</dt><dd>{money(plan.targetPrice)}</dd></div><div><dt>Target multiple</dt><dd>{plan.targetR}R</dd></div></dl><h3>Plan summary</h3><p>Hypothetical long entry at {money(plan.entryPrice)}; {inputs.stopMethod.toLowerCase()} stop at {money(plan.stopPrice)}; target at {money(plan.targetPrice)} ({plan.targetR}R). Plan to be flat by {plan.flatBy} {getMarket() === "in" ? "IST" : "ET"}.</p><p>Risk per share = entry − stop. Target = entry + risk per share × R. Displayed prices round to cents; calculations use unrounded values. Fees, slippage, and gaps are not included.</p><p>No monitoring, automatic exits, or trade execution.</p></div>}</Panel></Layout>;
}