// @vitest-environment jsdom
import React from 'react';
import { Blob as NodeBlob, File as NodeFile } from 'node:buffer';
import { webcrypto } from 'node:crypto';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryFileStore } from '@repo/core/memory';
import type { OperationResult, WorkspaceHost } from '@repo/core/contract';
import { manifest as allImages } from '../packages/tools/image-convert/src/manifest';
import { manifest as bank } from '../packages/tools/bank-pdf-to-excel/src/manifest';
import BankWorkspace from '../packages/tools/bank-pdf-to-excel/src/ui/Workspace';
import { recompute, TABLE_TYPE, type StatementTable } from '../packages/tools/bank-pdf-to-excel/src/engine/statement/public';
import ToolIsland from '../apps/web/src/components/ToolIsland';
import { WebLicense } from '../apps/web/src/license';
import { messages as m } from '../apps/web/src/messages/en';
import { LicenseStorage } from './helpers/web-license';
const images = {...allImages, actions: allImages.actions.filter(action=>action.id==='convert')};
const h=vi.hoisted(()=>({files:undefined as unknown as MemoryFileStore,worker:undefined as unknown as Worker,host:undefined as WorkspaceHost|undefined,license:undefined as unknown as WebLicense,fail:'',realBank:false,reload:vi.fn(),run:vi.fn<(...args:any[])=>Promise<OperationResult>>(),cancel:vi.fn(),dispose:vi.fn()}));
vi.mock('@repo/core/browser',()=>({getBrowserFileStore:()=>h.files,detectCapabilities:async()=>({supported:[],tier:'minimal',hardwareConcurrency:1})}));
vi.mock('@repo/core/runtime',async original=>({...await original<object>(),createEngineClient:()=>({run:(...args:unknown[])=>h.run(...args),cancelAll:h.cancel,dispose:h.dispose})}));
vi.mock('../apps/web/src/navigation',()=>({reloadPage:h.reload}));
vi.mock('../apps/web/src/license-browser',()=>({getWebLicense:()=>h.license,mountHumanCheck:vi.fn()}));
vi.mock('../apps/web/src/registry',()=>({get registry(){return [images,bank].map(manifest=>({manifest,
  createWorker:()=>{if(h.fail==='constructor')throw new Error('blocked');return h.worker;},
  loadWorkspace:async()=>{if(h.fail==='module')throw new Error('load');return {default:h.realBank?BankWorkspace:({host}:{host:WorkspaceHost})=>{h.host=host;return <div data-testid="taken-in">{host.inputs.map(ref=>ref.name).join(',')}</div>;}};}
}));}}));
beforeEach(()=>{
  vi.stubGlobal('crypto',webcrypto);vi.stubGlobal('File',NodeFile);vi.stubGlobal('Blob',NodeBlob);vi.stubGlobal('fetch',vi.fn(async()=>new Response(new Uint8Array([1]))));
  URL.createObjectURL=vi.fn(()=>`blob:test`);URL.revokeObjectURL=vi.fn();
  h.files=Object.assign(new MemoryFileStore(),{ready:Promise.resolve()});h.host=undefined;h.fail='';h.realBank=false;h.run.mockReset();h.cancel.mockReset();h.dispose.mockReset();h.reload.mockReset();history.replaceState(null,'','/');
  h.license=new WebLicense({config:null,storage:new LicenseStorage(),session:new LicenseStorage(),fetch:vi.fn()});
  const worker=new EventTarget();h.worker=Object.assign(worker,{postMessage:vi.fn((message:{kind:string})=>{if(message.kind==='init' && h.fail!=='silent')queueMicrotask(()=>worker.dispatchEvent(new MessageEvent('message',{data:{kind:h.fail==='boot'?'boot-error':'ready'}})));}),terminate:vi.fn()}) as unknown as Worker;
  HTMLDialogElement.prototype.showModal=function(){this.setAttribute('open','');};HTMLDialogElement.prototype.close=function(){this.removeAttribute('open');};
});
afterEach(()=>{cleanup();h.license.dispose();vi.restoreAllMocks();vi.unstubAllGlobals();vi.useRealTimers();});
let timestamp=1;
const pdf=()=>new NodeFile(['%PDF-1.7\n'],'statement.pdf',{lastModified:timestamp++}) as unknown as File;
const png=()=>new NodeFile([new Uint8Array([137,80,78,71,13,10,26,10])],'picture.png',{lastModified:timestamp++}) as unknown as File;
async function picker(manifest=bank) {render(<ToolIsland manifest={manifest} />);const input=screen.getByTestId('file-input') as HTMLInputElement;await waitFor(()=>expect(input.disabled).toBe(false));return input;}
it.each([bank,images])('explains exact limits before storing files for $id',async(manifest)=>{
  const input=await picker(manifest),create=manifest.id===bank.id?pdf:png;
  const oversized=create();Object.defineProperty(oversized,'size',{value:manifest.accepts.maxBytes+1});const write=vi.spyOn(h.files,'write');
  fireEvent.change(input,{target:{files:[oversized]}});await screen.findByText(/per file; 1 B over/);expect(write).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole('button',{name:m.homeRetry}));
  fireEvent.change(input,{target:{files:Array.from({length:manifest.accepts.maxFiles+1},create)}});await screen.findByText(/Takes (?:up to \d+ files|one file at a time)/);
  fireEvent.click(screen.getByRole('button',{name:m.homeRetry}));
  fireEvent.change(input,{target:{files:[new NodeFile(['unknown'],'unknown.bin')]}});await waitFor(()=>expect(screen.getByRole('alert').textContent).toBe(`${m.unsupportedFile} ${manifest.content.en.ui.unsupportedNext}`));
  expect(write).not.toHaveBeenCalled();fireEvent.click(screen.getByRole('button',{name:m.homeRetry}));fireEvent.change(input,{target:{files:[create()]}});await screen.findByTestId('taken-in');expect(h.host!.inputs).toHaveLength(1);
});
it.each(['constructor','module','boot'])('offers a working Reload action after %s startup failure',async(failure)=>{
  h.fail=failure;render(<ToolIsland manifest={images} />);
  expect((await screen.findByRole('alert')).textContent).toBe(m.failedLoad);fireEvent.click(screen.getByRole('button',{name:m.reload}));expect(h.reload).toHaveBeenCalledOnce();
  if(failure!=='constructor')expect(h.worker.terminate).toHaveBeenCalledOnce();
});
it('recovers from a worker crash after readiness and disposes the failed session',async()=>{
  await picker(images);act(()=>h.worker.dispatchEvent(new Event('error')));
  expect((await screen.findByRole('alert')).textContent).toBe(m.failedLoad);expect(h.dispose).toHaveBeenCalledOnce();expect(h.worker.terminate).toHaveBeenCalledOnce();expect(screen.getByRole('button',{name:m.reload})).toBeTruthy();
});
it.each(images.presets)('opens preset $id with its params applied and no processing',async(preset)=>{
  const ref=await h.files.write(new Uint8Array([1]),{name:'picture.png',type:'image/png'});
  render(<ToolIsland manifest={images} preset={preset} presetParams={preset.params} initialInputs={[ref]} />);await screen.findByTestId('taken-in');
  expect(h.host!.initialParams).toMatchObject(preset.params);expect(h.run).not.toHaveBeenCalled();
});
it.each([bank,images])('consumes handed-off references for $id without rereading or rewriting',async(manifest)=>{
  const ref=await h.files.write(new Uint8Array([1]),{name:'file',type:manifest.accepts.types[0]!});const read=vi.spyOn(h.files,'read'),write=vi.spyOn(h.files,'write');
  render(<ToolIsland manifest={manifest} initialInputs={[ref]} initialSource="paste" />);await screen.findByTestId('taken-in');
  expect(h.host!.inputs).toEqual([ref]);expect(h.host!.intakeSource).toBe('paste');expect(read).not.toHaveBeenCalled();expect(write).not.toHaveBeenCalled();
});
it('cancels an active parse, clears the file, and gives a next step',async()=>{
  h.realBank=true;h.run.mockImplementation(()=>new Promise(()=>{}));const input=await picker();fireEvent.change(input,{target:{files:[pdf()]}});
  await screen.findByTestId('workspace');const original=vi.spyOn(h.files,'remove');fireEvent.click(screen.getByTestId('reset'));
  expect(h.cancel).toHaveBeenCalledOnce();expect((await screen.findByTestId('cancel-notice')).textContent).toBe(bank.content.en.errorMessages.cancelled);expect(original).toHaveBeenCalled();expect(screen.queryByTestId('workspace')).toBeNull();
});
it('explains both paid entry points with payments unconfigured and continues free exports',async()=>{
  h.realBank=true;
  const table:StatementTable=recompute({version:1,minorUnitDigits:2,decimalConvention:'dot',dateOrder:'mdy',rowOrder:'chronological',openingBalance:null,closingBalance:null,columnRoles:['date','description','debit','balance'],pages:[],rows:[{id:'one',page:1,date:null,dateRaw:'',description:'Example',debit:100,credit:null,balance:null,check:'unchecked',amount:null,amountRaw:null,signSource:'separate'}],checkSummary:{status:'unavailable',ok:0,mismatch:0,inferred:0,unchecked:0,groupsChecked:0,closingBalanceMatches:null}});
  h.run.mockImplementation(async(operation)=>operation==='parse'?{outputs:[await h.files.write(new TextEncoder().encode(JSON.stringify(table)),{name:'table.json',type:TABLE_TYPE})]}:{outputs:[],summary:{exportedRows:1,totalRows:2,truncated:true}});
  const input=await picker();fireEvent.change(input,{target:{files:[pdf()]}});await screen.findByTestId('statement-grid');
  const dialog=screen.getByTestId('unlock-panel');
  const verify=async()=>{await within(dialog).findByText(m.unlockBody);expect(within(dialog).queryByTestId('pay')).toBeNull();expect(within(dialog).queryByLabelText(m.codeLabel)).toBeNull();expect(dialog.querySelectorAll('a')).toHaveLength(0);fireEvent.click(within(dialog).getByTestId('close-unlock'));};
  fireEvent.click(screen.getByTestId('redact'));fireEvent.click(screen.getByTestId('download-result'));await verify();
  await waitFor(()=>expect((screen.getByTestId('download-result') as HTMLButtonElement).disabled).toBe(false));expect(h.run.mock.calls.filter(call=>call[0]==='export')).toHaveLength(0);
  fireEvent.click(screen.getByTestId('redact'));fireEvent.click(screen.getByTestId('download-result'));await screen.findByTestId('export-notice');
  fireEvent.click(screen.getByTestId('unlock-export-all'));await verify();await waitFor(()=>expect((screen.getByTestId('download-result') as HTMLButtonElement).disabled).toBe(false));
  expect(h.run.mock.calls.filter(call=>call[0]==='export')).toHaveLength(1);expect(document.querySelector('script[src*="turnstile"]')).toBeNull();
});
it('times out a silent worker, removes its handed-off files and offers Reload',async()=>{
  vi.useFakeTimers();h.fail='silent';const ref=await h.files.write(new Uint8Array([1]),{name:'image.png',type:'image/png'});
  render(<ToolIsland manifest={images} initialInputs={[ref]} />);
  await act(async()=>{await vi.advanceTimersByTimeAsync(30000);});
  expect(screen.getByRole('alert').textContent).toBe(m.failedLoad);expect(h.worker.terminate).toHaveBeenCalledOnce();await expect(h.files.read(ref)).rejects.toMatchObject({code:'file-not-found'});
  fireEvent.click(screen.getByRole('button',{name:m.reload}));expect(h.reload).toHaveBeenCalledOnce();
});
it('keeps a crashed worker closed if storage readiness completes afterward',async()=>{
  let release!:()=>void;Object.assign(h.files,{ready:new Promise<void>(resolve=>{release=resolve;})});
  render(<ToolIsland manifest={images} />);
  await act(async()=>{await Promise.resolve();await Promise.resolve();});
  act(()=>h.worker.dispatchEvent(new Event('error')));
  await act(async()=>{release();});
  expect(screen.getByRole('alert').textContent).toBe(m.failedLoad);expect((screen.getByTestId('file-input') as HTMLInputElement).disabled).toBe(true);expect(h.worker.terminate).toHaveBeenCalledOnce();
});

