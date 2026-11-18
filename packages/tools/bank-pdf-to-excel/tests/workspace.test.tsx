// @vitest-environment jsdom
import React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryFileStore, RejectingAssetLoader } from '@repo/core/memory';
import type { OperationRequest, OperationResult, WorkspaceHost } from '@repo/core/contract';
import { manifest } from '../src/manifest';
import { recompute, TABLE_TYPE, COLUMNS_TYPE, type StatementRow, type StatementTable } from '../src/engine/statement/public';
import Workspace from '../src/ui/Workspace';
import { historyFor, historyReducer } from '../src/ui/history';
import { exportTable } from '../src/engine/export';
import ExcelJS from 'exceljs';
afterEach(cleanup);
function row(id:string,values:Partial<StatementRow>={}):StatementRow {return {id,page:1,date:'2026-01-02',dateRaw:'01/02/2026',description:id,debit:100,credit:null,balance:900,check:'unchecked',amount:null,amountRaw:null,signSource:'separate',...values};}
function statement(rows=[row('first'),row('second',{debit:150,balance:700,page:2})]):StatementTable {
  return recompute({version:1,minorUnitDigits:2,decimalConvention:'dot',dateOrder:'mdy',rowOrder:'chronological',openingBalance:1000,closingBalance:700,columnRoles:['date','description','debit','balance'],rows,pages:[{page:1,width:612,height:792,items:[{str:'Example text',x:40,y:700,w:70,h:12}],columns:[{role:'date',xMin:0,xMax:120,rightEdge:80,source:'header'},{role:'description',xMin:120,xMax:400,rightEdge:300,source:'header'},{role:'debit',xMin:400,xMax:500,rightEdge:480,source:'header'},{role:'balance',xMin:500,xMax:612,rightEdge:590,source:'header'}]}],checkSummary:{status:'unavailable',ok:0,mismatch:0,inferred:0,unchecked:0,groupsChecked:0,closingBalanceMatches:null}});
}
function setup(table=statement(),options:{truncated?:boolean;failParse?:boolean;unlock?:boolean;realExport?:boolean}={}) {
  const files=new MemoryFileStore(),features=new Set<string>();
  const write=async(value:unknown,type=TABLE_TYPE)=>files.write(new TextEncoder().encode(JSON.stringify(value)),{type,name:'test.json'});
  const exported:StatementTable[]=[];
  const downloads:{name:string;bytes:Uint8Array}[]=[];
  const run=vi.fn(async(operation:string,request:OperationRequest):Promise<OperationResult>=>{
    if(operation==='parse') {if(options.failParse && request.inputs.length===1)throw {code:'no-table-found'};return {outputs:[await write(table)]};}
    if(operation==='inspect')return {outputs:[await write(table.pages,'application/x-statement-pages+json')]};
    exported.push(JSON.parse(new TextDecoder().decode(await files.read(request.inputs[0]!))) as StatementTable);
    if(options.realExport)return exportTable(request,{files,signal:{aborted:false},entitlements:{has:id=>features.has(id)},assets:new RejectingAssetLoader(),capabilities:{supported:[],tier:'minimal',hardwareConcurrency:1},report(){}});
    const truncated=options.truncated===true && !features.has('export-all-pages');
    return {outputs:[await write({},'text/csv')],summary:{exportedRows:truncated ? 1 : table.rows.length,totalRows:table.rows.length,truncated}};
  });
  const host:WorkspaceHost={manifest,locale:'en',initialParams:{},inputs:[{id:'pdf',name:'test.pdf',type:'application/pdf',bytes:1}],intakeSource:'picker',files,entitlements:{has:id=>features.has(id)},telemetry:{track(){}},run,requestUnlock:vi.fn(async(feature:string)=>{if(options.unlock===false)return false;features.add(feature);return true;}),download:vi.fn(async(ref)=>{downloads.push({name:ref.name,bytes:await files.read(ref)});}),reset:vi.fn()};
  render(<Workspace host={host}/>);
  return {host,run,files,exported,downloads};
}
async function ready(){await screen.findByTestId('statement-grid');}
it.each([1,2])('uses correct row grammar for %s mismatches and exported rows',async(count)=>{
  const table=statement(Array.from({length:count},(_,index)=>row(`row-${index}`,{balance:1000})));
  setup(table);await ready();
  expect(screen.getByTestId('check-status').textContent).toBe(`${count} ${count===1?'row needs':'rows need'} a look`);
  expect(screen.getByTestId('count-mismatch').previousElementSibling!.textContent).toBe(count===1?'mismatch':'mismatches');
  fireEvent.click(screen.getByTestId('download-result'));
  expect((await screen.findByTestId('export-notice')).textContent).toBe(`Exported ${count} of ${count} ${count===1?'row':'rows'}. `);
});
it('shows passed arithmetic with a separate unchecked count when only later rows verify',async()=>{
  const table=statement([row('Orchard'),row('Pottery',{debit:200,balance:700})]);
  setup(recompute({...table,openingBalance:null}));await ready();
  expect(screen.getByTestId('check-status').textContent).toContain('Balances add up');
  expect(screen.getByTestId('count-ok').textContent).toBe('1');
  expect(screen.getByTestId('count-unchecked').textContent).toBe('1');
  expect(screen.getByTestId('status-Orchard').textContent).toContain('Not checked');
});
function edit(id:string,field:string,value:string,key='Enter') {
  fireEvent.doubleClick(screen.getByTestId(`cell-${id}-${field}`));
  fireEvent.change(screen.getByTestId('cell-editor'),{target:{value}});
  fireEvent.keyDown(screen.getByTestId('cell-editor'),{key});
}
it('edits an amount, clears a mismatch immediately, and exports the reviewed values',async()=>{
  const {exported}=setup();await ready();
  expect(screen.getByTestId('status-second').textContent).toContain('Check this');
  edit('second','debit','$ 2.00 DR');
  expect(screen.getByTestId('status-second').textContent).toContain('OK');
  expect(screen.getByTestId('check-status').textContent).toContain('Balances add up');
  expect(screen.getByTestId('cell-second-debit').className).toContain('edited-cell');
  fireEvent.click(screen.getByTestId('download-result'));
  await waitFor(()=>expect(exported).toHaveLength(1));expect(exported[0]!.rows[1]!.debit).toBe(200);
});
it('undoes and redoes using both buttons and keyboard',async()=>{
  setup();await ready();edit('second','debit','2.00');
  fireEvent.click(screen.getByTestId('undo'));expect(screen.getByTestId('status-second').textContent).toContain('Check this');
  fireEvent.click(screen.getByTestId('redo'));expect(screen.getByTestId('status-second').textContent).toContain('OK');
  fireEvent.keyDown(screen.getByTestId('workspace'),{key:'z',ctrlKey:true});expect(screen.getByTestId('status-second').textContent).toContain('Check this');
  fireEvent.keyDown(screen.getByTestId('workspace'),{key:'z',metaKey:true,shiftKey:true});expect(screen.getByTestId('status-second').textContent).toContain('OK');
});
it('merges into the previous source row even when problems are sorted first, and undoes it',async()=>{
  setup();await ready();fireEvent.click(screen.getByTestId('merge-second'));
  expect(screen.queryByTestId('row-second')).toBeNull();expect(screen.getByTestId('cell-first-description').textContent).toContain('first\nsecond');
  fireEvent.click(screen.getByTestId('undo'));expect(screen.getByTestId('row-second')).toBeTruthy();
});
it('defaults to problems first and restores source ordering when disabled',async()=>{
  setup();await ready();
  const order=()=>within(screen.getByTestId('statement-grid')).getAllByRole('row').slice(1).map(element=>element.dataset.testid);
  expect(order()).toEqual(['row-second','row-first']);
  fireEvent.click(screen.getByTestId('problems-first'));expect(order()).toEqual(['row-first','row-second']);
});
it('shows account headings above their rows and keeps problems within their account',async()=>{
  const table=statement([row('checking-ok'),row('checking-problem'),row('savings-ok'),row('savings-problem')]);
  table.rows.forEach(row=>{row.check=row.id.endsWith('problem') ? 'mismatch' : 'ok';});
  table.sections=[{id:'checking',title:'USD Checking Account 004271',sign:null,rowIds:['checking-ok','checking-problem'],total:null},
    {id:'savings',title:'EUR Savings Account 009183',sign:null,rowIds:['savings-ok','savings-problem'],total:null}];
  setup(table);await ready();
  expect(screen.getAllByTestId('account-title').map(element=>element.textContent)).toEqual(table.sections.map(section=>section.title));
  const grid=screen.getByTestId('statement-grid');
  const order=()=>within(grid).getAllByRole('row').slice(1).map(element=>element.dataset.testid);
  expect(order()).toEqual(['row-checking-problem','row-checking-ok','row-savings-problem','row-savings-ok']);
  const titles=screen.getAllByTestId('account-title');
  expect(Number.parseFloat(titles[0]!.parentElement!.style.top)).toBeLessThan(Number.parseFloat(screen.getByTestId('row-checking-problem').style.top));
  expect(Number.parseFloat(titles[1]!.parentElement!.style.top)).toBeLessThan(Number.parseFloat(screen.getByTestId('row-savings-problem').style.top));
  expect(grid.getAttribute('aria-rowcount')).toBe('5');
  fireEvent.click(screen.getByTestId('problems-first'));
  expect(order()).toEqual(['row-checking-ok','row-checking-problem','row-savings-ok','row-savings-problem']);
});

