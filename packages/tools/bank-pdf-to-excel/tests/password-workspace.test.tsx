// @vitest-environment jsdom
import React from 'react';
import { afterEach, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryFileStore } from '@repo/core/memory';
import { resolveParams } from '@repo/core';
import type { OperationRequest, WorkspaceHost } from '@repo/core/contract';
import { manifest } from '../src/manifest';
import { TABLE_TYPE, PAGES_TYPE, type StatementTable } from '../src/engine/statement/public';
import Workspace from '../src/ui/Workspace';
import * as history from '../src/ui/history';

const secret='Only-here-2026',wrong='Wrong-local-2026';
const content=manifest.content.en!;
const table:StatementTable={version:1,minorUnitDigits:2,decimalConvention:'dot',dateOrder:'mdy',rowOrder:'chronological',openingBalance:null,closingBalance:null,columnRoles:['date','description','debit','balance'],rows:[{id:'first',page:1,date:'2026-01-02',dateRaw:'01/02/2026',description:'Example',debit:100,credit:null,balance:null,check:'unchecked',amount:null,amountRaw:null,signSource:'separate'}],pages:[{page:1,width:612,height:792,items:[{str:'Example',x:40,y:700,w:70,h:12}],columns:[{role:'date',xMin:0,xMax:120,rightEdge:80,source:'header'},{role:'description',xMin:120,xMax:400,rightEdge:300,source:'header'},{role:'debit',xMin:400,xMax:500,rightEdge:480,source:'header'},{role:'balance',xMin:500,xMax:612,rightEdge:590,source:'header'}]}],checkSummary:{status:'unavailable',ok:0,mismatch:0,inferred:0,unchecked:1,groupsChecked:0,closingBalanceMatches:null}};
function hostFor(id='locked',noTable=false) {
  const files=new MemoryFileStore();
  const write=vi.spyOn(files,'write');
  const run=vi.fn(async(operation:string,request:OperationRequest)=>{
    if(operation==='parse' || operation==='inspect') {
      if(!request.params.password)throw {code:'password-required'};
      if(request.params.password!==secret)throw {code:'wrong-password'};
      if(noTable && operation==='parse' && request.inputs.length===1)throw {code:'no-table-found'};
      const value=operation==='parse'?table:table.pages;
      return {outputs:[await files.write(new TextEncoder().encode(JSON.stringify(value)),{name:'result.json',type:operation==='parse'?TABLE_TYPE:PAGES_TYPE})]};
    }
    return {outputs:[await files.write(new Uint8Array([1]),{name:'statement.xlsx',type:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'})]};
  });
  const host:WorkspaceHost={manifest,locale:'en',initialParams:{password:'ignored-initial-secret'},inputs:[{id,name:'locked.pdf',type:'application/pdf',bytes:1}],intakeSource:'picker',files,run,entitlements:{has:()=>false},telemetry:{track:vi.fn()},requestUnlock:vi.fn(),download:vi.fn(),reset:vi.fn()};
  return {host,run,write};
}
function submit(value:string) {
  fireEvent.change(screen.getByLabelText(content.paramLabels.password!),{target:{value}});
  fireEvent.submit(screen.getByTestId('password-form'));
}
afterEach(()=>{cleanup();vi.restoreAllMocks();});

it('keeps a locked file pending, focuses retries, and keeps passwords out of history, storage and exports',async()=>{
  const start=vi.spyOn(history,'historyFor'),reduce=vi.spyOn(history,'historyReducer');
  const store=vi.spyOn(Storage.prototype,'setItem');
  const {host,run,write}=hostFor();const state=vi.fn();
  render(<Workspace host={host} onStateChange={state}/>);
  const field=await screen.findByLabelText(content.paramLabels.password!) as HTMLInputElement;
  expect(field.type).toBe('password');expect(field.autocomplete).toBe('off');expect(field.maxLength).toBe(256);
  expect(field.value).toBe('');await waitFor(()=>expect(document.activeElement).toBe(field));
  expect(run.mock.calls[0]![1].params).not.toHaveProperty('password');
  expect(host.inputs[0]!.id).toBe('locked');expect(host.reset).not.toHaveBeenCalled();expect(host.download).not.toHaveBeenCalled();
  await waitFor(()=>expect(state).toHaveBeenLastCalledWith('idle'));
  submit(wrong);
  expect((await screen.findByRole('alert')).textContent).toBe(content.errorMessages['wrong-password']);
  await waitFor(()=>expect(document.activeElement).toBe(screen.getByLabelText(content.paramLabels.password!)));
  expect(state.mock.calls.flat()).not.toContain('error');
  submit(secret);await screen.findByTestId('statement-grid');
  expect(screen.queryByTestId('password-form')).toBeNull();
  fireEvent.click(screen.getByTestId('swap-directions'));
  fireEvent.click(screen.getByTestId('undo'));fireEvent.click(screen.getByTestId('redo'));
  fireEvent.click(screen.getByTestId('fix-columns'));fireEvent.click(screen.getByTestId('apply-columns'));
  await screen.findByTestId('statement-grid');
  expect(run.mock.calls.filter(([op])=>op==='parse').at(-1)![1].params.password).toBe(secret);
  fireEvent.change(screen.getByTestId('date-order'),{target:{value:'dmy'}});await screen.findByTestId('statement-grid');
  expect(run.mock.calls.filter(([op])=>op==='parse').at(-1)![1].params).toEqual({dateOrder:'dmy',password:secret});
  fireEvent.click(screen.getByTestId('download-result'));await waitFor(()=>expect(host.download).toHaveBeenCalledOnce());
  expect(run.mock.calls.find(([op])=>op==='export')![1].params).not.toHaveProperty('password');
  const snapshots=[...start.mock.results,...reduce.mock.results].map(result=>result.value);
  expect(snapshots.length).toBeGreaterThan(3);
  const written=write.mock.calls.map(([bytes,metadata])=>[new TextDecoder().decode(bytes),metadata]);
  for(const value of [snapshots,written,store.mock.calls,host.initialParams,vi.mocked(host.telemetry.track).mock.calls]) {
    expect(JSON.stringify(value)).not.toContain(secret);expect(JSON.stringify(value)).not.toContain(wrong);
  }
  expect(store).not.toHaveBeenCalled();
  expect(localStorage.length).toBe(0);expect(sessionStorage.length).toBe(0);
});

it('reuses the password for inspect after no table is found and when applying columns',async()=>{
  const {host,run}=hostFor('locked',true);render(<Workspace host={host}/>);
  await screen.findByTestId('password-form');submit(secret);
  await screen.findByTestId('fix-columns');
  expect(run.mock.calls.find(([op])=>op==='inspect')![1].params).toEqual({password:secret});
  expect(screen.queryByTestId('password-form')).toBeNull();
  fireEvent.click(screen.getByTestId('fix-columns'));fireEvent.click(screen.getByTestId('apply-columns'));
  await screen.findByTestId('statement-grid');
  expect(run.mock.calls.filter(([op])=>op==='parse').at(-1)![1].params.password).toBe(secret);
});

it('forgets the password when a file is replaced or removed and ignores URL passwords',async()=>{
  const schema=Object.assign({},...manifest.operations.map(operation=>operation.params));
  expect(resolveParams(schema,{},new URLSearchParams(`password=${secret}`)).password).toBe('');
  const first=hostFor(),second=hostFor('replacement');
  const view=render(<Workspace host={first.host}/>);
  await screen.findByTestId('password-form');submit(secret);await screen.findByTestId('statement-grid');
  view.rerender(<Workspace host={second.host}/>);
  await screen.findByTestId('password-form');
  expect(second.run.mock.calls[0]![1].params).not.toHaveProperty('password');
  expect((screen.getByLabelText(content.paramLabels.password!) as HTMLInputElement).value).toBe('');
  fireEvent.change(screen.getByLabelText(content.paramLabels.password!),{target:{value:secret}});
  fireEvent.click(screen.getByTestId('reset'));expect(second.host.reset).toHaveBeenCalledOnce();
  view.unmount();render(<Workspace host={first.host}/>);
  await screen.findByTestId('password-form');
  expect(first.run.mock.calls.at(-1)![1].params).not.toHaveProperty('password');
});
