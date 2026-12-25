import type { DataEnvelope } from '@/types/daytrader';
import { setupTypes } from '@/types/trader';
import { currencySymbol, getMarket, isValidSymbol } from './market';
export interface ReplayInput { symbol: string; setup: string }
export interface ReplayResult { simulations: number; targetFirst: number; stopFirst: number; stillOpen: number; fires: number; hits: number; misses: number; open: number; verdict: string }
export interface SizeInput { account: string; maxLoss: string; entry: string; stop: string }
export interface SizeResult { shares: number; value: number; loss: number; entry: number; stop: number; target: number }
export interface RiskInput extends SizeInput { shares: string; target: string; dailyLimit: string; dailyLoss: string; maxTrades: string; trades: string; minRR: string; windowStart: string; windowEnd: string; time: string; maxPosition: string; cash: string; pdt: boolean; dayTrades: string }
export interface RiskResult { verdict: 'PASS' | 'BLOCK'; checks: { name: string; pass: boolean; reason: string }[] }
export interface TicketInput { symbol: string; shares: string; price: string; stop: string; target: string }
export interface TicketResult { summary: string; value: number; loss: number }
export const sizeDefaults: SizeInput = { account: '25000', maxLoss: '100', entry: '100', stop: '98' };
export const riskDefaults: RiskInput = { ...sizeDefaults, shares: '50', target: '104', dailyLimit: '300', dailyLoss: '0', maxTrades: '3', trades: '0', minRR: '2', windowStart: '09:30', windowEnd: '15:30', time: '10:00', maxPosition: '25', cash: '10000', pdt: true, dayTrades: '0' };
const positive = (v: string) => v.trim() !== '' && Number.isFinite(Number(v)) && Number(v) > 0 && Number(v) <= 1e9;
const nonnegative = (v: string) => v.trim() !== '' && Number.isFinite(Number(v)) && Number(v) >= 0 && Number(v) <= 1e9;
const ticker = (v: string) => isValidSymbol(v);
const time = (v: string) => /^([01]\d|2[0-3]):[0-5]\d$/.test(v);
export function validateReplay(f: ReplayInput) { return [...(!ticker(f.symbol) ? ['Enter a valid symbol.'] : []), ...(!setupTypes.some(s => s === f.setup) ? ['Select a supported setup.'] : [])]; }
export function validateSize(f: SizeInput) {
  const errors = Object.entries(f).filter(([,v]) => !positive(v)).map(([k]) => `${({ account: 'Account size', maxLoss: 'Max loss', entry: 'Entry price', stop: 'Stop price' } as Record<string,string>)[k] ?? k} must be positive and no greater than 1 billion.`);
  if (positive(f.entry) && positive(f.stop) && Number(f.stop) >= Number(f.entry)) errors.push('Stop price must be below entry for this long-side demo.');
  return errors;
}
export function validateRisk(f: RiskInput) {
  const errors = validateSize({ account:f.account, maxLoss:f.maxLoss, entry:f.entry, stop:f.stop });
  for (const [label,v] of [['Shares',f.shares],['Target price',f.target],['Daily loss limit',f.dailyLimit],['Max trades/day',f.maxTrades],['Min reward:risk',f.minRR],['Max position %',f.maxPosition]]) if (!positive(v ?? '')) errors.push(`${label} must be a positive number.`);
  for (const [label,v] of [['Daily loss so far',f.dailyLoss],['Trades today',f.trades],['Cash',f.cash],['Day trades in last 5 sessions',f.dayTrades]]) if (!nonnegative(v ?? '')) errors.push(`${label} must be a nonnegative number.`);
  for (const [label,v] of [['Shares',f.shares],['Max trades/day',f.maxTrades],['Trades today',f.trades],['Day trades in last 5 sessions',f.dayTrades]]) if (!Number.isInteger(Number(v))) errors.push(`${label} must be a whole number.`);
  if (Number(f.maxPosition) > 100) errors.push('Max position % cannot exceed 100.');
  if (positive(f.target) && Number(f.target) <= Number(f.entry)) errors.push('Target price must exceed entry.');
  const india = getMarket() === 'in';
  const [open, close, tz] = india ? ['09:15', '15:30', 'IST'] : ['09:30', '16:00', 'ET'];
  if (![f.windowStart,f.windowEnd,f.time].every(time) || f.windowStart < open || f.windowEnd > close || f.windowStart >= f.windowEnd) errors.push(`Use a valid entry window within ${open}–${close} ${tz} and a valid proposed time.`);
  return errors;
}
export function validateTicket(f: TicketInput) {
  const errors = validateSize({ account:'1', maxLoss:'1', entry:f.price, stop:f.stop });
  if (!ticker(f.symbol)) errors.push('Enter a valid symbol.');
  if (!positive(f.shares) || !Number.isInteger(Number(f.shares))) errors.push('Shares must be a positive whole number.');
  if (!positive(f.target) || Number(f.target) <= Number(f.price)) errors.push('Target price must exceed limit price.');
  return errors;
}
function requireValid(errors: string[]) { if (errors.length) throw new Error(errors.join(' ')); }
export function replayDemo(f: ReplayInput): ReplayResult | null {
  requireValid(validateReplay(f));
  const symbol = f.symbol.trim().toUpperCase();
  if (!['NVDA','AAPL'].includes(symbol)) return null;
  // Deliberately fixed fictional fixture: not a Monte Carlo engine or historical data feed.
  const targetFirst = symbol === 'NVDA' ? 56 : 48;
  return { simulations:10000, targetFirst, stopFirst:32, stillOpen:100-targetFirst-32, fires:50, hits:symbol === 'NVDA' ? 28 : 24, misses:16, open:symbol === 'NVDA' ? 6 : 10, verdict:'Illustrative sample only — no predictive verdict' };
}
export function sizeDemo(f: SizeInput): SizeResult {
  requireValid(validateSize(f));
  const entry = Number(f.entry), stop = Number(f.stop);
  const shares = Math.floor(Math.min(Number(f.maxLoss)/(entry-stop), Number(f.account)/entry));
  if (!Number.isSafeInteger(shares)) throw new Error('Inputs exceed safe share calculation limits.');
  return { shares, entry, stop, value:shares*entry, loss:shares*(entry-stop), target:entry+2*(entry-stop) };
}
export function riskDemo(f: RiskInput): RiskResult {
  requireValid(validateRisk(f));
  const loss = Number(f.shares)*(Number(f.entry)-Number(f.stop)), value = Number(f.shares)*Number(f.entry);
  const rr = (Number(f.target)-Number(f.entry))/(Number(f.entry)-Number(f.stop));
  const checks = [
    { name:'Max loss/trade', pass:loss <= Number(f.maxLoss), reason:`Proposed loss ${currencySymbol()}${loss.toFixed(2)}; limit ${currencySymbol()}${Number(f.maxLoss).toFixed(2)}.` },
    { name:'Daily loss limit', pass:Number(f.dailyLoss)+loss <= Number(f.dailyLimit), reason:`Loss so far plus proposed risk ${currencySymbol()}${(Number(f.dailyLoss)+loss).toFixed(2)}; limit ${currencySymbol()}${Number(f.dailyLimit).toFixed(2)}.` },
    { name:'Max trades/day', pass:Number(f.trades) < Number(f.maxTrades), reason:`${f.trades} trades used; maximum ${f.maxTrades}.` },
    { name:'Min reward:risk', pass:rr >= Number(f.minRR), reason:`Proposed ${rr.toFixed(2)}:1; minimum ${f.minRR}:1.` },
    { name:'Entry window', pass:f.time >= f.windowStart && f.time <= f.windowEnd, reason:`Proposed ${f.time} ${getMarket() === 'in' ? 'IST' : 'ET'}; allowed ${f.windowStart}–${f.windowEnd} ${getMarket() === 'in' ? 'IST' : 'ET'}.` },
    { name:'Max position %', pass:value/Number(f.account)*100 <= Number(f.maxPosition), reason:`Position ${(value/Number(f.account)*100).toFixed(2)}%; limit ${f.maxPosition}%.` },
    { name:'Cash', pass:value <= Number(f.cash), reason:`Position ${currencySymbol()}${value.toFixed(2)}; available ${currencySymbol()}${Number(f.cash).toFixed(2)}.` },
    { name:'PDT guard', pass:!f.pdt || Number(f.account) >= 25000 || Number(f.dayTrades) < 3, reason:f.pdt ? `Simplified demo guard: account $${Number(f.account).toFixed(2)}, ${f.dayTrades} day trades in last 5 sessions; blocks a fourth below $25,000.` : 'Demo PDT guard disabled; not a broker eligibility decision.' },
  ];
  return { checks, verdict:checks.every(c => c.pass) ? 'PASS' : 'BLOCK' };
}
export function ticketDemo(f: TicketInput): TicketResult {
  requireValid(validateTicket(f));
  return { summary:`Paper preview: buy ${f.shares} shares of ${f.symbol.trim().toUpperCase()} at a ${currencySymbol()}${Number(f.price).toFixed(2)} limit, with a ${currencySymbol()}${Number(f.stop).toFixed(2)} stop and ${currencySymbol()}${Number(f.target).toFixed(2)} target. Nothing will be submitted.`, value:Number(f.shares)*Number(f.price), loss:Number(f.shares)*(Number(f.price)-Number(f.stop)) };
}
export async function demoEnvelope<T>(data: T): Promise<DataEnvelope<T>> { return { data, source:'demo', updatedAt:'2026-12-18T21:00:00Z' }; }