it('keeps account headings and keyboard movement aligned across virtualized rows',async()=>{
  const table=statement(Array.from({length:30},(_,index)=>row(`entry-${index}`,{balance:null,check:'unchecked'})));
  table.openingBalance=null;table.closingBalance=null;
  table.sections=[{id:'first',title:'Checking Account 004271',sign:null,rowIds:table.rows.slice(0,20).map(row=>row.id),total:null},
    {id:'second',title:'Savings Account 009183',sign:null,rowIds:table.rows.slice(20).map(row=>row.id),total:null}];
  setup(table);await ready();
  const grid=screen.getByTestId('statement-grid');
  fireEvent.scroll(grid,{target:{scrollTop:20*64+48+48}});
  expect(screen.getByTestId('row-entry-20')).toBeTruthy();
  fireEvent.keyDown(screen.getByTestId('cell-entry-20-date'),{key:'ArrowDown'});
  expect(document.activeElement).toBe(screen.getByTestId('cell-entry-21-date'));
  fireEvent.keyDown(screen.getByTestId('cell-entry-21-date'),{key:'Home',ctrlKey:true});
  expect(document.activeElement).toBe(screen.getByTestId('cell-entry-0-check'));
});
it('shows the exported and total row counts, then unlocks and continues export',async()=>{
  const {host,run}=setup(statement(),{truncated:true});await ready();fireEvent.click(screen.getByTestId('download-result'));
  expect((await screen.findByTestId('export-notice')).textContent).toContain('Exported 1 of 2 rows.');
  fireEvent.click(screen.getByTestId('unlock-export-all'));
  await waitFor(()=>expect(host.download).toHaveBeenCalledTimes(2));
  expect(host.requestUnlock).toHaveBeenCalledWith('export-all-pages');
  expect(run.mock.calls.filter(call=>call[0]==='export')).toHaveLength(2);
  expect(screen.getByTestId('export-notice').textContent).toContain('Exported 2 of 2 rows.');expect(screen.queryByTestId('unlock-export-all')).toBeNull();
});
it('requests redact, waits for unlock, and continues the original action',async()=>{
  const {host,run}=setup();await ready();fireEvent.click(screen.getByTestId('redact'));fireEvent.click(screen.getByTestId('download-result'));
  await waitFor(()=>expect(host.download).toHaveBeenCalledTimes(1));expect(host.requestUnlock).toHaveBeenCalledWith('redact');
  expect(run.mock.calls.find(call=>call[0]==='export')?.[1].params.redact).toBe(true);
});
it('does not export after a dismissed unlock',async()=>{
  const {host,run}=setup(statement(),{unlock:false});await ready();fireEvent.click(screen.getByTestId('redact'));fireEvent.click(screen.getByTestId('download-result'));
  await waitFor(()=>expect(host.requestUnlock).toHaveBeenCalled());await waitFor(()=>expect((screen.getByTestId('download-result') as HTMLButtonElement).disabled).toBe(false));
  expect(run.mock.calls.filter(call=>call[0]==='export')).toHaveLength(0);
});
it('rejects invalid amounts and dates, cancels edits, and saves with Tab',async()=>{
  setup();await ready();edit('second','debit','12,34.00');expect(screen.getByRole('alert').textContent).toContain('amount is not valid');expect(screen.getByTestId('status-second').textContent).toContain('Check this');
  fireEvent.keyDown(screen.getByTestId('cell-editor'),{key:'Escape'});expect(screen.queryByTestId('cell-error')).toBeNull();
  edit('second','date','2026-02-30');expect(screen.getByRole('alert').textContent).toContain('date is not valid');fireEvent.keyDown(screen.getByTestId('cell-editor'),{key:'Escape'});
  edit('second','debit','2.00','Tab');expect(screen.getByTestId('status-second').textContent).toContain('OK');expect(document.activeElement).toBe(screen.getByTestId('cell-second-credit'));
});
it('opens editing with Enter and navigates grid cells with arrows',async()=>{
  setup();await ready();const cell=screen.getByTestId('cell-second-date');cell.focus();fireEvent.keyDown(cell,{key:'ArrowRight'});
  expect(document.activeElement).toBe(screen.getByTestId('cell-second-description'));fireEvent.keyDown(document.activeElement!,{key:'Enter'});expect(document.activeElement).toBe(screen.getByTestId('cell-editor'));
});
it('inserts and deletes rows and restores them through undo',async()=>{
  setup();await ready();fireEvent.click(screen.getByTestId('insert-first'));expect(screen.getByTestId('row-inserted-1')).toBeTruthy();
  fireEvent.click(screen.getByTestId('delete-inserted-1'));expect(screen.queryByTestId('row-inserted-1')).toBeNull();fireEvent.click(screen.getByTestId('undo'));expect(screen.getByTestId('row-inserted-1')).toBeTruthy();
});
it('virtualizes 3000 rows and moves keyboard focus to the final row',async()=>{
  const rows=Array.from({length:3000},(_,i)=>row(`large-${i}`,{balance:1000-100*(i+1)}));setup({...statement(rows),closingBalance:null});await ready();
  expect(within(screen.getByTestId('statement-grid')).getAllByRole('row').length).toBeLessThan(20);
  const cell=screen.getByTestId('cell-large-0-date');cell.focus();fireEvent.keyDown(cell,{key:'End',ctrlKey:true});
  expect(screen.getByTestId('row-large-2999')).toBeTruthy();expect(document.activeElement).toBe(screen.getByTestId('cell-large-2999-actions'));
});
it('reparses automatically on date order change',async()=>{
  const {run}=setup();await ready();fireEvent.change(screen.getByTestId('date-order'),{target:{value:'dmy'}});await ready();
  expect(run.mock.calls.filter(call=>call[0]==='parse').at(-1)?.[1].params.dateOrder).toBe('dmy');
});
it('offers Fix columns after no-table-found and supplies a FileStore artifact on apply',async()=>{
  const {run,files}=setup(statement(),{failParse:true});await screen.findByTestId('fix-columns');expect(screen.getByTestId('engine-error').textContent).toContain('Use Fix columns');
  let manual:unknown;
  const original=run.getMockImplementation()!;
  run.mockImplementation(async(operation,request)=>{if(operation==='parse' && request.inputs[1]) {expect(request.inputs[1].type).toBe(COLUMNS_TYPE);manual=JSON.parse(new TextDecoder().decode(await files.read(request.inputs[1])));}return original(operation,request);});
  fireEvent.click(screen.getByTestId('fix-columns'));const boundary=screen.getByTestId('column-boundary-0');fireEvent.keyDown(boundary,{key:'ArrowRight'});
  expect(boundary.getAttribute('aria-valuenow')).toBe('121');fireEvent.click(screen.getByTestId('apply-columns'));await ready();
  expect(manual).toMatchObject({version:1,width:612,columns:[{role:'date',xMin:0,xMax:121},{role:'description',xMin:121,xMax:400},{role:'debit',xMin:400,xMax:500},{role:'balance',xMin:500,xMax:612}]});
});
it('saves a valid draft when focus leaves the cell',async()=>{
  const {exported}=setup();await ready();fireEvent.doubleClick(screen.getByTestId('cell-second-debit'));fireEvent.change(screen.getByTestId('cell-editor'),{target:{value:'2.00'}});fireEvent.blur(screen.getByTestId('cell-editor'));
  fireEvent.click(screen.getByTestId('download-result'));await waitFor(()=>expect(exported).toHaveLength(1));expect(exported[0]!.rows[1]!.debit).toBe(200);
});
it('shows the next step for a PDF without a text layer',async()=>{
  const {run}=setup();run.mockRejectedValue({code:'no-text-layer'});
  // The first async read may already be scheduled; trigger a fresh parse.
  await ready();fireEvent.change(screen.getByTestId('date-order'),{target:{value:'dmy'}});
  expect((await screen.findByTestId('engine-error')).textContent).toContain('Choose a PDF with a text layer');expect(screen.queryByTestId('fix-columns')).toBeNull();
});
it('cancels reading through host reset',async()=>{
  const {host}=setup();fireEvent.click(screen.getByTestId('reset'));expect(host.reset).toHaveBeenCalledTimes(1);
});
it('pauses table interaction while an export is in flight',async()=>{
  const {run}=setup();await ready();edit('first','description','Kept while downloading');const original=run.getMockImplementation()!;
  let release!:()=>void;const gate=new Promise<void>(resolve=>{release=resolve;});
  run.mockImplementation(async(operation,request)=>{if(operation==='export')await gate;return original(operation,request);});
  fireEvent.click(screen.getByTestId('download-result'));
  await waitFor(()=>expect(run.mock.calls.some(call=>call[0]==='export')).toBe(true));
  expect(screen.getByTestId('statement-grid').parentElement!.hasAttribute('inert')).toBe(true);
  expect((screen.getByTestId('undo') as HTMLButtonElement).disabled).toBe(true);
  fireEvent.keyDown(screen.getByTestId('workspace'),{key:'z',ctrlKey:true});expect(screen.getByTestId('cell-first-description').textContent).toContain('Kept while downloading');
  await act(async()=>{release();await gate;});
  await waitFor(()=>expect(screen.getByTestId('statement-grid').parentElement!.hasAttribute('inert')).toBe(false));
});
it('keeps column correction available after an invalid manual layout',async()=>{
  const {run}=setup();await ready();const original=run.getMockImplementation()!;
  run.mockImplementation(async(operation,request)=>{if(operation==='parse' && request.inputs.length===2)throw {code:'invalid-columns'};return original(operation,request);});
  fireEvent.click(screen.getByTestId('fix-columns'));fireEvent.change(screen.getByTestId('column-role-1'),{target:{value:'date'}});fireEvent.click(screen.getByTestId('apply-columns'));
  expect((await screen.findByTestId('engine-error')).textContent).toContain('separate boundaries');
  fireEvent.click(await screen.findByTestId('fix-columns'));expect((screen.getByTestId('column-role-1') as HTMLSelectElement).value).toBe('date');
});
describe('history capacity',()=>{it('can undo and redo more than fifty edits',()=>{
  let history=historyFor(statement());for(let i=0;i<55;i++)history=historyReducer(history,{type:'change',rows:history.present.table.rows.map(row=>({...row,description:String(i)})),marks:['first:description']});
  for(let i=0;i<55;i++)history=historyReducer(history,{type:'undo'});expect(history.present.table.rows[0]!.description).toBe('first');
  for(let i=0;i<55;i++)history=historyReducer(history,{type:'redo'});expect(history.present.table.rows[0]!.description).toBe('54');
});});

