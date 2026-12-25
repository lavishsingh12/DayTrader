import { Suspense, useState } from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { OverviewPage, WatchlistPage, AlertsPage, FundamentalsPage, CongressionalPage, overviewDemoQuery, watchDemoQuery, alertsDemoQuery, fundamentalsDemoQuery, disclosuresDemoQuery } from '@/features/research-workspaces';
import { marketService } from '@/services/market.service';
import { watchlistService } from '@/services/watchlist.service';
import { portfolioService } from '@/services/portfolio.service';
import { researchService } from '@/services/research.service';
import { disclosureDefaults } from '@/services/research-demo';
vi.mock('@tanstack/react-router', () => ({ Link: ({ children }: {children: React.ReactNode}) => <span>{children}</span> }));
afterEach(() => { cleanup(); vi.restoreAllMocks(); });
function Harness({page}: {page:string}) {const [q,setQ] = useState('');const [symbol,setSymbol] = useState('NVDA');const [quarters,setQuarters] = useState('4');const [filters,setFilters] = useState(disclosureDefaults);return page==='watch' ? <WatchlistPage query={q} onQueryChange={setQ}/> : page==='alerts' ? <AlertsPage/> : page==='fundamentals' ? <FundamentalsPage symbol={symbol} quarters={quarters} onChange={(s,q) => {setSymbol(s);setQuarters(q);}}/> : page==='congress' ? <CongressionalPage filters={filters} onChange={setFilters}/> : <OverviewPage/>;}
async function mount(page: string) {const client = new QueryClient({ defaultOptions:{queries:{retry:false},mutations:{retry:false}} });await Promise.all([client.ensureQueryData(overviewDemoQuery),client.ensureQueryData(watchDemoQuery),client.ensureQueryData(alertsDemoQuery),client.ensureQueryData(fundamentalsDemoQuery),client.ensureQueryData(disclosuresDemoQuery)]);render(<QueryClientProvider client={client}><Suspense fallback={<p>Loading initial demo</p>}><Harness page={page}/></Suspense></QueryClientProvider>);return client;}
it.each(['overview','watch','alerts','fundamentals','congress'])('shows loading, failure, retry for %s', async page => {
 await mount(page);let reject: (e:Error) => void = () => {};const fail = () => new Promise<never>((_,r) => { reject=r; });
 if(page==='overview') vi.spyOn(marketService,'loadOverview').mockImplementationOnce(fail);
 if(page==='watch') vi.spyOn(watchlistService,'load').mockImplementationOnce(fail);
 if(page==='alerts') vi.spyOn(portfolioService,'loadAlerts').mockImplementationOnce(fail);
 if(page==='fundamentals') vi.spyOn(researchService,'loadFundamentals').mockImplementationOnce(fail);
 if(page==='congress') vi.spyOn(researchService,'loadDisclosures').mockImplementationOnce(fail);
 fireEvent.click(screen.getByRole('button',{name:'Reload demo data'}));expect(await screen.findByText('Loading demo data…')).toBeVisible();
 await act(async () => reject(new Error('fixture failed')));expect(await screen.findByText('Demo data could not be loaded')).toBeVisible();fireEvent.click(screen.getByRole('button',{name:'Retry demo load'}));expect(await screen.findByRole('button',{name:'Reload demo data'})).toBeEnabled();
});
it('adds/removes demo symbols, saves notes, and shows empty and invalid states', async () => {
 const client=await mount('watch');fireEvent.change(screen.getByLabelText('Stock symbol to add'),{target:{value:'!!!'}});fireEvent.click(screen.getByRole('button',{name:'Add symbol'}));expect(await screen.findByRole('alert')).toHaveTextContent('valid ticker');
 fireEvent.change(screen.getByLabelText('Stock symbol to add'),{target:{value:'ZZZZ'}});fireEvent.click(screen.getByRole('button',{name:'Add symbol'}));expect(await screen.findByText('ZZZZ added to the temporary demo watchlist.')).toBeVisible();
 fireEvent.change(screen.getByLabelText('Notes for ZZZZ'),{target:{value:'Wait for confirmation'}});expect(client.getQueryData(watchDemoQuery.queryKey)?.data.find(s=>s.symbol==='ZZZZ')?.notes).toBe('Wait for confirmation');
 fireEvent.click(screen.getByRole('button',{name:'Remove ZZZZ'}));fireEvent.click(within(screen.getByRole('alertdialog')).getByRole('button',{name:'Remove'}));expect(await screen.findByText('ZZZZ removed from the demo watchlist.')).toBeVisible();
 fireEvent.change(screen.getByLabelText('Search watchlist'),{target:{value:'ZZZZ'}});expect(screen.getByText('No watchlist symbols')).toBeVisible();
});
it('creates and triggers alerts with history and empty states', async () => {
 await mount('alerts');fireEvent.change(screen.getByLabelText('Level'),{target:{value:'0'}});fireEvent.click(screen.getByRole('button',{name:'Create demo alert'}));expect(screen.getByRole('alert')).toHaveTextContent('positive price');
 fireEvent.change(screen.getByLabelText('Level'),{target:{value:'117'}});fireEvent.click(screen.getByRole('button',{name:'Create demo alert'}));expect(screen.getByText('Demo rule created. Use a manual event to test it.')).toBeVisible();
 fireEvent.click(screen.getByRole('button',{name:'Test demo event'}));expect(await screen.findByText('2 demo rules triggered. No notification sent.')).toBeVisible();fireEvent.click(screen.getByRole('button',{name:'Clear history'}));expect(await screen.findByText('No triggered history')).toBeVisible();
 for(const b of screen.getAllByRole('button',{name:/Delete alert/})) fireEvent.click(b);expect(await screen.findByText('No alert rules')).toBeVisible();
});
it('shows fundamentals and missing/invalid symbol states', async () => {
 await mount('fundamentals');expect(screen.getByRole('table')).toBeVisible();expect(screen.getByRole('columnheader',{name:'Revenue growth'})).toBeVisible();expect(screen.getAllByRole('link',{name:'Search SEC filings for NVDA ↗'})).toHaveLength(4);
 fireEvent.change(screen.getByLabelText('Symbol'),{target:{value:'ZZZZ'}});expect(screen.getByText('No fundamental demo report')).toBeVisible();fireEvent.change(screen.getByLabelText('Symbol'),{target:{value:'!'}});expect(screen.getByRole('alert')).toHaveTextContent('valid ticker');
});
it('filters disclosures with date validation and empty matches', async () => {
 await mount('congress');fireEvent.change(screen.getByLabelText('Member'),{target:{value:'Jordan'}});expect(screen.getByText('Jordan Lee (fictional)')).toBeVisible();expect(screen.queryByText('Alex Morgan (fictional)')).not.toBeInTheDocument();
 fireEvent.change(screen.getByLabelText('Ticker'),{target:{value:'NVDA'}});expect(screen.getByText('No disclosures match')).toBeVisible();fireEvent.change(screen.getByLabelText('From date'),{target:{value:'2026-12-01'}});fireEvent.change(screen.getByLabelText('To date'),{target:{value:'2026-11-01'}});expect(screen.getByRole('alert')).toHaveTextContent('on or before');
});
it('shows overview sections, shared watchlist updates, and empty results', async () => {
 const client = await mount('overview');for(const name of ['Watchlist snapshot','Top scanner setups','Latest news','Risk status']) expect(screen.getByRole('heading',{name})).toBeVisible();
 await act(async()=>{client.setQueryData(watchDemoQuery.queryKey,{...(await watchlistService.loadDemo()),data:[]});client.setQueryData(overviewDemoQuery.queryKey,{...(await marketService.loadDemoOverview()),data:{...(await marketService.loadDemoOverview()).data,setups:[],news:[]}});});
 expect(await screen.findByText('Your demo watchlist is empty')).toBeVisible();expect(await screen.findByText('No demo setups')).toBeVisible();expect(await screen.findByText('No demo headlines')).toBeVisible();
});
