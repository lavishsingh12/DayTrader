import { useEffect, useState, type FormEvent, type ReactNode } from "react";
import { Link, useNavigate, useRouterState } from "@tanstack/react-router";
import {
  Activity,
  BarChart3,
  Bell,
  Bookmark,
  BriefcaseBusiness,
  Calculator,
  ChevronLeft,
  ChevronRight,
  Clock3,
  FileClock,
  Landmark,
  LayoutDashboard,
  Menu,
  Newspaper,
  PanelLeftClose,
  PanelLeftOpen,
  Search,
  Settings2,
  ShieldCheck,
  Target,
  FileText,
  Github,
  Linkedin,
  Wallet,
  X,
  type LucideIcon,
} from "lucide-react";

import { Toaster } from "@/components/ui/sonner";
import { isApiConfigured } from "@/services/api";
import { useMarket } from "@/hooks/use-market";
import { marketLabel, type Market } from "@/services/market";
import { useQueryClient } from "@tanstack/react-query";

const navGroups = [
  {
    label: "WORKSPACE",
    items: [
      { label: "Overview", to: "/", icon: LayoutDashboard },
      { label: "Market scanner", to: "/scanner", icon: BarChart3 },
      { label: "Watchlist", to: "/watchlist", icon: Bookmark },
      { label: "News & events", to: "/news", icon: Newspaper },
    ],
  },
  {
    label: "ANALYSIS TOOLS",
    items: [
      { label: "Entry analysis", to: "/entry", icon: Target },
      { label: "Exit planning", to: "/exit", icon: Activity },
      { label: "Time Machine", to: "/time-machine", icon: Clock3 },
      { label: "Risk management", to: "/risk", icon: ShieldCheck },
      { label: "Position sizing", to: "/position-sizing", icon: Calculator },
      { label: "Order ticket", to: "/order-ticket", icon: FileText },
    ],
  },
  {
    label: "RESEARCH & RECORDS",
    items: [
      { label: "Portfolio", to: "/portfolio", icon: Wallet },
      { label: "Alerts", to: "/alerts", icon: Bell },
      { label: "Fundamentals", to: "/fundamentals", icon: BriefcaseBusiness },
      { label: "Congressional trades", to: "/congressional", icon: Landmark },
      { label: "Analysis history", to: "/history", icon: FileClock },
    ],
  },
] satisfies Array<{
  label: string;
  items: Array<{ label: string; to: string; icon: LucideIcon }>;
}>;

const allItems = navGroups.flatMap((group) => group.items);

