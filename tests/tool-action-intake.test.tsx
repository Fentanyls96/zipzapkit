// @vitest-environment jsdom
import { isIndependentAction } from '@repo/core';
import React from 'react';
import { File as NodeFile } from 'node:buffer';
import { webcrypto } from 'node:crypto';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryFileStore } from '@repo/core/memory';
import type { WorkspaceHost } from '@repo/core/contract';
import ToolIsland from './helpers/tool-island';
import { manifest } from '../packages/tools/pdf-kit/src/manifest';
import { messages as m } from '../apps/web/src/messages/en';
import { toolCatalog } from '../apps/web/src/catalog';
import { preselectedAction } from '../apps/web/src/preselection';
const h=vi.hoisted(()=>({files:undefined as unknown as MemoryFileStore,host:undefined as WorkspaceHost|undefined,worker:undefined as unknown as EventTarget & {postMessage:ReturnType<typeof vi.fn>;terminate:ReturnType<typeof vi.fn>}}));
vi.mock('@repo/core/browser',()=>({getBrowserFileStore:()=>h.files,detectCapabilities:async()=>({supported:[],tier:'minimal',hardwareConcurrency:1})}));
vi.mock('../apps/web/src/registry',()=>({get registry(){return toolCatalog.map(({manifest})=>({manifest,createWorker:()=>h.worker,loadWorkspace:async()=>({default:({host}:{host:WorkspaceHost})=>{h.host=host;return <div data-testid="pdf-host"/>;}})}));}}));
vi.mock('../apps/web/src/license-browser',()=>({getWebLicense:()=>({start:async()=>{},getSnapshot:()=>({features:[],expiresAt:null}),connectWorker:()=>()=>{},has:()=>false,beginProcessing:async()=>()=>{}})}));
beforeEach(()=>{
  vi.stubGlobal('crypto',webcrypto);h.files=Object.assign(new MemoryFileStore(),{ready:Promise.resolve()});h.host=undefined;history.replaceState(null,'','/pdf-kit/');
  const target=new EventTarget();h.worker=Object.assign(target,{postMessage:vi.fn(message=>{if(message.kind==='init')queueMicrotask(()=>target.dispatchEvent(new MessageEvent('message',{data:{kind:'ready'}})));}),terminate:vi.fn()});
  HTMLDialogElement.prototype.close=vi.fn();HTMLDialogElement.prototype.showModal=vi.fn();
});
afterEach(()=>{cleanup();vi.unstubAllEnvs();vi.unstubAllGlobals();vi.restoreAllMocks();});
it('keeps a tool drop in the box until an action is selected, retaining refs and params',async()=>{
  history.replaceState(null,'','/pdf-kit/?scale=2');render(<ToolIsland manifest={manifest}/>);await screen.findByText(m.ready);
  const file=new NodeFile(['%PDF-1.7'],'test.pdf') as unknown as File,read=vi.spyOn(file,'arrayBuffer'),write=vi.spyOn(h.files,'write');fireEvent.drop(screen.getByTestId('box-drop-target'),{dataTransfer:{files:[file]}});
  const button=await screen.findByRole('button',{name:'Split PDF'});expect(button.closest('.box-label')).toBeTruthy();await waitFor(() => expect(document.activeElement).toBe(document.querySelector('.action-picker button')));expect(screen.getByTestId('file-strip').textContent).toContain('test.pdf');expect(h.host).toBeUndefined();expect(h.worker.postMessage).toHaveBeenCalledTimes(1);
  fireEvent.click(button);await screen.findByTestId('pdf-host');expect(h.host!.initialParams).toMatchObject({mode:'split',scale:2});expect(h.host!.inputs).toHaveLength(1);expect(read).toHaveBeenCalledOnce();expect(write).toHaveBeenCalledOnce();
});
it('opens the only matching action for images and respects preset choices',async()=>{
  render(<ToolIsland manifest={manifest} presetParams={{pageSize:'letter',margin:24}}/>);await screen.findByText(m.ready);
  const file=new NodeFile([new Uint8Array([137,80,78,71,13,10,26,10])],'test.png') as unknown as File;fireEvent.drop(screen.getByTestId('box-drop-target'),{dataTransfer:{files:[file]}});await screen.findByTestId('pdf-host');expect(h.host!.initialParams).toMatchObject({mode:'from-images',pageSize:'letter',margin:24});
});
it('keeps format choices from a PDF preset when selecting its image action',async()=>{
  render(<ToolIsland manifest={manifest} presetParams={{mode:'images',format:'image/jpeg'}}/>);await screen.findByText(m.ready);
  fireEvent.drop(screen.getByTestId('box-drop-target'),{dataTransfer:{files:[new NodeFile(['%PDF-1.7'],'test.pdf') as unknown as File]}});await screen.findByTestId('pdf-host');expect(h.host!.initialParams).toMatchObject({mode:'images',format:'image/jpeg'});
});

