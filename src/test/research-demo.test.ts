import { describe, expect, it, vi } from 'vitest';
import { addWatchSymbol, watchSamples, alertErrors, simulateAlerts, alertSamples, filterDisclosures, disclosureSamples, disclosureDefaults, disclosureErrors, type DemoAlert } from '@/services/research-demo';
import { watchlistService } from '@/services/watchlist.service';
import { researchService } from '@/services/research.service';
import { marketService } from '@/services/market.service';
import { portfolioService } from '@/services/portfolio.service';
it('rejects invalid and duplicate watchlist symbols and preserves known quotes', () => {
 expect(() => addWatchSymbol([], '!!!')).toThrow('valid ticker'); expect(() => addWatchSymbol(watchSamples(),'NVDA')).toThrow('already');
 expect(addWatchSymbol([], 'NVDA').price).toBe(118.42); expect(addWatchSymbol([], 'ZZZZ').price).toBeNull();
});
it('requires a positive level only for price-based alerts', () => {
 for(const c of ['Price','Stop','Target']) expect(alertErrors('NVDA',c,'0')).toContain('Level must be a positive price.');
 for(const c of ['Opening bell','Flat by close']) expect(alertErrors('NVDA',c,'')).toEqual([]);
 expect(alertErrors('!', 'Price','118')).toContain('Enter a valid ticker symbol.');
});
it.each([['Price',118,true],['Price',119,false],['Target',118,true],['Target',119,false],['Stop',119,true],['Stop',118,false]] as const)('evaluates %s crossing at level %s', (condition,level,fires) => {
 const rule: DemoAlert = { id:'t1', symbol:'NVDA',condition,level,status:'Active' };
 const result = simulateAlerts({rules:[rule],history:[]},'Price snapshot');
 expect(result.history.length).toBe(fires ? 1 : 0); expect(result.rules[0]?.status).toBe(fires ? 'Triggered' : 'Active');
 expect(simulateAlerts(result,'Price snapshot').history).toEqual(result.history);
});
it.each(['Opening bell','Flat by close'] as const)('only manually triggers %s when the matching event is selected', condition => {
 const data = { rules:[{id:'t1',symbol:'NVDA',condition,level:null,status:'Active' as const}],history:[] };
 expect(simulateAlerts(data,'Price snapshot').history).toHaveLength(0);
 expect(simulateAlerts(data,condition).history).toHaveLength(1);
});
it('does not fire paused rules or unknown quotes', () => {
 const data = alertSamples(); data.rules = [{ id:'p',symbol:'NVDA',condition:'Price',level:1,status:'Paused' },{id:'u',symbol:'ZZZZ',condition:'Stop',level:999,status:'Active'}];
 expect(simulateAlerts(data,'Price snapshot').history).toEqual(data.history);
});
describe('disclosure filters', () => {
 it.each([['member','jordan','d2'],['ticker','nvda','d1'],['side','Sell','d2'],['from','2026-11-15','d2'],['to','2026-10-31','d3']] as const)('filters %s', (key,value,id) => expect(filterDisclosures(disclosureSamples,{...disclosureDefaults,[key]:value}).map(r => r.id)).toEqual([id]));
 it('combines filters and returns empty matches', () => expect(filterDisclosures(disclosureSamples,{...disclosureDefaults,member:'alex',side:'Sell'})).toEqual([]));
 it('validates range and real dates', () => {expect(disclosureErrors({...disclosureDefaults,from:'2026-12-01',to:'2026-11-01'})).toContain('From date must be on or before to date.');expect(disclosureErrors({...disclosureDefaults,from:'2026-02-30'})).toContain('Use a valid transaction date.');});
});
it('labels all five service results as demo and never contacts a backend', async () => {
 const fetch = vi.spyOn(globalThis,'fetch');
 try { for(const result of await Promise.all([watchlistService.loadDemo(),marketService.loadDemoOverview(),researchService.loadDemoFundamentals(),researchService.loadDemoDisclosures(),portfolioService.loadDemoAlerts()])) expect(result.source).toBe('demo'); expect(fetch).not.toHaveBeenCalled(); }
 finally {fetch.mockRestore();}
});