it('selects existing text once when editing starts, so typing can replace it',async()=>{
  setup();await ready();fireEvent.doubleClick(screen.getByTestId('cell-second-debit'));
  const input=screen.getByTestId('cell-editor') as HTMLInputElement;
  expect([input.selectionStart,input.selectionEnd]).toEqual([0,input.value.length]);
  fireEvent.change(input,{target:{value:'2.00'}});
  expect(input.selectionStart).toBe(input.value.length);
});
it('reserves validation space, describes the input, and cancels invalid blur without an edited mark',async()=>{
  const {exported}=setup();await ready();
  const feedback=screen.getByTestId('statement-grid').previousElementSibling!;
  expect(feedback.className).toBe('cell-feedback');expect(feedback.childElementCount).toBe(0);
  edit('second','debit','bad amount');
  const input=screen.getByTestId('cell-editor');
  expect(input.getAttribute('aria-describedby')).toBe(screen.getByTestId('cell-error').id);
  expect(screen.getByTestId('cell-error').parentElement).toBe(feedback);
  act(()=>screen.getByTestId('cell-first-description').focus());
  expect(screen.queryByTestId('cell-editor')).toBeNull();expect(screen.queryByTestId('cell-error')).toBeNull();
  expect(screen.getByTestId('cell-second-debit').className).not.toContain('edited-cell');
  expect(screen.getByTestId('cell-second-debit').textContent).toBe('1.50');
  expect((screen.getByTestId('undo') as HTMLButtonElement).disabled).toBe(true);
  fireEvent.click(screen.getByTestId('download-result'));await waitFor(()=>expect(exported).toHaveLength(1));expect(exported[0]!.rows[1]!.debit).toBe(150);
});
it('does not mark an unchanged edit, including after cancelling an invalid edit in another cell',async()=>{
  setup();await ready();edit('second','debit','invalid');
  fireEvent.doubleClick(screen.getByTestId('cell-first-description'));
  fireEvent.keyDown(screen.getByTestId('cell-editor'),{key:'Enter'});
  expect(screen.getByTestId('cell-first-description').className).not.toContain('edited-cell');
  expect(screen.getByTestId('cell-second-debit').className).not.toContain('edited-cell');
});
it('keeps the row wording separate from summary labels',async()=>{
  setup();await ready();expect(screen.getByTestId('status-second').textContent).toBe('! Check this');
  expect(screen.getByTestId('count-mismatch').previousElementSibling!.textContent).toBe('mismatch');
});
it('swaps directions as one undoable action and displays the detected account kind',async()=>{
  const {exported}=setup({...statement(),accountKind:'card',accountKindEvidence:['Minimum payment']});await ready();
  expect(screen.getByTestId('account-kind').textContent).toContain('Card account');
  fireEvent.click(screen.getByTestId('swap-directions'));
  expect(screen.getByTestId('cell-first-debit').textContent).toContain('Empty');
  expect(screen.getByTestId('cell-first-credit').textContent).toContain('1.00');
  fireEvent.click(screen.getByTestId('undo'));expect(screen.getByTestId('cell-first-debit').textContent).toBe('1.00');
  fireEvent.click(screen.getByTestId('redo'));fireEvent.click(screen.getByTestId('download-result'));
  await waitFor(()=>expect(exported).toHaveLength(1));expect(exported[0]!.rows.map(row=>[row.debit,row.credit])).toEqual([[null,100],[null,150]]);
});
it('shows and edits secondary dates and references only when the statement has those columns',async()=>{
  const table=statement();table.columnRoles.push('secondaryDate','reference');table.rows[0]={...table.rows[0]!,secondaryDate:'2026-01-03',secondaryDateRaw:'1/3',reference:'0001234567890123456'};
  setup(table);await ready();expect(screen.getByTestId('statement-grid').getAttribute('aria-colcount')).toBe('10');
  expect(screen.getByTestId('cell-first-reference').textContent).toBe('0001234567890123456');
  edit('first','secondaryDate','2026-01-04');edit('first','reference','0007654321');
  expect(screen.getByTestId('cell-first-secondaryDate').textContent).toContain('2026-01-04');
  expect(screen.getByTestId('cell-first-reference').textContent).toContain('0007654321');
  cleanup();setup();await ready();expect(screen.queryByTestId('cell-first-reference')).toBeNull();expect(screen.queryByTestId('cell-first-secondaryDate')).toBeNull();
});