const presets=toolCatalog.flatMap(({manifest})=>manifest.presets.map(preset=>({manifest,preset})));
let timestamp=1;
function acceptedFile(type:string) {
  const names:Record<string,string>={'video/mp4':'test.mp4','audio/wav':'test.wav','application/x-subrip':'test.srt','text/vtt':'test.vtt','text/plain':'test.txt','application/pdf':'test.pdf','application/rtf':'test.rtf','image/svg+xml':'test.svg','image/png':'test.png','image/jpeg':'test.jpg','text/csv':'test.csv','text/markdown':'test.md','application/zip':'test.zip','application/vnd.openxmlformats-officedocument.wordprocessingml.document':'test.docx','application/vnd.openxmlformats-officedocument.spreadsheetml.sheet':'test.xlsx','application/json':'test.json','application/yaml':'test.yaml','application/xml':'test.xml','text/tab-separated-values':'test.tsv','text/html':'test.html','application/epub+zip':'test.epub','application/vnd.openxmlformats-officedocument.presentationml.presentation':'test.pptx','application/vnd.oasis.opendocument.text':'test.odt','application/x-ipynb+json':'test.ipynb'};
  return new NodeFile(['test'],names[type]??'test.bin',{lastModified:timestamp++}) as unknown as File;
}
it.each([
  ['pdf-kit','pdf-to-text','text'],
  ['image-convert','jpg-to-png','convert'],
  ['sheet-kit','csv-to-json','csv-json'],
])('counts the %s shell journey without counting preparation operations or leaking files',async(tool,slug,actionId)=>{
  vi.stubEnv('DEV',false);vi.stubEnv('MODE','production');vi.stubEnv('VITEST','');
  const beacon=vi.fn();Object.defineProperty(navigator,'sendBeacon',{configurable:true,value:beacon});
  vi.stubGlobal('matchMedia',()=>({matches:false}));
  const manifest=toolCatalog.find(entry=>entry.manifest.id===tool)!.manifest,preset=manifest.presets.find(preset=>preset.slug===slug)!,action=manifest.actions.find(action=>action.id===actionId)!;
  history.replaceState(null,'',`/${slug}/`);render(<ToolIsland manifest={manifest} preset={preset} presetParams={preset.params}/>);await screen.findByText(m.ready);
  fireEvent.change(screen.getByTestId('file-input'),{target:{files:[acceptedFile(action.accepts[0]!)]}});await screen.findByTestId('pdf-host');
  const output=await h.files.write(new TextEncoder().encode('result'),{name:'confidential-output.txt',type:'text/plain'});
  async function run(operation:string,params:Record<string,string>) {
    await act(async()=>{
      const previous=h.worker.postMessage.mock.calls.length;
      const promise=h.host!.run(operation,{inputs:h.host!.inputs,params});
      await waitFor(()=>expect(h.worker.postMessage.mock.calls.slice(previous).some(([message])=>message.operation===operation)).toBe(true));
      const message=h.worker.postMessage.mock.calls.slice(previous).find(([message])=>message.operation===operation)![0];
      h.worker.dispatchEvent(new MessageEvent('message',{data:{channel:'engine',kind:'result',id:message.id,result:{outputs:operation===action.operation?[output]:[]}}}));
      await promise;
    });
  }
  await run('inspect',{});await run('capabilities',{});await run('preview',{});
  await run(action.operation,preset.params as Record<string,string>);
  await run('bundle',{});
  vi.spyOn(HTMLAnchorElement.prototype,'click').mockImplementation(()=>{});URL.createObjectURL=vi.fn(()=>'blob:local');URL.revokeObjectURL=vi.fn();
  await h.host!.download(output);
  expect(beacon.mock.calls.map(([,body])=>JSON.parse(body))).toEqual(['intake','operation_success','download'].map(e=>({e,t:tool,a:actionId,p:slug,r:'',m:'computer',b:'dev'})));
  expect(JSON.stringify(beacon.mock.calls)).not.toMatch(/confidential|test\.(?:pdf|jpg|csv)|bytes|size/);
});
const filePresets = presets.filter(({ manifest, preset }) => manifest.actions.find(action => action.presetId === preset.id)?.minFiles !== 0);
const noFilePresets = presets.filter(preset => !filePresets.includes(preset));
it.each(noFilePresets)('opens $preset.slug without files or a run before input', async ({manifest, preset}) => {
  const action = preselectedAction(manifest, preset, preset.params, new URLSearchParams());
  expect(action?.minFiles).toBe(0);
  history.replaceState(null, '', `/${preset.slug}/?text=private-query&ecc=H`);
  render(<ToolIsland manifest={manifest} preset={preset} presetParams={preset.params}/>);
  await screen.findByTestId('pdf-host');
  expect(h.host!.inputs).toEqual([]);
  expect(h.host!.initialParams).toMatchObject({ text: '', ecc: 'H' });
  expect(h.worker.postMessage).toHaveBeenCalledTimes(1);
  expect(screen.queryByText(m.actionChoice)).toBeNull();
});
it.each(filePresets)('opens $preset.slug directly after an accepted drop, with no operation before intake',async({manifest,preset})=>{
  const action=preselectedAction(manifest,preset,preset.params,new URLSearchParams());expect(action).toBeDefined();
  render(<ToolIsland manifest={manifest} preset={preset} presetParams={preset.params}/>);await screen.findByText(m.ready);
  expect(h.host).toBeUndefined();expect(h.worker.postMessage).toHaveBeenCalledTimes(1);
  const files=Array.from({length:action!.minFiles},()=>acceptedFile(action!.accepts[0]!));
  fireEvent.drop(screen.getByTestId('box-drop-target'),{dataTransfer:{files}});
  // Several files for a one-file-at-a-time action open the shared batch workspace instead of the tool's own.
  if(files.length>1&&isIndependentAction(manifest.id,action!.id)){await screen.findByLabelText(manifest.content.en.ui[`action.${action!.id}`]!);expect(screen.queryByText(m.actionChoice)).toBeNull();return;}
  await screen.findByTestId('pdf-host');
  expect(h.host!.initialParams).toMatchObject(preset.params);expect(h.host!.inputs).toHaveLength(files.length);
  expect(h.worker.postMessage).toHaveBeenCalledTimes(1);expect(screen.queryByText(m.actionChoice)).toBeNull();
});
it.each(['merge','images','extract'])('honours ?action=%s only after files are chosen',async(id)=>{
  history.replaceState(null,'',`/pdf-kit/?action=${id}&scale=2`);render(<ToolIsland manifest={manifest}/>);await screen.findByText(m.ready);
  expect(h.host).toBeUndefined();expect(h.worker.postMessage).toHaveBeenCalledTimes(1);
  const action=manifest.actions.find(a=>a.id===id)!;
  fireEvent.change(screen.getByTestId('file-input'),{target:{files:Array.from({length:action.minFiles},()=>acceptedFile('application/pdf'))}});
  await screen.findByTestId('pdf-host');expect(h.host!.initialParams).toMatchObject({...action.params,scale:2});
});
it('shows the matching actions when the preset rejects the complete selection',async()=>{
  const preset=manifest.presets.find(p=>p.id==='merge-pdf')!;
  render(<ToolIsland manifest={manifest} preset={preset}/>);await screen.findByText(m.ready);
  fireEvent.drop(screen.getByTestId('box-drop-target'),{dataTransfer:{files:[acceptedFile('application/pdf')]}});
  await screen.findByRole('button',{name:'Split PDF'});expect(h.host).toBeUndefined();
});
it('lets ?action override a preset action while preserving independent options',async()=>{
  const doc=toolCatalog.find(({manifest})=>manifest.id==='doc-text')!.manifest,preset=doc.presets.find(p=>p.id==='docx-to-text')!;
  history.replaceState(null,'','/docx-to-text/?action=md');render(<ToolIsland manifest={doc} preset={preset}/>);await screen.findByText(m.ready);
  fireEvent.drop(screen.getByTestId('box-drop-target'),{dataTransfer:{files:[acceptedFile(doc.accepts.types[0]!)]}});
  await screen.findByTestId('pdf-host');expect(h.host!.initialParams).toMatchObject({mode:'word',format:'md'});
});
it.each([
  {tool:'image-convert',preset:'crop-image',action:'convert',params:{mode:'convert'}},
  {tool:'pdf-kit',preset:'delete-pdf-pages',action:'organise',params:{mode:'organise',intent:'all'}},
])('clears the previous preset mode and intent for ?action=$action',async({tool,preset:slug,action,params})=>{
  const manifest=toolCatalog.find(entry=>entry.manifest.id===tool)!.manifest,preset=manifest.presets.find(p=>p.id===slug)!;
  history.replaceState(null,'',`/${slug}/?action=${action}`);render(<ToolIsland manifest={manifest} preset={preset}/>);await screen.findByText(m.ready);
  const selected=manifest.actions.find(a=>a.id===action)!;fireEvent.drop(screen.getByTestId('box-drop-target'),{dataTransfer:{files:[acceptedFile(selected.accepts[0]!)]}});
  await screen.findByTestId('pdf-host');expect(h.host!.initialParams).toMatchObject(params);
});

