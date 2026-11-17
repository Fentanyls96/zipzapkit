// @vitest-environment jsdom
import React from 'react';
import { File as NodeFile } from 'node:buffer';
import { webcrypto } from 'node:crypto';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryFileStore } from '@repo/core/memory';
import type { OperationResult, WorkspaceHost } from '@repo/core/contract';
import { manifest } from '../packages/tools/image-convert/src/manifest';
import ToolIsland from '../apps/web/src/components/ToolIsland';
import BoxScene from '../apps/web/src/components/BoxScene';
import { phoneSizes as sizes } from '../apps/web/src/brand/kitten-head.json';
import { manifest as bank } from '../packages/tools/bank-pdf-to-excel/src/manifest';
import { messages } from '../apps/web/src/messages/en';

const state=vi.hoisted(()=>({files:undefined as unknown as MemoryFileStore,worker:undefined as unknown as Worker,host:undefined as WorkspaceHost|undefined,run:vi.fn<(...args:unknown[])=>Promise<OperationResult>>()}));
vi.mock('@repo/core/browser',()=>({getBrowserFileStore:()=>state.files,detectCapabilities:async()=>({supported:[],tier:'minimal',hardwareConcurrency:1})}));
vi.mock('@repo/core/runtime',async original=>({...await original<object>(),createEngineClient:()=>({run:(...args:unknown[])=>state.run(...args),cancelAll(){},dispose(){}})}));
vi.mock('../apps/web/src/registry',()=>({get registry(){return [manifest,bank].map(tool=>({manifest:tool,createWorker:()=>state.worker,loadWorkspace:async()=>({default:({host,duration,scene}:{host:WorkspaceHost;duration?:string;scene?:React.ReactNode})=>{state.host=host;return <div data-testid="loaded-workspace">{scene}{duration && <p data-testid="duration">{duration}</p>}</div>;}})}));}}));
vi.mock('../apps/web/src/license-browser',()=>({getWebLicense:()=>({start:async()=>{},getSnapshot:()=>({features:[],expiresAt:null}),connectWorker:()=>()=>{},has:()=>false})}));
beforeEach(()=>{
  vi.stubGlobal('crypto',webcrypto);state.host=undefined;state.run.mockReset();
  state.files=Object.assign(new MemoryFileStore(),{ready:Promise.resolve()});
  const worker=new EventTarget();state.worker=Object.assign(worker,{postMessage:(message:{kind:string})=>{if(message.kind==='init')queueMicrotask(()=>worker.dispatchEvent(new MessageEvent('message',{data:{kind:'ready'}})));},terminate(){}}) as unknown as Worker;
  HTMLDialogElement.prototype.close=vi.fn();HTMLDialogElement.prototype.showModal=vi.fn();
});
afterEach(()=>{cleanup();vi.restoreAllMocks();vi.unstubAllGlobals();});
it('announces drag, working, measured completion, failure and reset through one shell state',async()=>{
  const input=await state.files.write(new Uint8Array([1]),{name:'image.png',type:'image/png'});
  render(<ToolIsland manifest={manifest} initialInputs={[input]} />);await screen.findByTestId('loaded-workspace');
  const box=screen.getByTestId('tool-island');expect(box.dataset.state).toBe('idle');
  expect(box.querySelector('picture.kitten-head,.kitten-peek')).toBeNull();
  let now=1000;vi.spyOn(performance,'now').mockImplementation(()=>now);
  let finish!:(result:OperationResult)=>void;
  state.run.mockImplementation(()=>new Promise(resolve=>{finish=resolve;}));
  let operation!:Promise<OperationResult>;
  act(()=>{operation=state.host!.run('convert',{inputs:[input],params:{}});});
  expect(box.dataset.state).toBe('working');expect(screen.getByTestId('kit-status').textContent).toBe('Zapping…');
  now=1400;await act(async()=>{finish({outputs:[]});await operation;});
  expect(box.dataset.state).toBe('done');expect(screen.getByTestId('duration').textContent).toBe('0.4 s');
  expect(screen.getByTestId('kit-status').textContent).toBe('All yours. Done in 0.4 s');
  state.run.mockResolvedValue({outputs:[]});await act(async()=>{await state.host!.run('capabilities',{inputs:[],params:{}});});
  expect(box.dataset.state).toBe('done');expect(screen.getByTestId('duration').textContent).toBe('0.4 s');
  state.run.mockRejectedValue({code:'image-invalid'});await act(async()=>{await state.host!.run('convert',{inputs:[input],params:{}}).catch(()=>{});});
  expect(box.dataset.state).toBe('error');expect(screen.getByTestId('kit-status').textContent).toBe('Hmm. Try another.');expect(screen.queryByTestId('duration')).toBeNull();
  act(()=>state.host!.reset());expect(box.dataset.state).toBe('idle');expect(screen.getByTestId('kit-status').textContent).toBe('Drop your images.');
  fireEvent.dragOver(screen.getByTestId('box-drop-target'));expect(box.dataset.state).toBe('over');expect(screen.getByTestId('kit-status').textContent).toBe('Drop it here.');
  fireEvent.dragLeave(screen.getByTestId('box-drop-target'));expect(box.dataset.state).toBe('idle');
});
it('keeps partial failures out of the done state',async()=>{
  const input=await state.files.write(new Uint8Array([1]),{name:'image.png',type:'image/png'});
  render(<ToolIsland manifest={manifest} initialInputs={[input]} />);await screen.findByTestId('loaded-workspace');
  state.run.mockResolvedValue({outputs:[],warnings:[{code:'image-invalid'}]});
  await act(async()=>{await state.host!.run('convert',{inputs:[input],params:{}});});
  expect(screen.getByTestId('tool-island').dataset.state).toBe('error');expect(screen.queryByTestId('duration')).toBeNull();
});
it('shows no mascot in the box and keeps the title decorative',()=>{
  const view=render(<div data-state="idle"><BoxScene state="idle" /></div>);
  expect(view.container.querySelector('picture,.kitten-peek,.scene-bubble')).toBeNull();
  expect(view.container.querySelector('.box-title')!.getAttribute('aria-hidden')).toBe('true');
});