it.each(['application/vnd.openxmlformats-officedocument.spreadsheetml.sheet','image/png','application/zip','application/pdf'])('downloads %s with its artifact MIME type even when storage returns an untyped file',async(type)=>{
  Object.assign(h.files,{blob:async(ref:Parameters<WorkspaceHost['download']>[0])=>new NodeFile([await h.files.read(ref)],'stored-id')});
  const input=await picker(images);fireEvent.change(input,{target:{files:[png()]}});await screen.findByTestId('taken-in');
  const ref=await h.files.write(new Uint8Array([1,2,3]),{name:'download',type});
  const click=vi.spyOn(HTMLAnchorElement.prototype,'click').mockImplementation(()=>{});
  await h.host!.download(ref);const blob=vi.mocked(URL.createObjectURL).mock.calls[0]![0] as Blob;
  expect(blob.type).toBe(type);expect(new Uint8Array(await blob.arrayBuffer())).toEqual(new Uint8Array([1,2,3]));expect(click).toHaveBeenCalledOnce();
});
it.each(['statement.xlsx','statement.csv','results.zip'])('finishes copying %s before download resolves, surviving immediate source removal',async(name)=>{
  const input=await picker(images);fireEvent.change(input,{target:{files:[png()]}});await screen.findByTestId('taken-in');
  // Independent bytes spanning multiple reads, including a short final chunk.
  const expected=Uint8Array.from({length:1_048_613},(_,index)=>index%251);
  const type=name.endsWith('.csv')?'text/csv':name.endsWith('.zip')?'application/zip':'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
  const ref=await h.files.write(expected,{name,type});
  let release!:()=>void;
  const gate=new Promise<void>(resolve=>{release=resolve;});
  const read=vi.spyOn(h.files,'read'),range=vi.spyOn(h.files,'readRange');
  // Model OPFS: every read depends on the entry still existing. Merely wrapping
  // or slicing this Blob must not turn it into a deletion-safe snapshot.
  const stored=Object.assign(new NodeBlob([expected],{type}),{
    arrayBuffer:async()=>new Uint8Array(await h.files.read(ref)).buffer,
    stream:vi.fn(()=>{
      let offset=0;
      return new ReadableStream<Uint8Array>({async pull(controller){
        if(offset===ref.bytes){await gate;controller.close();return;}
        const chunk=await h.files.readRange(ref,offset,65_536);
        offset+=chunk.length;controller.enqueue(chunk);
      }});
    }),
  });
  Object.assign(h.files,{blob:async()=>stored});
  const click=vi.spyOn(HTMLAnchorElement.prototype,'click').mockImplementation(()=>{});
  let resolved=false;
  const downloading=h.host!.download(ref).then(()=>{resolved=true;});
  try {
    await waitFor(()=>expect(range).toHaveBeenCalledTimes(17));
    expect(resolved).toBe(false);expect(click).not.toHaveBeenCalled();expect(URL.createObjectURL).not.toHaveBeenCalled();expect(read).not.toHaveBeenCalled();
  } finally {release();await downloading;}
  await h.host!.files.remove(ref.id);
  await expect(stored.arrayBuffer()).rejects.toMatchObject({code:'file-not-found'});
  read.mockClear();
  const downloaded=vi.mocked(URL.createObjectURL).mock.calls[0]![0] as Blob;
  expect(new Uint8Array(await downloaded.arrayBuffer())).toEqual(expected);
  expect(downloaded.type).toBe(type);expect(click).toHaveBeenCalledOnce();
  expect(click.mock.instances[0]).toMatchObject({download:name,href:expect.stringContaining('blob:test')});
  expect(read).not.toHaveBeenCalled();expect(stored.stream).toHaveBeenCalledOnce();
});
it('does not start a partial download when the stored stream fails',async()=>{
  const input=await picker(images);fireEvent.change(input,{target:{files:[png()]}});await screen.findByTestId('taken-in');
  const ref=await h.files.write(new Uint8Array([1,2,3]),{name:'result.csv',type:'text/csv'});
  Object.assign(h.files,{blob:async()=>Object.assign(new NodeBlob([]),{stream:()=>new ReadableStream({start(controller){controller.enqueue(new Uint8Array([1]));controller.error(new Error('file disappeared'));}})})});
  const click=vi.spyOn(HTMLAnchorElement.prototype,'click').mockImplementation(()=>{});
  await expect(h.host!.download(ref)).rejects.toEqual({code:'export-failed'});
  expect(URL.createObjectURL).not.toHaveBeenCalled();expect(click).not.toHaveBeenCalled();
});
it('keeps the memory-store fallback independent of immediate removal',async()=>{
  const input=await picker(images);fireEvent.change(input,{target:{files:[png()]}});await screen.findByTestId('taken-in');
  const expected=new Uint8Array([80,75,3,4,0,255,17]);
  const ref=await h.files.write(expected,{name:'result.zip',type:'application/zip'});
  vi.spyOn(HTMLAnchorElement.prototype,'click').mockImplementation(()=>{});
  await h.host!.download(ref);await h.host!.files.remove(ref.id);
  await expect(h.files.read(ref)).rejects.toMatchObject({code:'file-not-found'});
  const downloaded=vi.mocked(URL.createObjectURL).mock.calls[0]![0] as Blob;
  expect(new Uint8Array(await downloaded.arrayBuffer())).toEqual(expected);
});
it('never offers semantic JSON artifacts as downloads',async()=>{
  const input=await picker(images);fireEvent.change(input,{target:{files:[png()]}});await screen.findByTestId('taken-in');
  const ref=await h.files.write(new Uint8Array([1]),{name:'internal.json',type:'application/x-sheet-table+json'});
  await expect(h.host!.download(ref)).rejects.toEqual({code:'export-failed'});expect(URL.createObjectURL).not.toHaveBeenCalled();
});
it('takes in a file dropped while the tool is still starting',async()=>{
  render(<ToolIsland manifest={images} />);const input=screen.getByTestId('file-input') as HTMLInputElement;expect(input.disabled).toBe(true);
  fireEvent.drop(screen.getByTestId('box-drop-target'),{dataTransfer:{files:[png()],items:[]}});
  expect((await screen.findByTestId('taken-in')).textContent).toContain('.png');
});