it('keeps instructions in an accessible help disclosure while status and controls lead',async()=>{
  setup();await ready();
  const button=screen.getByRole('button',{name:manifest.content.en.ui.help!});
  const help=document.getElementById(button.getAttribute('aria-controls')!)!;
  expect(button.getAttribute('aria-expanded')).toBe('false');expect(help.hidden).toBe(true);
  expect(help.textContent).toContain(manifest.content.en.ui.previewNote);
  expect(screen.getByTestId('workspace').firstElementChild!.textContent).toContain('row needs a look');
  fireEvent.click(button);expect(help.hidden).toBe(false);expect(button.getAttribute('aria-expanded')).toBe('true');
  fireEvent.click(button);expect(help.hidden).toBe(true);
});

it('groups export options before quiet review controls and puts Start over beside the status',async()=>{
  const {host}=setup();await ready();
  const ui=manifest.content.en.ui;
  const bar=screen.getByRole('group',{name:ui.controls!});
  const groups=within(bar).getAllByRole('group');
  expect(groups.map(group=>group.getAttribute('aria-label'))).toEqual([ui.exportControls,ui.reviewControls]);
  const exportGroup=groups[0]!,reviewGroup=groups[1]!;
  expect([...exportGroup.children].map(child=>child.querySelector('input,select')?.getAttribute('data-testid') ?? child.getAttribute('data-testid'))).toEqual(['download-result','export-format','redact']);
  expect([...reviewGroup.children].map(child=>child.querySelector('input')?.getAttribute('data-testid') ?? child.getAttribute('data-testid') ?? child.textContent)).toEqual(['fix-columns','swap-directions','undo','redo','problems-first','?']);
  for(const button of within(reviewGroup).getAllByRole('button')) expect(button.classList.contains('secondary')).toBe(true);
  const reset=screen.getByRole('button',{name:'Start over'});
  expect(reset.className).toBe('reset-link');expect(bar.contains(reset)).toBe(false);
  expect(reset.parentElement!.contains(screen.getByTestId('check-status'))).toBe(true);
  expect(screen.getByTestId('date-order').closest('[hidden]')).toBeTruthy();
  fireEvent.click(reset);expect(host.reset).toHaveBeenCalledOnce();
});