it('groups mixed files on tool pages, appends picker files, and imports only chosen group',async()=>{
  render(<ToolIsland manifest={manifest}/>);await screen.findByText(m.ready);
  const pdf=acceptedFile('application/pdf'),image=acceptedFile('image/png'),other=acceptedFile('image/png'),read=vi.spyOn(pdf,'arrayBuffer'),write=vi.spyOn(h.files,'write');
  fireEvent.drop(screen.getByTestId('box-drop-target'),{dataTransfer:{files:[pdf,image]}});await screen.findByRole('button',{name:'All 2 files'});expect(write).not.toHaveBeenCalled();
  fireEvent.change(screen.getByTestId('file-input'),{target:{files:[pdf,other]}});await screen.findByRole('button',{name:'All 3 files'});
  fireEvent.click(screen.getByRole('button',{name:'1 PDF'}));fireEvent.click(screen.getByRole('button',{name:'Split PDF'}));await screen.findByTestId('pdf-host');
  expect(h.host!.inputs).toHaveLength(1);expect(write).toHaveBeenCalledTimes(1);expect(read).toHaveBeenCalledOnce();
});
it('asks before replacing a single-file workspace and keeps the current action after confirmation',async()=>{
  render(<ToolIsland manifest={manifest} presetParams={{mode:'split'}}/>);await screen.findByText(m.ready);
  fireEvent.change(screen.getByTestId('file-input'),{target:{files:[acceptedFile('application/pdf')]}});await screen.findByTestId('pdf-host');const original=h.host!.inputs[0]!;
  const next=acceptedFile('application/pdf'),write=vi.spyOn(h.files,'write');fireEvent.drop(document,{dataTransfer:{files:[next]}});await screen.findByRole('alertdialog',{name:m.replaceQuestion});expect(write).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole('button',{name:m.replaceCancel}));expect(h.host!.inputs[0]).toBe(original);
  fireEvent.drop(document,{dataTransfer:{files:[next]}});fireEvent.click(await screen.findByRole('button',{name:m.replaceConfirm}));await waitFor(()=>expect(h.host!.inputs[0]!.id).not.toBe(original.id));expect(h.host!.initialParams.mode).toBe('split');
  await expect(h.files.read(original)).rejects.toMatchObject({code:'file-not-found'});
});
it('adds to a merge workspace without rereading or rewriting existing inputs',async()=>{
  render(<ToolIsland manifest={manifest} presetParams={{mode:'merge',pageSize:'letter',margin:24}}/>);await screen.findByText(m.ready);
  const a=acceptedFile('application/pdf'),b=acceptedFile('application/pdf'),read=vi.spyOn(a,'arrayBuffer');fireEvent.change(screen.getByTestId('file-input'),{target:{files:[a,b]}});await screen.findByTestId('pdf-host');const refs=h.host!.inputs,write=vi.spyOn(h.files,'write');read.mockClear();
  fireEvent.drop(document,{dataTransfer:{files:[acceptedFile('image/png'),a]}});await waitFor(()=>expect(h.host!.inputs).toHaveLength(3));expect(h.host!.inputs.slice(0,2)).toEqual(refs);expect(read).not.toHaveBeenCalled();expect(write).toHaveBeenCalledOnce();expect(h.host!.initialParams).toMatchObject({mode:'merge',pageSize:'letter',margin:24});
});
it('keeps the picker available to add PDFs to an upgrade batch without a replacement prompt',async()=>{
  render(<ToolIsland manifest={manifest} presetParams={{mode:'compress',compression:'strong'}}/>);await screen.findByText(m.ready);
  fireEvent.change(screen.getByTestId('file-input'),{target:{files:[acceptedFile('application/pdf')]}});await screen.findByTestId('pdf-host');
  const first=h.host!.inputs[0]!,read=vi.spyOn(h.files,'read'),write=vi.spyOn(h.files,'write');
  fireEvent.change(screen.getByTestId('file-input'),{target:{files:[acceptedFile('application/pdf')]}});
  await waitFor(()=>expect(h.host!.inputs).toHaveLength(2));
  expect(h.host!.inputs[0]).toEqual(first);expect(h.host!.initialParams).toMatchObject({mode:'compress',compression:'strong'});
  expect(screen.queryByRole('alertdialog')).toBeNull();expect(read).not.toHaveBeenCalled();expect(write).toHaveBeenCalledOnce();
});
it('runs independent files through one shared worker request and exposes explicit ZIP and per-file downloads',async()=>{
  const doc=toolCatalog.find(entry=>entry.manifest.id==='doc-text')!.manifest;
  render(<ToolIsland manifest={doc} presetParams={{mode:'word',format:'text'}}/>);await screen.findByText(m.ready);
  const inputs=[acceptedFile(doc.accepts.types[0]!),acceptedFile(doc.accepts.types[0]!)],download=vi.spyOn(HTMLAnchorElement.prototype,'click').mockImplementation(()=>{});URL.createObjectURL=vi.fn(()=> 'blob:local');URL.revokeObjectURL=vi.fn();
  fireEvent.change(screen.getByTestId('file-input'),{target:{files:inputs}});
  await waitFor(()=>expect(h.worker.postMessage.mock.calls.some(([message])=>message.operation==='__for-each')).toBe(true));
  const message=h.worker.postMessage.mock.calls.map(([message])=>message).find(message=>message.operation==='__for-each');expect(message.request.params.operation).toBe('word');expect(message.request.inputs).toHaveLength(2);
  expect(document.querySelector('.step-question')?.textContent).toBe(m.batchQuestion.replace('{format}','text'));expect(document.querySelector('.step-outcome')?.textContent).toContain('2 text results');expect(download).not.toHaveBeenCalled();
  const ref=await h.files.write(new TextEncoder().encode('words'),{name:'first.txt',type:'text/plain'}),zip=await h.files.write(new Uint8Array(),{name:'results.zip',type:'application/zip'});
  await act(async()=>{h.worker.dispatchEvent(new MessageEvent('message',{data:{channel:'engine',kind:'result',id:message.id,result:{outputs:[ref,zip],summary:{completed:1,failed:1,archive:zip.id,files:[{input:message.request.inputs[0].id,outputs:[ref.id]},{input:message.request.inputs[1].id,outputs:[],error:'document-invalid'}]}}}}));});
  const button=await screen.findByRole('button',{name:m.batchZip});expect(button.classList.contains('primary')).toBe(true);expect(button.parentElement!.className).toBe('tool-side-foot');expect(download).not.toHaveBeenCalled();expect(screen.getByRole('button',{name:'Download first.txt'})).toBeTruthy();expect(document.querySelector('.step-outcome')?.textContent).toContain('1 text result');
  fireEvent.click(button);await waitFor(()=>expect(download).toHaveBeenCalledOnce());
});
it('keeps the skipped-file line when a preset opens supported files directly',async()=>{
 render(<ToolIsland manifest={manifest} presetParams={{mode:'text'}}/>);await screen.findByText(m.ready);
 const bad=new NodeFile(['unreadable'],'photo.heic') as unknown as File,read=vi.spyOn(bad,'arrayBuffer');fireEvent.change(screen.getByTestId('file-input'),{target:{files:[acceptedFile('application/pdf'),bad]}});await screen.findByTestId('pdf-host');
 expect(document.querySelector('.selection-skipped')?.textContent).toBe("Can't open 1 file: photo.heic");expect(h.host!.inputs).toHaveLength(1);expect(read).not.toHaveBeenCalled();
});
it('hands an image group to another tool and retires the previous worker without reading the PDF',async()=>{
 render(<ToolIsland manifest={manifest}/>);await screen.findByText(m.ready);
 const pdf=acceptedFile('application/pdf'),image=acceptedFile('image/png'),read=vi.spyOn(pdf,'arrayBuffer'),write=vi.spyOn(h.files,'write');
 fireEvent.change(screen.getByTestId('file-input'),{target:{files:[pdf,image]}});fireEvent.click(await screen.findByRole('button',{name:'1 image'}));fireEvent.click(screen.getByRole('button',{name:'Convert images'}));
 await screen.findByTestId('pdf-host');expect(h.host!.manifest.id).toBe('image-convert');expect(h.host!.inputs).toHaveLength(1);expect(read).not.toHaveBeenCalled();expect(write).toHaveBeenCalledOnce();expect(h.worker.terminate).toHaveBeenCalledOnce();await expect(h.files.read(h.host!.inputs[0]!)).resolves.toBeDefined();
});