export function AppShell({ children }: { children: ReactNode }) {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [market, setMarket] = useMarket();
  const switchMarket = (m: Market) => {
    if (m === market) return;
    setMarket(m);
    void queryClient.invalidateQueries();
  };
  const pathname = useRouterState({ select: (router) => router.location.pathname });
  const [collapsed, setCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [apiReady, setApiReady] = useState(false);
  const [query, setQuery] = useState("");

  useEffect(() => {
    const updateStatus = () => setApiReady(isApiConfigured());
    updateStatus();
    window.addEventListener("daytrader-api-config", updateStatus);
    return () => window.removeEventListener("daytrader-api-config", updateStatus);
  }, []);

  const page = [...allItems, { label: "Settings", to: "/settings", icon: Settings2 }].find((item) => item.to === pathname) ?? allItems[0];

  const submitSearch = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const normalized = query.trim().toUpperCase();
    if (!normalized) return;
    void navigate({ to: "/scanner", search: { q: normalized } });
    setMobileOpen(false);
  };

  return (
    <div className={`dt-app-shell${collapsed ? " is-collapsed" : ""}${mobileOpen ? " mobile-open" : ""}`}>
      {mobileOpen && <button className="dt-mobile-backdrop" aria-label="Close navigation" onClick={() => setMobileOpen(false)} />}
      <aside className="dt-sidebar" aria-label="Main navigation">
        <div className="dt-brand-row">
          <Link to="/" className="dt-brand" aria-label="DayTrader overview">
            <span className="dt-brand-mark" aria-hidden="true"><i /><i /><i /></span>
            <span className="dt-brand-copy"><strong>DayTrader</strong><small>ANALYSIS DESK</small></span>
          </Link>
          <button className="dt-icon-button dt-sidebar-close" aria-label="Close navigation" onClick={() => setMobileOpen(false)}><X size={17} /></button>
        </div>

        <div className="dt-workspace-picker">
          <span className="dt-workspace-avatar">A</span>
          <span className="dt-workspace-copy"><strong>Personal workspace</strong><small>{marketLabel(market)}</small></span>
          <ChevronRight className="dt-workspace-chevron" size={15} />
        </div>

        <nav className="dt-nav">
          {navGroups.map((group) => (
            <div className="dt-nav-group" key={group.label}>
              <div className="dt-nav-label">{group.label}</div>
              {group.items.map((item) => {
                const Icon = item.icon;
                const active = pathname === item.to;
                return (
                  <Link
                    key={item.to}
                    to={item.to}
                    onClick={() => setMobileOpen(false)}
                    className={`dt-nav-link${active ? " active" : ""}`}
                    aria-current={active ? "page" : undefined}
                    title={collapsed ? item.label : undefined}
                  >
                    <Icon size={17} strokeWidth={1.8} />
                    <span>{item.label}</span>
                    {item.label === "Alerts" && <span className="dt-nav-count">0</span>}
                  </Link>
                );
              })}
            </div>
          ))}
        </nav>

        <div className="dt-sidebar-bottom">
          <Link to="/settings" className={`dt-nav-link${pathname === "/settings" ? " active" : ""}`} aria-current={pathname === "/settings" ? "page" : undefined}>
            <Settings2 size={17} strokeWidth={1.8} /><span>Settings</span>
          </Link>
          <div className="dt-sidebar-status">
            <span className={`dt-status-dot${apiReady ? " connected" : ""}`} />
            <div><strong>{apiReady ? "API configured" : "Backend not connected"}</strong><small>{apiReady ? "Check connection in settings" : "Demo data only"}</small></div>
          </div>
          <div className="dt-sidebar-footnote">ANALYSIS ONLY <span>•</span> NO LIVE TRADING</div>
          <div className="dt-social-links">
            <a href="https://github.com/lavishsingh12/DayTrader" target="_blank" rel="noopener noreferrer" aria-label="DayTrader GitHub repository" title="GitHub repository"><Github size={16} strokeWidth={1.8} /><span>GitHub</span></a>
            <a href="https://www.linkedin.com/in/lavishsingh12" target="_blank" rel="noopener noreferrer" aria-label="Lavish Singh on LinkedIn" title="LinkedIn profile"><Linkedin size={16} strokeWidth={1.8} /><span>LinkedIn</span></a>
          </div>
        </div>
      </aside>

      <div className="dt-main-column">
        <header className="dt-topbar">
          <div className="dt-topbar-left">
            <button className="dt-icon-button dt-menu-button" aria-label="Open navigation" onClick={() => setMobileOpen(true)}><Menu size={19} /></button>
            <button className="dt-icon-button dt-collapse-button" aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"} onClick={() => setCollapsed((value) => !value)}>
              {collapsed ? <PanelLeftOpen size={18} /> : <PanelLeftClose size={18} />}
            </button>
            <div className="dt-page-breadcrumb"><span>DAYTRADER</span><ChevronRight size={13} /><strong>{page?.label ?? "Overview"}</strong></div>
          </div>
          <div className="dt-topbar-actions">
            <form className="dt-global-search" onSubmit={submitSearch} role="search">
              <Search size={16} aria-hidden="true" />
              <input aria-label="Search a stock symbol" value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search symbol…" />
              <kbd>⌘ K</kbd>
            </form>
            <div className="dt-market-switch" role="group" aria-label="Market">
              <button type="button" className={market === "us" ? "active" : ""} aria-pressed={market === "us"} onClick={() => switchMarket("us")}>US</button>
              <button type="button" className={market === "in" ? "active" : ""} aria-pressed={market === "in"} onClick={() => switchMarket("in")}>India</button>
            </div>
            <div className={`dt-connection-chip${apiReady ? " is-connected" : ""}`}>
              <span className="dt-status-dot" />
              {apiReady ? "API configured" : "Demo mode"}
            </div>
            <Link to="/settings" className="dt-avatar-button" aria-label="Open settings">A</Link>
          </div>
        </header>

        <main className="dt-main-content" id="main-content">{children}</main>
        <footer className="dt-footer"><span>© 2026 DayTrader</span><span className="dt-footer-social"><a href="https://github.com/lavishsingh12/DayTrader" target="_blank" rel="noopener noreferrer" aria-label="DayTrader GitHub repository" title="GitHub repository"><Github size={14} strokeWidth={1.8} /></a><a href="https://www.linkedin.com/in/lavishsingh12" target="_blank" rel="noopener noreferrer" aria-label="Lavish Singh on LinkedIn" title="LinkedIn profile"><Linkedin size={14} strokeWidth={1.8} /></a></span><span>Research tools for disciplined decision-making</span><span><span className="dt-status-dot" /> Analysis only · No order execution</span></footer>
      </div>
      <Toaster position="bottom-right" closeButton />
    </div>
  );
}