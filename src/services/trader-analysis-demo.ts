import { setupTypes } from "@/types/trader";
import { getMarket, isValidSymbol } from "./market";
import { barIntervals, stopMethods, type EntryInputs, type ExitInputs, type EntryDemo, type ExitDemo, type WatchStatus } from "@/types/trader-analysis";

// Fixed fictional long-side scenarios, never live candles or recommendations.
export const openingRange = { high: 117.8, low: 114.9 };
const prices: Record<string, number[]> = { NVDA: [116.8, 117.4, 118.2, 117.9, 118.6], AAPL: [210.2, 210.8, 211.4, 211.1, 212.2], TSLA: [172.1, 173.2, 174.5, 175.6, 176.1] };
const positive = (v: string) => v.trim() !== "" && Number.isFinite(Number(v)) && Number(v) > 0;
export function validateEntry(f: EntryInputs): string[] {
  const errors: string[] = [];
  if (!isValidSymbol(f.symbol)) errors.push("Symbol must be a valid ticker.");
  if (!setupTypes.some((s) => s === f.setup)) errors.push("Select a supported setup.");
  if (!positive(f.trigger)) errors.push("Trigger level must be a positive number.");
  if (!barIntervals.some((i) => i === f.interval)) errors.push("Select a supported bar interval.");
  return errors;
}
export function makeEntryDemo(f: EntryInputs): EntryDemo {
  const errors = validateEntry(f); if (errors.length) throw new Error(errors.join(" "));
  const symbol = f.symbol.trim().toUpperCase();
  const interval = Number.parseInt(f.interval, 10);
  return { symbol, bars: (prices[symbol] ?? []).map((close, index) => {
    const minutes = 9 * 60 + 30 + interval * (index + 1);
    return { close, time: `${String(Math.floor(minutes / 60)).padStart(2, "0")}:${String(minutes % 60).padStart(2, "0")} ET` };
  }) };
}
export function watchStatus(bars: EntryDemo["bars"], trigger: number, revealed: number): WatchStatus {
  if (bars.slice(0, revealed).some((bar) => bar.close >= trigger)) return "triggered";
  return revealed >= bars.length ? "expired" : "waiting";
}
export function validateExit(f: ExitInputs): string[] {
  const errors: string[] = [];
  if (!positive(f.entryPrice)) errors.push("Entry price must be a positive number.");
  if (!stopMethods.some((m) => m === f.stopMethod)) errors.push("Select a supported stop method.");
  if (f.stopMethod === "Custom" && !positive(f.customStop)) errors.push("Custom stop must be a positive number.");
  if (!positive(f.targetR)) errors.push("Target in R must be a positive number.");
  const stop = f.stopMethod === "Custom" ? Number(f.customStop) : (openingRange.high + openingRange.low) / 2;
  if (positive(f.entryPrice) && Number.isFinite(stop) && stop >= Number(f.entryPrice)) errors.push("Stop price must be below entry price for this long-side demo.");
  const india = getMarket() === "in";
  const [open, close, tz] = india ? ["09:15", "15:30", "IST"] : ["09:30", "16:00", "ET"];
  if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(f.flatBy) || f.flatBy < open || f.flatBy > close) errors.push(`Flat-by time must be between ${open} and ${close} ${tz}.`);
  const risk = Number(f.entryPrice) - stop;
  if (positive(f.entryPrice) && positive(f.targetR) && (!Number.isFinite(risk) || !Number.isFinite(Number(f.entryPrice) + risk * Number(f.targetR)))) errors.push("Values are too large to calculate a finite plan.");
  return errors;
}
export function makeExitDemo(f: ExitInputs): ExitDemo {
  const errors = validateExit(f); if (errors.length) throw new Error(errors.join(" "));
  const entryPrice = Number(f.entryPrice);
  const stopPrice = f.stopMethod === "Custom" ? Number(f.customStop) : (openingRange.high + openingRange.low) / 2;
  const riskPerShare = entryPrice - stopPrice;
  return { entryPrice, stopPrice, riskPerShare, targetPrice: entryPrice + riskPerShare * Number(f.targetR), targetR: Number(f.targetR), flatBy: f.flatBy };
}