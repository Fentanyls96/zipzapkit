// @vitest-environment jsdom
import React from 'react';
import { webcrypto } from 'node:crypto';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import type { ArtifactRef, JsonValue, WorkspaceHost } from '@repo/core/contract';
import { MemoryFileStore, RejectingAssetLoader, StaticEntitlements } from '@repo/core/memory';
import Workspace from '../packages/tools/sheet-kit/src/ui/Workspace';
import { manifest } from '../packages/tools/sheet-kit/src/manifest';
import { engine } from '../packages/tools/sheet-kit/src/engine';
import { CSV, TSV } from '../packages/tools/sheet-kit/src/engine/tables';
const u=manifest.content.en.ui,l=manifest.content.en.paramLabels;
beforeEach(()=>vi.stubGlobal('crypto',webcrypto));afterEach(()=>{cleanup();vi.unstubAllGlobals();});
async function setup(mode:string,options:Record<string,JsonValue>={},body='id,name\n001,Ada\n002,Bo\n'){
  const files=new MemoryFileStore();let inputs:ArtifactRef[]=[await files.write(new TextEncoder().encode(mode==='json-csv'?'[{"id":"001","name":"Ada"}]':body),{type:mode==='json-csv'?'application/json':mode==='table-csv'&&body.includes('\t')?TSV:CSV,name:mode==='json-csv'?'one.json':'one.csv'})];
  if(mode==='combine'||mode==='combine-sheets')inputs.push(await files.write(new TextEncoder().encode('id,name\n003,Cy\n'),{type:CSV,name:'two.csv'}));
  if(mode==='xlsx-csv'||mode==='combine-sheets')inputs=(await engine.operations['csv-xlsx']!({inputs,params:{}},{files,assets:new RejectingAssetLoader(),entitlements:new StaticEntitlements(),capabilities:{supported:[],tier:'minimal',hardwareConcurrency:1},signal:{aborted:false},report:()=>{}})).outputs;
  const host:WorkspaceHost={manifest,locale:'en',initialParams:{mode:mode==='combine-sheets'?'combine':mode,...options},inputs,intakeSource:'drop',files,entitlements:new StaticEntitlements(),telemetry:{track:vi.fn()},requestUnlock:vi.fn(),download:vi.fn(async()=>{}),reset:vi.fn(),run:vi.fn(async(id,request,progress)=>engine.operations[id]!(request,{files,assets:new RejectingAssetLoader(),entitlements:new StaticEntitlements(),capabilities:{supported:[],tier:'minimal',hardwareConcurrency:1},signal:{aborted:false},report:p=>progress?.(p)}))};
  const state=vi.fn(),view=render(<Workspace host={host} onStateChange={state}/>);await waitFor(()=>expect(screen.queryByText(u.loading!)).toBeNull());return {host,files,state,...view};
}
it.each(['csv-xlsx','combine','clean','split'])('runs %s on request and follows with Download',async mode=>{
  const {host,state}=await setup(mode);expect(vi.mocked(host.run).mock.calls.every(call=>call[0]==='inspect')).toBe(true);
  const label=mode==='combine'?/Combine \d+ tables?/:mode==='clean'?u['buttonPlain.clean']:mode==='split'?/Split into \d+ files?/:mode==='xlsx-csv'?/Make \d+ CSV files?/:u['buttonPlain.csv-xlsx'];
  fireEvent.click(screen.getByRole('button',{name:label!}));await waitFor(()=>expect(state).toHaveBeenCalledWith('done'));
  const button=await screen.findByRole('button',{name:u.download!});fireEvent.click(button);expect(host.download).toHaveBeenCalledOnce();expect(host.run).toHaveBeenCalledWith(mode,expect.objectContaining({inputs:host.inputs}),expect.any(Function));
});
it('shows Look inside and refreshes without converting',async()=>{
  const {host}=await setup('inspect');expect(screen.getByRole('status').textContent).toBe('2 rows, 2 columns');expect(screen.getByText(/Detected: UTF-8, Comma/)).toBeTruthy();fireEvent.click(screen.getByRole('button',{name:u['buttonPlain.inspect']!}));await waitFor(()=>expect(host.run).toHaveBeenCalledTimes(2));expect(screen.queryByRole('button',{name:u.download!})).toBeNull();
});
it('shows cleanup counts and exports chosen columns, then clears the result when choices change',async()=>{
  const {host,files}=await setup('clean',{},'id,name\n 001 , Ada \n001,Ada\n,\n002,Bo\n');const remove=vi.spyOn(files,'remove');
  fireEvent.click(screen.getByText(u.columnsLabel!));fireEvent.click(screen.getByLabelText('name'));fireEvent.click(screen.getByRole('button',{name:u['buttonPlain.clean']!}));await screen.findByRole('button',{name:u.download!});await screen.findByText('1 row trimmed');
  expect(screen.getAllByText('1 duplicate removed').length).toBeGreaterThan(0);expect(screen.getByText('1 empty row removed')).toBeTruthy();expect(vi.mocked(host.run).mock.calls.find(call=>call[0]==='clean')![1].params.columns).toBe('["#0"]');
  fireEvent.click(screen.getByLabelText(l.trim!));expect(screen.getByRole('button',{name:u['buttonPlain.clean']!})).toBeTruthy();expect(remove).toHaveBeenCalled();
});
it('offers visible encoding, delimiter and quote overrides and reports bad encodings',async()=>{
  const {host}=await setup('csv-xlsx');fireEvent.change(screen.getByLabelText(l.encoding!),{target:{value:'windows-1251'}});await screen.findByText(u.encodingOverride!);expect(vi.mocked(host.run).mock.calls.at(-1)![1].params.encoding).toBe('windows-1251');
  fireEvent.change(screen.getByLabelText(l.delimiter!),{target:{value:';'}});await waitFor(()=>expect(vi.mocked(host.run).mock.calls.at(-1)![1].params.delimiter).toBe(';'));
  fireEvent.change(screen.getByLabelText(l.quote!),{target:{value:"'"}});await waitFor(()=>expect(vi.mocked(host.run).mock.calls.at(-1)![1].params.quote).toBe("'"));
});
it('enables detection only on request and sends split choices',async()=>{
  const first=await setup('csv-xlsx');const checkbox=screen.getByLabelText(l.detectTypes!) as HTMLInputElement;expect(checkbox.checked).toBe(false);fireEvent.click(checkbox);fireEvent.click(screen.getByRole('button',{name:/Convert to Excel|Make \d+ CSV files?/}));await screen.findByRole('button',{name:u.download!});expect(vi.mocked(first.host.run).mock.calls.find(call=>call[0]==='csv-xlsx')![1].params.detectTypes).toBe(true);first.unmount();
  const second=await setup('split');fireEvent.change(screen.getByLabelText(l.splitMode!),{target:{value:'value'}});fireEvent.change(screen.getByLabelText(l.column!),{target:{value:'#1'}});fireEvent.click(screen.getByRole('button',{name:/Split (CSV|into \d+ files?)/}));await screen.findByRole('button',{name:u.download!});expect(vi.mocked(second.host.run).mock.calls.find(call=>call[0]==='split')![1].params).toMatchObject({splitMode:'value',column:'#1'});
});
it('virtualises rows and columns while retaining counts and column types',async()=>{
  const columns=Array.from({length:20},(_,n)=>'column'+n),body=columns.join(',')+'\n'+Array.from({length:300},(_,row)=>columns.map((_,col)=>String(row*20+col)).join(',')).join('\n');
  await setup('inspect',{},body);await waitFor(()=>expect(screen.queryByText(u.counting!)).toBeNull());expect(screen.getByRole('status').textContent).toBe('300 rows, 20 columns');
  const preview=screen.getByRole('region',{name:u.preview!});expect(preview.querySelectorAll('tbody td').length).toBeLessThan(150);expect(preview.querySelectorAll('th[scope=col]')).toHaveLength(8);
  fireEvent.scroll(preview,{target:{scrollTop:48+32*100,scrollLeft:160*10}});expect(screen.getByRole('columnheader',{name:/column10/})).toBeTruthy();expect(preview.querySelector('tbody tr[aria-rowindex]')?.getAttribute('aria-rowindex')).toBe('102');
});
it('shows the mismatched table and columns, retries and cancels through the host',async()=>{
  const {host}=await setup('combine');const original=host.run;vi.mocked(host.run).mockImplementationOnce(async()=>{throw {code:'column-mismatch',detail:{table:'two.csv',expected:['id','name'],found:['name','id']}};});fireEvent.click(screen.getByRole('button',{name:/Combine \d+ (tables?|sheets?)/}));await screen.findByRole('alert');expect(screen.getByText(/Columns differ in two.csv/)).toBeTruthy();
  let done!:(value:{outputs:ArtifactRef[]})=>void;vi.mocked(host.run).mockImplementationOnce(()=>new Promise(resolve=>{done=resolve;}));fireEvent.click(screen.getByRole('button',{name:/Combine \d+ (tables?|sheets?)/}));fireEvent.click(screen.getByRole('button',{name:u.cancel!}));expect(host.reset).toHaveBeenCalledOnce();await act(async()=>done({outputs:[]}));
});
it('changes file order and sheet selection without losing local refs',async()=>{
  const {host}=await setup('combine');fireEvent.click(screen.getAllByRole('button',{name:u.moveDown!})[0]!);await waitFor(()=>expect(screen.queryByText(u.loading!)).toBeNull());fireEvent.click(screen.getByRole('button',{name:/Combine \d+ (tables?|sheets?)/}));await screen.findByRole('button',{name:u.download!});expect(vi.mocked(host.run).mock.calls.find(call=>call[0]==='combine')![1].inputs.map(ref=>ref.name)).toEqual(['two.csv','one.csv']);
});
it('combines workbook sheets and exports only the checked sheet',async()=>{
  const first=await setup('combine-sheets');fireEvent.click(screen.getByRole('button',{name:/Combine \d+ (tables?|sheets?)/}));await waitFor(()=>expect(first.state).toHaveBeenCalledWith('done'));const combined=vi.mocked(first.host.run).mock.calls.find(call=>call[0]==='combine');expect(combined![1].inputs).toHaveLength(1);expect(screen.getByRole('status').textContent).toBe('3 rows, 2 columns');first.unmount();
  const second=await setup('combine-sheets',{mode:'xlsx-csv'});expect(screen.queryByLabelText(l.mode!)).toBeNull();fireEvent.click(screen.getByText(u.sheetsLabel!));fireEvent.click(screen.getByLabelText('one'));fireEvent.click(screen.getByRole('button',{name:/Convert to Excel|Make \d+ CSV files?/}));await waitFor(()=>expect(second.state).toHaveBeenCalledWith('done'));expect(JSON.parse(String(vi.mocked(second.host.run).mock.calls.filter(call=>call[0]==='xlsx-csv').at(-1)![1].params.sheets))).toHaveLength(1);expect(screen.getByRole('status').textContent).toBe('1 row, 2 columns');
});
it('uses the TSV preset choices for a tab-separated input',async()=>{
  const preset=manifest.presets.find(item=>item.id==='tsv-to-csv')!;const {host,state}=await setup('table-csv',preset.params,'id\tname\n001\tAda\n');expect(screen.getByText(/Detected: UTF-8, Tab/)).toBeTruthy();await waitFor(()=>expect(state).toHaveBeenCalledWith('done'));expect(vi.mocked(host.run).mock.calls.find(call=>call[0]==='table-csv')![1].params.delimiter).toBe('\t');
});

