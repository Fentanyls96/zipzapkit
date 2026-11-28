// @vitest-environment jsdom
import React from 'react';
import { Blob as NodeBlob } from 'node:buffer';
import { webcrypto } from 'node:crypto';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryFileStore, NoopTelemetry, StaticEntitlements } from '@repo/core/memory';
import { resolveParams } from '@repo/core';
import type { ArtifactRef, JsonValue, OperationResult, WorkspaceHost } from '@repo/core/contract';
import { manifest } from '../packages/tools/image-convert/src/manifest';
import Workspace from '../packages/tools/image-convert/src/ui/Workspace';

// The image actions share the tool workspace: cards on the left, choices and one button on the right.
const ui=manifest.content.en.ui,labels=manifest.content.en.paramLabels;
beforeEach(()=>{vi.stubGlobal('crypto',webcrypto);vi.stubGlobal('Blob',NodeBlob);URL.createObjectURL=vi.fn(()=>`blob:${Math.random()}`);URL.revokeObjectURL=vi.fn();});
afterEach(()=>{cleanup();vi.unstubAllGlobals();vi.restoreAllMocks();});
async function setup(params:Record<string,JsonValue>,count=2) {
  const files=new MemoryFileStore();
  const inputs=await Promise.all(Array.from({length:count},(_,i)=>files.write(new Uint8Array(2000+i),{name:`photo-${i}.png`,type:'image/png'})));
  const schema=Object.assign({},...manifest.operations.map(op=>op.params));
  const host:WorkspaceHost={manifest,locale:'en',initialParams:resolveParams(schema,params,{}),inputs,intakeSource:'drop',files,entitlements:new StaticEntitlements(),telemetry:new NoopTelemetry(),reset:vi.fn(),download:vi.fn(async()=>{}),requestUnlock:vi.fn(async()=>false),run:vi.fn(async(operation,request):Promise<OperationResult>=>{
    if(operation==='capabilities')return {outputs:[],summary:{decodes:['image/png'],encodes:['image/png','image/jpeg','image/webp']}};
    if(operation==='bundle')return {outputs:[await files.write(new Uint8Array([7]),{name:'images.zip',type:'application/zip'})]};
    if(operation==='preview')return {outputs:[await files.write(new Uint8Array([9]),{name:'preview.png',type:'image/png'})]};
    const made=await Promise.all(request.inputs.map((ref:ArtifactRef)=>files.write(new Uint8Array(500),{name:ref.name.replace('.png','.jpg'),type:'image/jpeg'})));
    return {outputs:made,summary:{files:request.inputs.map((ref:ArtifactRef,i:number)=>({inputId:ref.id,outputId:made[i]!.id,originalWidth:4,originalHeight:2,width:4,height:2}))}};
  })};
  const onAddFiles=vi.fn();
  const view=render(<Workspace host={host} onAddFiles={onAddFiles}/>);
  return {host,files,inputs,onAddFiles,...view};
}
const primary=()=>{const buttons=document.querySelectorAll<HTMLButtonElement>('button.primary');expect(buttons).toHaveLength(1);return buttons[0]!;};

it('converts on the card layout: Add tile, remove control, results on the cards, one button that becomes Download ZIP',async()=>{
  const h=await setup({format:'image/jpeg'},3);await waitFor(()=>expect(primary().disabled).toBe(false));
  expect(screen.queryByRole('table')).toBeNull();expect(screen.queryByRole('button',{name:'?'})).toBeNull();
  expect(primary().closest('.tool-side-foot')?.querySelector('.tool-lock')).toBeTruthy();
  fireEvent.click(screen.getByRole('button',{name:ui['extra.add']!}));expect(h.onAddFiles).toHaveBeenCalledOnce();
  fireEvent.click(screen.getByRole('button',{name:'Remove photo-2.png'}));
  expect(document.querySelectorAll('[data-testid^=image-file-]')).toHaveLength(2);expect(primary().textContent).toBe('Make 2 images');
  fireEvent.click(primary());await screen.findByTestId('batch-summary');
  expect(vi.mocked(h.host.run).mock.calls.find(call=>call[0]==='convert')![1].inputs.map(ref=>ref.name)).toEqual(['photo-0.png','photo-1.png']);
  const card=screen.getByTestId('image-file-0');
  expect(within(card).getByText('photo-0.jpg')).toBeTruthy();expect(card.textContent).toContain('2.0 KB → 500 B');
  expect(primary().textContent).toBe(ui.downloadAll);
  fireEvent.click(within(card).getByRole('button',{name:ui.downloadSelected!}));await waitFor(()=>expect(h.host.download).toHaveBeenCalledWith(expect.objectContaining({name:'photo-0.jpg'})));
  fireEvent.click(primary());await waitFor(()=>expect(h.host.download).toHaveBeenLastCalledWith(expect.objectContaining({type:'application/zip'})));
  // The before/after pair follows the selected card.
  fireEvent.click(screen.getByRole('button',{name:'Preview photo-1.png'}));
  await waitFor(()=>expect(document.querySelector('.image-comparison img[alt="Converted: photo-1.png"]')).toBeTruthy());
});

it('shows the watermark live preview beside the original and writes each result on its card',async()=>{
  const h=await setup({mode:'watermark',markText:'Cedar'});
  await waitFor(()=>expect(screen.getByRole('img',{name:ui.livePreview!})).toBeTruthy());
  expect(screen.getByRole('img',{name:'Original: photo-0.png'}).closest('.image-comparison')).toBeTruthy();
  fireEvent.click(primary());await waitFor(()=>expect(primary().textContent).toBe(ui.downloadAll));
  expect(screen.getByTestId('image-file-1').textContent).toContain('→');
  expect(screen.getByLabelText(labels.markOutline!)).toBeTruthy();
  expect(h.host.download).not.toHaveBeenCalled();
});

it('puts a one-image editor under a file strip and says what the help used to hide',async()=>{
  const h=await setup({mode:'rotate'},1);
  expect(screen.queryByRole('button',{name:'?'})).toBeNull();
  expect(screen.getByText(ui.rotateHelp!)).toBeTruthy();
  expect(document.querySelector('.tool-files .file-strip')?.textContent).toContain('photo-0.png');
  expect(within(screen.getByRole('group',{name:labels.angle!})).getAllByRole('radio')).toHaveLength(4);
  fireEvent.click(screen.getByRole('button',{name:ui.changeFile!}));expect(h.host.reset).toHaveBeenCalledOnce();
});
