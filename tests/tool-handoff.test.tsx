// @vitest-environment jsdom
import React from 'react';
import { webcrypto } from 'node:crypto';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import { MemoryFileStore } from '@repo/core/memory';
import type { WorkspaceHost } from '@repo/core/contract';
import ToolIsland from '../apps/web/src/components/ToolIsland';
import { manifest } from '../packages/tools/image-convert/src/manifest';

const h=vi.hoisted(()=>({files:undefined as unknown as MemoryFileStore,host:undefined as WorkspaceHost|undefined,worker:undefined as unknown as EventTarget & {postMessage:ReturnType<typeof vi.fn>;terminate:ReturnType<typeof vi.fn>},beginProcessing:vi.fn()}));
vi.mock('@repo/core/browser',()=>({getBrowserFileStore:()=>h.files,detectCapabilities:async()=>({supported:[],tier:'minimal',hardwareConcurrency:1})}));
vi.mock('../apps/web/src/registry',()=>({registry:[{manifest:{id:'image-convert'},createWorker:()=>h.worker,loadWorkspace:async()=>({default:({host}:{host:WorkspaceHost})=>{h.host=host;return <div data-testid="taken-in">{host.inputs[0]?.name}</div>;}})}]}));
vi.mock('../apps/web/src/license-browser',()=>({getWebLicense:()=>({start:async()=>{},getSnapshot:()=>({features:[],expiresAt:null}),connectWorker:()=>()=>{},has:()=>false,beginProcessing:h.beginProcessing})}));
beforeEach(()=>{
  vi.stubGlobal('crypto',webcrypto);h.files=Object.assign(new MemoryFileStore(),{ready:Promise.resolve()});h.host=undefined;
  const target=new EventTarget();h.worker=Object.assign(target,{postMessage:vi.fn(message=>{if(message.kind==='init')queueMicrotask(()=>target.dispatchEvent(new MessageEvent('message',{data:{kind:'ready'}})));}),terminate:vi.fn()});
  HTMLDialogElement.prototype.close=vi.fn();HTMLDialogElement.prototype.showModal=vi.fn();
});
afterEach(()=>{cleanup();vi.unstubAllGlobals();vi.restoreAllMocks();});
it('consumes handed off refs once without rereading bytes, then removes them and terminates on unmount',async()=>{
  const ref=await h.files.write(new Uint8Array([1,2]),{name:'already-here.png',type:'image/png'}),read=vi.spyOn(h.files,'read'),write=vi.spyOn(h.files,'write');
  const view=render(<ToolIsland manifest={manifest} initialInputs={[ref]} initialSource="drop" />);
  expect(screen.queryByTestId('box-drop-target')).toBeNull();await screen.findByTestId('taken-in');
  expect(h.host!.inputs).toEqual([ref]);expect(read).not.toHaveBeenCalled();expect(write).not.toHaveBeenCalled();
  view.unmount();expect(h.worker.terminate).toHaveBeenCalledOnce();await expect(h.files.read(ref)).rejects.toEqual({code:'file-not-found'});
});