it('prepares a fresh TSV conversion when the CSV text choice changes', async () => {
  const preset = manifest.presets.find(item => item.id === 'tsv-to-csv')!;
  const { host, files } = await setup('table-csv', preset.params, 'name\tphone\nCedar\t+86 138 0013 8000\n');
  await screen.findByRole('button', { name: u.download! });
  expect((screen.getByRole('radio', { name: 'Protect for spreadsheets' }) as HTMLInputElement).checked).toBe(true);
  fireEvent.click(screen.getByRole('radio', { name: 'Keep exactly' }));
  const download = await screen.findByRole('button', { name: u.download! });
  fireEvent.click(download);
  const ref = vi.mocked(host.download).mock.calls[0]![0];
  expect(new TextDecoder().decode(await files.read(ref))).toBe('name,phone\r\nCedar,+86 138 0013 8000\r\n');
  expect(vi.mocked(host.run).mock.calls.filter(([id]) => id === 'table-csv').at(-1)![1].params.keepText).toBe(true);
});

it('prepares Excel to CSV automatically and leaves downloading explicit',async()=>{const {host}=await setup('xlsx-csv');const button=await screen.findByRole('button',{name:u.download!});expect(vi.mocked(host.run).mock.calls.filter(([id])=>id==='xlsx-csv')).toHaveLength(1);expect(host.download).not.toHaveBeenCalled();fireEvent.click(button);await waitFor(()=>expect(host.download).toHaveBeenCalledOnce());});
