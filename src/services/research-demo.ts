import { demoWatchlist } from './demo-data';
import { traderScannerRows, demoAsOf } from './demo-trader';
import type { DataEnvelope, WatchlistStock } from '@/types/daytrader';
import { isValidSymbol } from './market';
export const envelope = <T,>(data: T): DataEnvelope<T> => ({ data, source: 'demo', updatedAt: demoAsOf });
export type DemoWatchStock = Omit<WatchlistStock, 'price' | 'changePercent'> & { price: number | null; changePercent: number | null; notes: string };
export const watchSamples = (): DemoWatchStock[] => demoWatchlist.map(s => ({ ...s, notes: s.symbol === 'NVDA' ? 'Watch volume confirmation; demo note.' : '' }));
export function validateSymbol(symbol: string) { return isValidSymbol(symbol); }
export function addWatchSymbol(rows: DemoWatchStock[], symbol: string): DemoWatchStock {
  if (!validateSymbol(symbol)) throw new Error('Enter a valid ticker, for example NVDA or BRK.B.');
  if (rows.some(r => r.symbol === symbol)) throw new Error(`${symbol} is already on your watchlist.`);
  const known = watchSamples().find(r => r.symbol === symbol);
  return known ?? { symbol, company: 'No demo quote available', price: null, changePercent: null, rsi: 0, relativeVolume: 0, setup: 'Not available', status: 'Demo only', notes: '' };
}
export const alertConditions = ['Price', 'Stop', 'Target', 'Opening bell', 'Flat by close'] as const;
export type AlertCondition = typeof alertConditions[number];
export interface DemoAlert { id: string; symbol: string; condition: AlertCondition; level: number | null; status: 'Active' | 'Paused' | 'Triggered' }
export interface AlertHistory { id: string; symbol: string; condition: AlertCondition; detail: string; time: string }
export interface AlertDemo { rules: DemoAlert[]; history: AlertHistory[] }
export const alertSamples = (): AlertDemo => ({ rules: [ { id: 'a1', symbol: 'NVDA', condition: 'Price', level: 118, status: 'Active' }, { id: 'a2', symbol: 'TSLA', condition: 'Stop', level: 170, status: 'Paused' } ], history: [{ id: 'h1', symbol: 'AAPL', condition: 'Target', detail: 'Fictional price 213.07 crossed demo target 212.00.', time: '2026-12-18T20:00:00Z' }] });
export function alertErrors(symbol: string, condition: string, level: string) {
  const errors: string[] = [];
  if (!validateSymbol(symbol)) errors.push('Enter a valid ticker symbol.');
  if (!alertConditions.some(c => c === condition)) errors.push('Choose a valid condition.');
  if (['Price', 'Stop', 'Target'].includes(condition) && (!level.trim() || !Number.isFinite(Number(level)) || Number(level) <= 0)) errors.push('Level must be a positive price.');
  return errors;
}
export function simulateAlerts(data: AlertDemo, event: string): AlertDemo {
  const history = [...data.history];
  const rules = data.rules.map(rule => {
    const quote = traderScannerRows.find(r => r.symbol === rule.symbol)?.price;
    const scheduled = rule.condition === 'Opening bell' || rule.condition === 'Flat by close';
    const fires = rule.status === 'Active' && (scheduled ? event === rule.condition : event === 'Price snapshot' && quote !== undefined && rule.level !== null && (rule.condition === 'Stop' ? quote <= rule.level : quote >= rule.level));
    if (!fires) return rule;
    history.unshift({ id: `${rule.id}-trigger`, symbol: rule.symbol, condition: rule.condition, detail: scheduled ? `Manual demo ${rule.condition.toLowerCase()} event.` : `Fictional price ${quote?.toFixed(2)} crossed ${rule.level?.toFixed(2)}.`, time: demoAsOf });
    return { ...rule, status: 'Triggered' as const };
  });
  return { rules, history };
}
export interface Quarter { quarter: string; revenue: number; revenueGrowth: number; eps: number; grossMargin: number; operatingMargin: number; summary: string; filing: string }
export interface FundamentalDemo { symbol: string; company: string; quarters: Quarter[] }
export const fundamentalSamples: FundamentalDemo[] = ['NVDA','AAPL','MSFT'].map((symbol, i) => ({ symbol, company: demoWatchlist.find(s => s.symbol === symbol)?.company ?? symbol, quarters: [3,2,1,0].map((q) => ({ quarter: `2026 Q${q + 1}`, revenue: 12000 + i * 4000 + q * 1500, revenueGrowth: 8 + q * 3 - i, eps: 1.2 + q * .3 + i * .2, grossMargin: 60 + q - i * 5, operatingMargin: 25 + q * 2 - i, summary: 'Illustrative earnings: revenue expanded with improved operating leverage. These values and commentary are fictional, not company-reported results.', filing: `https://www.sec.gov/edgar/search/#/q=${symbol}` })) }));
export interface DisclosureDemo { id: string; member: string; ticker: string; side: 'Buy' | 'Sell'; amount: string; transactionDate: string; disclosureDate: string; filing: string }
export const disclosureSamples: DisclosureDemo[] = [
  { id:'d1', member:'Alex Morgan (fictional)', ticker:'NVDA', side:'Buy', amount:'$15,001–$50,000', transactionDate:'2026-11-12', disclosureDate:'2026-12-02', filing:'https://disclosures-clerk.house.gov/FinancialDisclosure' },
  { id:'d2', member:'Jordan Lee (fictional)', ticker:'AAPL', side:'Sell', amount:'$1,001–$15,000', transactionDate:'2026-11-20', disclosureDate:'2026-12-08', filing:'https://disclosures-clerk.house.gov/FinancialDisclosure' },
  { id:'d3', member:'Alex Morgan (fictional)', ticker:'MSFT', side:'Buy', amount:'$50,001–$100,000', transactionDate:'2026-10-21', disclosureDate:'2026-11-10', filing:'https://disclosures-clerk.house.gov/FinancialDisclosure' },
];
export interface DisclosureFilters { member: string; ticker: string; side: string; from: string; to: string }
export const disclosureDefaults: DisclosureFilters = { member:'', ticker:'', side:'all', from:'', to:'' };
const validDate = (s: string) => /^\d{4}-\d{2}-\d{2}$/.test(s) && new Date(`${s}T00:00:00Z`).toISOString().slice(0,10) === s;
export function disclosureErrors(f: DisclosureFilters) {
  const errors: string[] = [];
  if (!['all','Buy','Sell'].includes(f.side)) errors.push('Choose Buy, Sell, or all transactions.');
  for (const date of [f.from,f.to]) { try { if (date && !validDate(date)) errors.push('Use a valid transaction date.'); } catch { errors.push('Use a valid transaction date.'); } }
  if (f.from && f.to && f.from > f.to) errors.push('From date must be on or before to date.');
  return errors;
}
export function filterDisclosures(rows: DisclosureDemo[], f: DisclosureFilters) { return rows.filter(r => r.member.toLowerCase().includes(f.member.trim().toLowerCase()) && r.ticker.includes(f.ticker.trim().toUpperCase()) && (f.side === 'all' || r.side === f.side) && (!f.from || r.transactionDate >= f.from) && (!f.to || r.transactionDate <= f.to)).sort((a,b) => b.disclosureDate.localeCompare(a.disclosureDate)); }
