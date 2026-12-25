export interface EntryInputs { symbol: string; setup: string; trigger: string; interval: string }
export interface ExitInputs { symbol?: string; entryPrice: string; stopMethod: string; customStop: string; targetR: string; flatBy: string }
export interface DemoBar { time: string; close: number }
export interface EntryDemo { symbol: string; bars: DemoBar[] }
export type WatchStatus = "waiting" | "triggered" | "expired";
export interface ExitDemo { entryPrice: number; stopPrice: number; targetPrice: number; riskPerShare: number; targetR: number; flatBy: string }
export const entryDefaults: EntryInputs = { symbol: "NVDA", setup: "Opening-range breakout", trigger: "118", interval: "5 min" };
export const exitDefaults: ExitInputs = { symbol: "NVDA", entryPrice: "118", stopMethod: "Opening-range midpoint", customStop: "115", targetR: "2", flatBy: "15:55" };
export const barIntervals = ["1 min", "5 min", "15 min"] as const;
export const stopMethods = ["Opening-range midpoint", "Custom"] as const;