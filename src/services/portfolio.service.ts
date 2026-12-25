import { envelope, alertSamples, simulateAlerts, type AlertDemo } from './research-demo';
import {
  workspaceEnvelope,
  portfolioSamples,
  historySamples,
  getSessionDemoSettings,
  setSessionDemoSettings,
  validateSettings,
  type DemoSettings,
} from './workspace-demo';
import type { AlertRecord, DataEnvelope, PortfolioPosition } from "@/types/daytrader";
import { apiRequest, configureApiBaseUrl, postJson, withDemoFallback } from "./api";
import { getMarket, setMarket, type Market } from "./market";

export const portfolioService = {
  loadAlerts: () =>
    withDemoFallback(() => apiRequest<Awaited<ReturnType<typeof portfolioService.loadDemoAlerts>>>(`/api/alerts/ui?market=${getMarket()}`), () => portfolioService.loadDemoAlerts()),
  loadPortfolio: () =>
    withDemoFallback(() => apiRequest<Awaited<ReturnType<typeof portfolioService.loadDemoPortfolio>>>(`/api/portfolio/ui?market=${getMarket()}`), () => portfolioService.loadDemoPortfolio()),
  loadHistory: () =>
    withDemoFallback(
      async () => {
        const res = await apiRequest<Awaited<ReturnType<typeof portfolioService.loadDemoHistory>>>("/api/history/ui");
        if (!res.data.length) throw new Error("No backend history yet");
        return res;
      },
      () => portfolioService.loadDemoHistory()),
  loadSettings: () =>
    withDemoFallback(() => apiRequest<Awaited<ReturnType<typeof portfolioService.loadDemoSettings>>>("/api/settings/ui"), () => portfolioService.loadDemoSettings()),
  saveSettings: async (input: DemoSettings) => {
    if (input.market) setMarket(input.market as Market);
    const saved = await portfolioService.saveDemoSettings(input);
    try {
      await apiRequest("/api/settings/ui", { method: "PUT", body: JSON.stringify(input) });
    } catch {
      /* backend unreachable: session settings still apply, demo-labelled */
    }
    return saved;
  },
  loadDemoAlerts: async () => envelope(alertSamples()),
  simulateDemoAlerts: async (data: AlertDemo, event: string) => simulateAlerts(data, event),
  loadDemoPortfolio: async () => workspaceEnvelope(portfolioSamples()),
  loadDemoHistory: async () => workspaceEnvelope(historySamples()),
  loadDemoSettings: async () => workspaceEnvelope(getSessionDemoSettings()),
  saveDemoSettings: async (input: DemoSettings) => {
    const errors = validateSettings(input);
    const firstError = Object.values(errors).find(Boolean);
    if (firstError) throw new Error(firstError);
    const saved = setSessionDemoSettings(input);
    configureApiBaseUrl(saved.apiBaseUrl);
    return workspaceEnvelope(saved);
  },
  getPortfolio: () => apiRequest<DataEnvelope<PortfolioPosition[]>>(`/api/portfolio?market=${getMarket()}`),
  addPosition: (position: Omit<PortfolioPosition, "id">) => postJson<DataEnvelope<PortfolioPosition>>("/api/portfolio/positions", { ...position, market: getMarket() }),
  getAlerts: () => apiRequest<DataEnvelope<AlertRecord[]>>(`/api/alerts?market=${getMarket()}`),
  createAlert: (alert: Omit<AlertRecord, "id" | "createdAt">) => postJson<DataEnvelope<AlertRecord>>("/api/alerts", { ...alert, market: getMarket() }),
  updateAlert: (alert: AlertRecord) => apiRequest<DataEnvelope<AlertRecord>>(`/api/alerts/${alert.id}`, { method: "PUT", body: JSON.stringify(alert) }),
  deleteAlert: (id: string) => apiRequest<void>(`/api/alerts/${id}`, { method: "DELETE" }),
  getHistory: () => apiRequest<DataEnvelope<unknown[]>>("/api/history"),
};