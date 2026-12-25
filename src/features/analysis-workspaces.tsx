import { Link } from "@tanstack/react-router";
import { FileText, ShieldCheck, WifiOff } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

export function workspaceHead(title: string, description: string) {
  return { meta: [
    { title: `${title} | DayTrader` },
    { name: "description", content: description },
    { property: "og:title", content: `${title} | DayTrader` },
    { property: "og:description", content: description },
    { property: "og:type", content: "website" },
    { name: "twitter:card", content: "summary" },
  ] };
}

type WorkspaceProps = {
  title: string;
  description: string;
  emptyTitle: string;
  emptyDescription: string;
  fields?: Array<{ label: string; type?: "text" | "number" | "date" }>;
  action?: string;
};

export function AnalysisWorkspace({ title, description, emptyTitle, emptyDescription, fields = [], action = "Load results" }: WorkspaceProps) {
  return <div className="dt-page">
    <div className="dt-page-title-row"><div className="dt-page-title-copy"><div className="dt-eyebrow">ANALYSIS WORKSPACE</div><h1>{title}</h1><p>{description}</p></div><span className="dt-demo-label">FRONTEND PREVIEW</span></div>
    <div className="dt-integration-notice" role="status"><WifiOff size={18} /><div><strong>Backend not connected</strong><p>No live data is loaded and no analysis request is sent.</p></div><Link to="/settings" className="dt-notice-link">Connection settings</Link></div>
    <div className="dt-workspace-layout">
      {fields.length > 0 && <section className="dt-panel"><div className="dt-panel-heading"><div><h2>Research inputs</h2><p>Explore the form; results require the separate FastAPI service.</p></div></div><div className="dt-filter-form">{fields.map((field, index) => <div className="dt-field" key={field.label}><label htmlFor={`research-input-${index}`}>{field.label}</label><Input id={`research-input-${index}`} type={field.type ?? "text"} className="dt-input" /></div>)}<Button disabled className="dt-button dt-button-primary">{action}</Button><small>Not connected · preview only</small></div></section>}
      <section className="dt-panel"><div className="dt-panel-heading"><div><h2>Results</h2><p>No connected records</p></div></div><div className="dt-empty-state"><span className="dt-empty-icon"><FileText size={22} /></span><h3>{emptyTitle}</h3><p>{emptyDescription}</p></div></section>
    </div>
    <div className="dt-source-note"><ShieldCheck size={14} />Analysis only · No live trade execution</div>
  </div>;
}

export { PaperOrderTicketPage as OrderTicketPage } from "./paper-workspaces";

export function SettingsPage() {
  return <div className="dt-page"><div className="dt-page-title-row"><div className="dt-page-title-copy"><div className="dt-eyebrow">WORKSPACE</div><h1>Settings</h1><p>Review data connections and the safety boundaries of this frontend preview.</p></div></div><section className="dt-panel"><div className="dt-panel-heading"><div><h2>FastAPI connection</h2><p>Backend not connected</p></div><span className="dt-demo-label">DEMO MODE</span></div><div className="dt-empty-state"><WifiOff size={24} /><h3>Separate backend required</h3><p>The typed API service layer is ready for your separately developed FastAPI service. Connection changes are disabled in this preview so no failing backend requests are sent.</p><Button disabled variant="outline">Connection unavailable in preview</Button></div></section><section className="dt-panel"><div className="dt-panel-heading"><h2>Preview and safety</h2></div><div className="dt-filter-form"><p>Market and scanner figures are labeled mock data, not live quotes. Watchlist edits are temporary and reset when the page is reopened.</p><p>Research modules show empty states until connected. No database is enabled and no broker orders or financial transactions are executed.</p><Link to="/order-ticket" className="dt-inline-link">View disabled paper order ticket</Link></div></section></div>;
}
