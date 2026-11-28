// @vitest-environment jsdom
import React from 'react';
import { File as NodeFile } from 'node:buffer';
import { webcrypto } from 'node:crypto';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryFileStore } from '@repo/core/memory';
import type { WorkspaceHost } from '@repo/core/contract';
import ToolIsland from './helpers/tool-island';
import { manifest as pdf } from '../packages/tools/pdf-kit/src/manifest';
import { manifest as images } from '../packages/tools/image-convert/src/manifest';
import { messages as m } from '../apps/web/src/messages/en';
import { toolCatalog } from '../apps/web/src/catalog';
import { homeTool } from '../apps/web/src/home-tools';
const h=vi.hoisted(()=>({files:undefined as unknown as MemoryFileStore,host:undefined as WorkspaceHost|undefined,worker:undefined as unknown as EventTarget & {postMessage:ReturnType<typeof vi.fn>;terminate:ReturnType<typeof vi.fn>}}));
vi.mock('@repo/core/browser',()=>({getBrowserFileStore:()=>h.files,detectCapabilities:async()=>({supported:[],tier:'minimal',hardwareConcurrency:1})}));
vi.mock('../apps/web/src/registry',()=>({get registry(){return toolCatalog.map(({manifest})=>({manifest,createWorker:()=>h.worker,loadWorkspace:async()=>({default:({host}:{host:WorkspaceHost})=>{h.host=host;return <div data-testid="tool-host">{String(host.initialParams.mode)}</div>;}})}));}}));
vi.mock('../apps/web/src/license-browser',()=>({getWebLicense:()=>({start:async()=>{},getSnapshot:()=>({features:[],expiresAt:null}),connectWorker:()=>()=>{},has:()=>false,beginProcessing:async()=>()=>{}})}));
beforeEach(()=>{
  vi.stubGlobal('crypto',webcrypto);h.files=Object.assign(new MemoryFileStore(),{ready:Promise.resolve()});h.host=undefined;
  const target=new EventTarget();h.worker=Object.assign(target,{postMessage:vi.fn(message=>{if(message.kind==='init')queueMicrotask(()=>target.dispatchEvent(new MessageEvent('message',{data:{kind:'ready'}})));}),terminate:vi.fn()});
  HTMLDialogElement.prototype.close=vi.fn();HTMLDialogElement.prototype.showModal=vi.fn();
});
afterEach(()=>{cleanup();vi.unstubAllGlobals();vi.restoreAllMocks();});
let timestamp=1;
const pdfFile=(name:string)=>new NodeFile(['%PDF-1.7'],name,{lastModified:timestamp++}) as unknown as File;
const png=(name:string)=>new NodeFile([new Uint8Array([137,80,78,71,13,10,26,10])],name,{lastModified:timestamp++}) as unknown as File;
const routing=toolCatalog.map(entry=>homeTool(entry.manifest,'en'));

it('opens a page that names its action straight in that action, with Change action instead of an action drop-down',async()=>{
  history.replaceState(null,'','/merge-pdf/');
  const preset=pdf.presets.find(item=>item.slug==='merge-pdf')!;
  render(<ToolIsland manifest={pdf} preset={preset} presetParams={preset.params} routingTools={routing}/>);await screen.findByText(m.ready);
  fireEvent.change(screen.getByTestId('file-input'),{target:{files:[pdfFile('one.pdf'),pdfFile('two.pdf')]}});
  await screen.findByTestId('tool-host');
  expect(h.host!.initialParams.mode).toBe('merge');
  expect(screen.queryByRole('heading',{name:m.actionChoice})).toBeNull();
  const first=h.host!.inputs,write=vi.spyOn(h.files,'write');
  fireEvent.click(screen.getByRole('button',{name:m.changeAction}));
  // The same choice a kit page shows, with the same files and no second copy of them.
  expect(await screen.findByRole('heading',{name:m.actionChoice})).toBeTruthy();
  expect(screen.queryByTestId('tool-host')).toBeNull();
  expect(screen.getByTestId('file-strip').textContent).toContain('one.pdf');
  const picker=document.querySelector<HTMLElement>('[data-action-picker]')!,compress=routing.find(tool=>tool.id==='pdf-kit')!.actionLabels.compress!;
  if(!within(picker).queryByRole('button',{name:compress}))fireEvent.click(within(picker).getByRole('button',{name:m.more}));
  fireEvent.click(within(picker).getByRole('button',{name:compress}));
  await screen.findByTestId('tool-host');
  expect(h.host!.initialParams.mode).toBe('compress');
  expect(h.host!.inputs.map(ref=>ref.id)).toEqual(first.map(ref=>ref.id));
  expect(write).not.toHaveBeenCalled();
  expect(await h.files.read(first[0]!)).toBeTruthy();
});

it('offers the kit page\'s own actions first and shows an action that cannot take the files on its own disabled card',async()=>{
  history.replaceState(null,'','/image-convert/');
  render(<ToolIsland manifest={images} routingTools={routing}/>);await screen.findByText(m.ready);
  fireEvent.change(screen.getByTestId('file-input'),{target:{files:[png('a.png'),png('b.png')]}});
  await screen.findByRole('heading',{name:m.actionChoice});
  const picker=document.querySelector<HTMLElement>('[data-action-picker]')!;
  fireEvent.click(within(picker).getByRole('button',{name:m.more}));
  const cards=[...picker.querySelectorAll<HTMLButtonElement>('button.action-card')];
  const offered=cards.filter(card=>!card.disabled).map(card=>card.getAttribute('aria-label'));
  const own=new Set(images.actions.map(action=>images.content.en.ui[`action.${action.id}`]));
  const firstOther=offered.findIndex(name=>!own.has(name!));
  expect(offered[0]).toBe('Convert images');
  expect(firstOther).toBeGreaterThan(0);
  expect(offered.slice(firstOther).every(name=>!own.has(name!))).toBe(true);
  expect(offered).toContain('Merge PDFs');
  // No extra lines about actions the person did not pick: the reason is on the action's own card.
  const crop=cards.find(card=>card.getAttribute('aria-label')==='Crop image')!;
  expect(crop.disabled).toBe(true);
  expect(crop.textContent).toContain(m.selectionFileLimitOne);
  expect(document.querySelector('.box-label p.step-help[role=status]')).toBeNull();
  await waitFor(()=>expect(document.activeElement).toBe(cards.find(card=>!card.disabled)));
});

it('keeps Change action away when the files fit only one action',async()=>{
  history.replaceState(null,'','/svg-to-png/');
  const preset=images.presets.find(item=>item.slug==='svg-to-png')!;
  render(<ToolIsland manifest={images} preset={preset} presetParams={preset.params} routingTools={routing.filter(tool=>tool.id==='image-convert')}/>);await screen.findByText(m.ready);
  fireEvent.change(screen.getByTestId('file-input'),{target:{files:[new NodeFile(['<svg xmlns="http://www.w3.org/2000/svg"/>'],'a.svg',{type:'image/svg+xml'}) as unknown as File]}});
  await screen.findByTestId('tool-host');
  expect(screen.queryByRole('button',{name:m.changeAction})).toBeNull();
});