it('uses all four review row labels while preserving the brief summary heading',async()=>{
  const table=statement();
  table.rows=(['ok','mismatch','inferred','unchecked'] as const).map(check=>row(check,{check}));
  setup(table);await ready();
  for(const [check,word] of Object.entries({ok:'OK',mismatch:'Check this',inferred:'Inferred',unchecked:'Not checked'})) {
    expect(screen.getByTestId(`status-${check}`).textContent).toContain(word);
    expect(screen.getByTestId(`cell-${check}-check`).getAttribute('aria-label')).toContain(word);
  }
  expect(screen.getByTestId('check-status').textContent).toBe('1 row needs a look');
});

it.each([[],['secondaryDate'],['reference'],['secondaryDate','reference']] as const)('fits desktop columns including %j and labels the source column Page',async(...optional)=>{
  const table=statement();table.columnRoles.push(...optional);
  setup(table);await ready();
  const grid=screen.getByTestId('statement-grid');
  expect(within(grid).getByRole('columnheader',{name:'Page'})).toBeTruthy();
  expect(within(grid).queryByRole('columnheader',{name:'Source page'})).toBeNull();
  const header=within(grid).getAllByRole('row')[0]!;
  const body=header.nextElementSibling as HTMLElement;
  // 1040px content column, minus the box border, padding and grid border.
  expect(Number.parseFloat(header.style.minWidth)).toBeLessThanOrEqual(986);
  expect(body.style.minWidth).toBe(header.style.minWidth);
  expect(header.style.gridTemplateColumns).toContain('fr');
  for(const line of within(grid).getAllByRole('row').slice(1)) expect(line.style.gridTemplateColumns).toBe(header.style.gridTemplateColumns);
});