it('keeps idle announcements hidden and makes choosing a bank PDF the sole primary action',async()=>{
  vi.stubGlobal('File',NodeFile);
  vi.stubGlobal('fetch',vi.fn(async()=>new Response(new Uint8Array([1]))));
  render(<ToolIsland manifest={bank} />);
  const status=screen.getByTestId('workspace-status');
  expect(status.className).toBe('sr-only');
  await waitFor(()=>expect((screen.getByTestId('file-input') as HTMLInputElement).disabled).toBe(false));
  expect(status.textContent).toBe(messages.ready);expect(status.className).toBe('sr-only');
  expect(screen.getByTestId('kit-status').className).toBe('sr-only');
  expect(screen.queryByText(messages.error)).toBeNull();
  const picker=screen.getByRole('button',{name:messages.choose});
  expect(picker.tagName).toBe('BUTTON');
  const dropzone=screen.getByTestId('box-drop-target');
  expect(dropzone.querySelectorAll('button:not(.secondary), .button:not(.secondary)')).toHaveLength(1);
  const sample=screen.getByRole('button',{name:'Try a sample'});
  expect(sample.className).toBe('secondary');
  fireEvent.click(sample);await screen.findByTestId('loaded-workspace');
  act(()=>state.host!.reset());
  expect(screen.getByTestId('workspace-status').className).toBe('sr-only');
  expect(screen.getByTestId('kit-status').className).toBe('sr-only');
});

it('uses the unsupported file wording and tells the user which image to choose',async()=>{
  render(<ToolIsland manifest={manifest} />);
  const input=screen.getByTestId('file-input') as HTMLInputElement;
  await waitFor(()=>expect(input.disabled).toBe(false));
  fireEvent.change(input,{target:{files:[new NodeFile(['unknown'],'photo.heic')]}});
  const error=await screen.findByTestId('intake-error');
  expect(error.textContent).toBe("Can't open that one yet. Choose a JPG, PNG or WebP image.");
  expect(screen.getByTestId('tool-island').dataset.state).toBe('error');
  expect(state.host).toBeUndefined();
});
