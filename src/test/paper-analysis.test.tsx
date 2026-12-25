import { renderToString } from 'react-dom/server';
import { hydrateRoot } from 'react-dom/client';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { TimeMachinePage, PositionSizingPage, RiskManagementPage, PaperOrderTicketPage } from '@/features/paper-workspaces';
import { replayDemo, sizeDemo, riskDemo, ticketDemo, validateRisk, validateReplay, validateSize, validateTicket, sizeDefaults, riskDefaults, type RiskInput } from '@/services/paper-analysis';
import { analysisService } from '@/services/analysis.service';
afterEach(()=>{cleanup();vi.restoreAllMocks();});
const ticket={symbol:'NVDA',shares:'10',price:'100',stop:'98',target:'104'};
it('uses exactly 10,000 fictional outcomes whose percentages sum to 100',()=>{
  const r=replayDemo({symbol:'NVDA',setup:'Flag'}); expect(r?.simulations).toBe(10000); expect((r?.targetFirst ?? 0)+(r?.stopFirst ?? 0)+(r?.stillOpen ?? 0)).toBe(100);expect((r?.hits ?? 0)+(r?.misses ?? 0)+(r?.open ?? 0)).toBe(r?.fires);
});
it('returns no coverage instead of fabricating results for an unknown ticker',()=>expect(replayDemo({symbol:'ZZZZ',setup:'Flag'})).toBeNull());
it('sizes whole shares within both loss budget and account funds, with a paper 2R bracket',()=>expect(sizeDemo(sizeDefaults)).toEqual({shares:50,entry:100,stop:98,value:5000,loss:100,target:104}));
it('caps shares by account size',()=>expect(sizeDemo({...sizeDefaults,account:'250'}).shares).toBe(2));
it('returns zero when a whole share is unaffordable',()=>expect(sizeDemo({...sizeDefaults,maxLoss:'1'}).shares).toBe(0));
it('rejects invalid and inverted sizing inputs',()=>{expect(validateSize({...sizeDefaults,stop:'100'})).not.toEqual([]);expect(()=>sizeDemo({...sizeDefaults,account:'NaN'})).toThrow();});
it('passes only when every risk rule passes, including exact boundaries',()=>{
  const r=riskDemo({...riskDefaults,dailyLimit:'100',maxPosition:'20',cash:'5000',time:'09:30'});expect(r.verdict).toBe('PASS');expect(r.checks).toHaveLength(8);expect(r.checks.every(c=>c.pass)).toBe(true);
});
const blocked:[string,Partial<RiskInput>][]=[['Max loss/trade',{maxLoss:'99'}],['Daily loss limit',{dailyLoss:'250'}],['Max trades/day',{trades:'3'}],['Min reward:risk',{minRR:'3'}],['Entry window',{time:'16:00'}],['Max position %',{maxPosition:'19'}],['Cash',{cash:'4999'}],['PDT guard',{account:'24000',dayTrades:'3'}]];
it.each(blocked)('blocks the %s guard with a reason',(name,changes)=>{const r=riskDemo({...riskDefaults,...changes});expect(r.verdict).toBe('BLOCK');expect(r.checks.find(c=>c.name===name)).toMatchObject({pass:false,reason:expect.any(String)});});
it('PDT guard remains a simplified editable demo policy',()=>{expect(riskDemo({...riskDefaults,account:'24000',dayTrades:'3',pdt:false}).verdict).toBe('PASS');expect(riskDemo({...riskDefaults,dayTrades:'3'}).verdict).toBe('PASS');});
it('validates numeric rules, integer counts, percentages and entry windows',()=>{
  expect(validateRisk({...riskDefaults,cash:'',shares:'1.5',maxPosition:'101',windowStart:'16:00'}).length).toBeGreaterThanOrEqual(4);
  expect(validateReplay({symbol:'123',setup:'unknown'})).toHaveLength(2);
  expect(validateTicket({...ticket,target:'99',shares:'1.5'})).not.toEqual([]);
});
it('produces a plain-language ticket without approval or execution instructions',()=>expect(ticketDemo(ticket)).toMatchObject({value:1000,loss:20,summary:expect.stringContaining('Nothing will be submitted')}));
it('all four existing-layer demo services avoid fetch',async()=>{const spy=vi.spyOn(globalThis,'fetch');const results=await Promise.all([analysisService.loadDemoReplay({symbol:'NVDA',setup:'Flag'}),analysisService.calculateDemoSize(sizeDefaults),analysisService.checkDemoRisk(riskDefaults),analysisService.previewDemoTicket(ticket)]);expect(results.every(r=>r.source==='demo')).toBe(true);expect(spy).not.toHaveBeenCalled();});
const pages=[{Page:TimeMachinePage,method:'loadReplay',action:'Run demo replay',result:'Distribution chart · fictional outcomes'}, {Page:PositionSizingPage,method:'calculateSize',action:'Calculate size',result:'Bracket preview · paper only'},{Page:RiskManagementPage,method:'checkRisk',action:'Check risk',result:'PASS'},{Page:PaperOrderTicketPage,method:'previewTicket',action:'Preview paper ticket',result:'Plain-language ticket'}] as const;
function fillTicket(){for (const [label,value] of [['Symbol','NVDA'],['Shares','10'],['Limit price','100'],['Stop price','98'],['Target price','104']]) fireEvent.change(screen.getByLabelText(label ?? ''),{target:{value}});}
describe.each(pages)('$action states',({Page,method,action,result})=>{
  it('shows loading, failure, retry, then results',async()=>{
    const original=analysisService[method];
    let reject: (error:Error)=>void=()=>{};
    // A deferred failure exercises the actual service boundary without contacting a backend.
    vi.spyOn(analysisService,method).mockImplementationOnce(()=>new Promise<never>((_,r)=>{reject=r;}));
    render(<Page/>);if(method==='previewTicket') fillTicket();
    fireEvent.click(screen.getByRole('button',{name:action}));expect(await screen.findByText('Loading demo results…')).toBeInTheDocument();
    await act(async()=>reject(new Error('Demo failure')));expect(await screen.findByText('Demo could not be loaded')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button',{name:'Retry demo'}));expect(await screen.findByRole('heading',{name:result})).toBeInTheDocument();expect(original).toBeDefined();
  });
  it('hydrates without warnings',async()=>{
    const errors=vi.spyOn(console,'error').mockImplementation(()=>{});const host=document.createElement('div');document.body.append(host);host.innerHTML=renderToString(<Page/>);let root:ReturnType<typeof hydrateRoot> | undefined;
    await act(async()=>{root=hydrateRoot(host,<Page/>);});expect(errors).not.toHaveBeenCalled();await act(async()=>root?.unmount());host.remove();
  });
});
it('clears stale sizing output when an input changes',async()=>{render(<PositionSizingPage/>);fireEvent.click(screen.getByRole('button',{name:'Calculate size'}));expect(await screen.findByText('Bracket preview · paper only')).toBeInTheDocument();fireEvent.change(screen.getByLabelText('Stop price'),{target:{value:'100'}});expect(screen.getByText('No position size calculated')).toBeInTheDocument();expect(screen.getByRole('button',{name:'Calculate size'})).toBeDisabled();});
it('shows replay coverage empty state',async()=>{render(<TimeMachinePage/>);fireEvent.change(screen.getByLabelText('Symbol'),{target:{value:'ZZZZ'}});fireEvent.click(screen.getByRole('button',{name:'Run demo replay'}));expect(await screen.findByText('No fictional coverage for this symbol')).toBeInTheDocument();});
it('never enables execution after acknowledgement and resets approval on edits',async()=>{render(<PaperOrderTicketPage/>);fillTicket();fireEvent.click(screen.getByRole('button',{name:'Preview paper ticket'}));expect(await screen.findByText('Plain-language ticket')).toBeInTheDocument();fireEvent.click(screen.getByRole('checkbox',{name:'I acknowledge this paper preview only'}));expect(screen.getByText('Approval state: Acknowledged for viewing only')).toBeInTheDocument();expect(screen.getByRole('button',{name:'Execution disabled'})).toBeDisabled();fireEvent.change(screen.getByLabelText('Shares'),{target:{value:'20'}});expect(screen.getByText('No paper ticket preview')).toBeInTheDocument();expect(screen.getByRole('button',{name:'Execution disabled'})).toBeDisabled();});