it('changes column roles, switches preview pages, moves boundaries with Shift and applies the layout',async()=>{
  const table=statement();table.pages.push({...table.pages[0]!,page:2,width:306,height:396,items:[{str:'Second page text',x:20,y:350,w:70,h:12}]});
  const {run,files}=setup(table);await ready();
  fireEvent.click(screen.getByTestId('fix-columns'));
  fireEvent.change(screen.getByTestId('column-page'),{target:{value:'1'}});
  expect(screen.getByTestId('text-page').textContent).toContain('Second page text');expect(screen.getByTestId('text-page').style.width).toBe('306px');
  fireEvent.keyDown(screen.getByTestId('column-boundary-0'),{key:'ArrowLeft',shiftKey:true});
  expect(screen.getByTestId('column-boundary-0').getAttribute('aria-valuenow')).toBe('110');expect(screen.getByTestId('column-boundary-0').style.left).toBe('55px');
  fireEvent.change(screen.getByTestId('column-role-2'),{target:{value:'credit'}});
  let applied:unknown;const original=run.getMockImplementation()!;
  run.mockImplementation(async(operation,request)=>{if(operation==='parse')applied=JSON.parse(new TextDecoder().decode(await files.read(request.inputs[1]!)));return original(operation,request);});
  fireEvent.click(screen.getByTestId('apply-columns'));await ready();
  expect(applied).toMatchObject({width:612,columns:[{role:'date',xMax:110},{role:'description',xMin:110},{role:'credit'},{role:'balance'}]});
});
it('splits, removes and closes columns without replacing the review until Apply',async()=>{
  const {run}=setup();await ready();fireEvent.click(screen.getByTestId('fix-columns'));
  fireEvent.click(screen.getByTestId('add-column'));expect(screen.getAllByTestId(/column-role-/)).toHaveLength(5);
  fireEvent.click(screen.getByTestId('remove-column'));expect(screen.getAllByTestId(/column-role-/)).toHaveLength(4);
  fireEvent.click(screen.getByTestId('close-columns'));expect(screen.queryByTestId('column-editor')).toBeNull();expect(run.mock.calls.filter(call=>call[0]==='parse')).toHaveLength(1);
});
it.each(['xlsx','csv'])('exports actual %s bytes with reviewed values and a real first-page notice',async(format)=>{
  const {downloads}=setup(statement(),{realExport:true});await ready();edit('first','description','Reviewed purchase');edit('first','debit','1.23');
  fireEvent.change(screen.getByTestId('export-format'),{target:{value:format}});fireEvent.click(screen.getByTestId('download-result'));
  await waitFor(()=>expect(downloads).toHaveLength(1));expect(downloads[0]!.name).toBe(`statement.${format}`);
  expect(screen.getByTestId('export-notice').textContent).toContain('Exported 1 of 2 rows. The free export covers the first page.');
  if(format==='csv')expect(new TextDecoder().decode(downloads[0]!.bytes)).toContain('2026-01-02,Reviewed purchase,1.23,');
  else {const workbook=new ExcelJS.Workbook();await workbook.xlsx.load(Buffer.from(downloads[0]!.bytes) as never);expect(workbook.worksheets[0]!.getCell('B2').value).toBe('Reviewed purchase');expect(workbook.worksheets[0]!.getCell('C2').value).toBe(1.23);expect(workbook.worksheets[0]!.rowCount).toBe(2);}
});
it('turns masking on and off through the component and exports the matching descriptions',async()=>{
  const {downloads}=setup(statement(),{realExport:true});await ready();edit('first','description','Account 123456789012');fireEvent.change(screen.getByTestId('export-format'),{target:{value:'csv'}});
  fireEvent.click(screen.getByTestId('redact'));fireEvent.click(screen.getByTestId('download-result'));await waitFor(()=>expect(downloads).toHaveLength(1));
  expect(new TextDecoder().decode(downloads[0]!.bytes)).toContain('********9012');
  await waitFor(()=>expect((screen.getByTestId('redact') as HTMLInputElement).disabled).toBe(false));fireEvent.click(screen.getByTestId('redact'));fireEvent.click(screen.getByTestId('download-result'));await waitFor(()=>expect(downloads).toHaveLength(2));
  expect(new TextDecoder().decode(downloads[1]!.bytes)).toContain('Account 123456789012');
});
it.each(['no-text-layer','cancelled'])('gives a next step for %s and retries from the public control',async(code)=>{
  const {run}=setup();await ready();const original=run.getMockImplementation()!;run.mockRejectedValueOnce({code});
  fireEvent.click(screen.getByRole('button',{name:manifest.content.en.ui.help!}));fireEvent.change(screen.getByTestId('date-order'),{target:{value:'dmy'}});
  expect((await screen.findByTestId('engine-error')).textContent).toBe(manifest.content.en.errorMessages[code]);
  run.mockImplementation(original);fireEvent.click(screen.getByTestId('retry'));await ready();expect(screen.queryByTestId('engine-error')).toBeNull();
});
it('reports export failures with a next step and successfully retries the download',async()=>{
  const {host}=setup();await ready();vi.mocked(host.download).mockRejectedValueOnce(new Error('disk full'));
  fireEvent.click(screen.getByTestId('download-result'));expect((await screen.findByTestId('engine-error')).textContent).toBe(manifest.content.en.errorMessages['export-failed']);
  await waitFor(()=>expect((screen.getByTestId('download-result') as HTMLButtonElement).disabled).toBe(false));fireEvent.click(screen.getByTestId('download-result'));await waitFor(()=>expect(host.download).toHaveBeenCalledTimes(2));
  expect(screen.queryByTestId('engine-error')).toBeNull();
});
it('recovers from deleting every row through Add a row and Undo',async()=>{
  const {exported}=setup(statement([row('only')]));await ready();fireEvent.click(screen.getByTestId('delete-only'));
  expect(screen.getByTestId('empty-rows').textContent).toContain(manifest.content.en.ui.emptyRows);
  fireEvent.click(screen.getByTestId('add-row'));expect(screen.getByTestId('row-inserted-1')).toBeTruthy();edit('inserted-1','description','New purchase');
  fireEvent.click(screen.getByTestId('download-result'));await waitFor(()=>expect(exported).toHaveLength(1));expect(exported[0]!.rows[0]!.description).toBe('New purchase');
  await waitFor(()=>expect((screen.getByTestId('undo') as HTMLButtonElement).disabled).toBe(false));for(let i=0;i<3;i++)fireEvent.click(screen.getByTestId('undo'));expect(screen.getByTestId('row-only')).toBeTruthy();
});
