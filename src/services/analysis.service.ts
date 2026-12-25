import type { BudgetResult, EntryAnalysisResult, ExitPlanResult, RiskCheckResult, TimeMachineResult } from "@/types/daytrader";
import { postJson, withDemoFallback } from "./api";
import type { DataEnvelope } from "@/types/daytrader";
import type { EntryInputs, ExitInputs, EntryDemo, ExitDemo } from "@/types/trader-analysis";
import { makeEntryDemo, makeExitDemo } from "./trader-analysis-demo";
import { getMarket } from "./market";

import { demoEnvelope, replayDemo, sizeDemo, riskDemo, ticketDemo, type ReplayInput, type SizeInput, type RiskInput, type TicketInput, type ReplayResult, type SizeResult, type RiskResult, type TicketResult } from "./paper-analysis";

export const analysisService = {
  loadDemoReplay: async (input: ReplayInput) => demoEnvelope(replayDemo(input)),
  calculateDemoSize: async (input: SizeInput) => demoEnvelope(sizeDemo(input)),
  checkDemoRisk: async (input: RiskInput) => demoEnvelope(riskDemo(input)),
  previewDemoTicket: async (input: TicketInput) => demoEnvelope(ticketDemo(input)),
  async loadDemoEntry(input: EntryInputs): Promise<DataEnvelope<EntryDemo>> {
    return { data: makeEntryDemo(input), source: "demo", updatedAt: "2026-12-18T21:00:00Z" };
  },
  async buildDemoExit(input: ExitInputs): Promise<DataEnvelope<ExitDemo>> {
    return { data: makeExitDemo(input), source: "demo", updatedAt: "2026-12-18T21:00:00Z" };
  },
  // Backend-first (real skill logic), labelled demo fallback when unreachable.
  loadReplay: (input: ReplayInput) =>
    withDemoFallback(() => postJson<DataEnvelope<ReplayResult | null>>("/api/timemachine/ui", { ...input, market: getMarket() }), () => analysisService.loadDemoReplay(input)),
  calculateSize: (input: SizeInput) =>
    withDemoFallback(
      () => postJson<DataEnvelope<SizeResult>>("/api/position-sizing/ui", { market: getMarket(), account: Number(input.account), maxLoss: Number(input.maxLoss), entry: Number(input.entry), stop: Number(input.stop) }),
      () => analysisService.calculateDemoSize(input)),
  checkRisk: (input: RiskInput) =>
    withDemoFallback(
      () => postJson<DataEnvelope<RiskResult>>("/api/risk/ui", { market: getMarket(), account: Number(input.account), maxLoss: Number(input.maxLoss), entry: Number(input.entry), stop: Number(input.stop), shares: Number(input.shares), target: Number(input.target), dailyLimit: Number(input.dailyLimit), dailyLoss: Number(input.dailyLoss), maxTrades: Number(input.maxTrades), trades: Number(input.trades), minRR: Number(input.minRR), windowStart: input.windowStart, windowEnd: input.windowEnd, time: input.time, maxPosition: Number(input.maxPosition), cash: Number(input.cash), pdt: input.pdt, dayTrades: Number(input.dayTrades) }),
      () => analysisService.checkDemoRisk(input)),
  previewTicket: (input: TicketInput) =>
    withDemoFallback(
      () => postJson<DataEnvelope<TicketResult>>("/api/order-ticket/preview-ui", { market: getMarket(), symbol: input.symbol, shares: Number(input.shares), price: Number(input.price), stop: Number(input.stop), target: Number(input.target) }),
      () => analysisService.previewDemoTicket(input)),
  loadEntry: (input: EntryInputs) =>
    withDemoFallback(
      () => postJson<DataEnvelope<EntryDemo>>("/api/entry/ui", { market: getMarket(), symbol: input.symbol, setup: input.setup, trigger: Number(input.trigger), interval: input.interval }),
      () => analysisService.loadDemoEntry(input)),
  buildExit: (input: ExitInputs) =>
    withDemoFallback(
      () => postJson<DataEnvelope<ExitDemo>>("/api/exit/ui", { market: getMarket(), symbol: input.symbol ?? "", entryPrice: Number(input.entryPrice), stopMethod: input.stopMethod, customStop: Number(input.customStop), targetR: Number(input.targetR), flatBy: input.flatBy }),
      () => analysisService.buildDemoExit(input)),
  entry: (input: { symbol: string; context: string }) => postJson<EntryAnalysisResult>("/api/entry/analyze", input),
  exit: (input: { symbol: string; shares: number | null; entryPrice: number | null }) => postJson<ExitPlanResult>("/api/exit/plan", input),
  timeMachine: (input: { symbol: string; setup: string; simulations: number }) => postJson<TimeMachineResult>("/api/timemachine/run", input),
  risk: (input: { symbol: string; entryPrice: number; stopLoss: number; shares: number }) => postJson<RiskCheckResult>("/api/risk/check", input),
  budget: (input: { balance: number; symbol: string; entryPrice: number; stopLoss: number; riskPercent: number }) => postJson<BudgetResult>("/api/budget/calculate", input),
};