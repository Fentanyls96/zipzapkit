// @vitest-environment jsdom
import React from 'react';
import { Blob as NodeBlob } from 'node:buffer';
import { webcrypto } from 'node:crypto';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryFileStore, NoopTelemetry, StaticEntitlements } from '@repo/core/memory';
import { resolveParams } from '@repo/core';
import type { OperationResult, WorkspaceHost } from '@repo/core/contract';
import { manifest } from '../packages/tools/image-convert/src/manifest';
import Workspace from '../packages/tools/image-convert/src/ui/Workspace';

const ui=manifest.content.en.ui,labels=manifest.content.en.paramLabels;
beforeEach(()=>{vi.stubGlobal('crypto',webcrypto);vi.stubGlobal('Blob',NodeBlob);URL.createObjectURL=vi.fn(()=>`blob:preview-${Math.random()}`);URL.revokeObjectURL=vi.fn();});
afterEach(()=>{cleanup();vi.unstubAllGlobals();vi.restoreAllMocks();});
async function setup(format='image/png', inputBytes=2) {
  const files=new MemoryFileStore(),one=await files.write(new Uint8Array([1,2]),{name:'one.png',type:'image/png'}),two=await files.write(new Uint8Array([3,4]),{name:'two.png',type:'image/png'});
  one.bytes = inputBytes;
  const host:WorkspaceHost={manifest,locale:'en',initialParams:resolveParams(manifest.operations[0]!.params,{format},{}),inputs:[one,two],intakeSource:'drop',files,entitlements:new StaticEntitlements(),telemetry:new NoopTelemetry(),reset:vi.fn(),download:vi.fn(async()=>{}),requestUnlock:vi.fn(async()=>false),run:vi.fn(async(operation):Promise<OperationResult>=>{
    if(operation==='capabilities')return {outputs:[],summary:{decodes:['image/png','image/gif'],encodes:['image/png','image/jpeg']}};
    if(operation==='bundle')return {outputs:[await files.write(new Uint8Array([7]),{name:'images.zip',type:'application/zip'})]};
    const output=await files.write(new Uint8Array([8]),{name:'one.png',type:format});
    return {outputs:[output],summary:{files:[{inputId:one.id,outputId:output.id,originalWidth:4,originalHeight:2,width:2,height:1}]},warnings:[{code:'image-invalid',detail:{inputId:two.id}}]};
  })};
  const view=render(<Workspace host={host} />);await waitFor(()=>expect((screen.getByRole('radio',{name:'WebP'}) as HTMLInputElement).disabled).toBe(true));return {host,files,one,two,...view};
}
it('only preselects settings, reports actual formats, and waits for explicit conversion',async()=>{
  const h=await setup('image/jpeg');expect((within(screen.getByRole('group',{name:labels.format!})).getByRole('radio',{name:'JPEG'}) as HTMLInputElement).checked).toBe(true);
  expect(vi.mocked(h.host.run).mock.calls.map(call=>call[0])).toEqual(['capabilities']);
  expect((screen.getByRole('radio',{name:'WebP'}) as HTMLInputElement).disabled).toBe(true);
  // What the bare "?" used to hide is now said in the panel itself.
  expect(screen.queryByRole('button',{name:'?'})).toBeNull();expect(screen.getByText(ui.formatNote!).closest('[hidden]')).toBeNull();expect(screen.getByText(ui.qualityNote!)).toBeTruthy();expect(screen.getByText(`${ui.encodes}: PNG, JPEG`)).toBeTruthy();expect(screen.getByLabelText(labels.background!)).toBeTruthy();
  fireEvent.click(screen.getByLabelText(labels.resize!));expect(screen.getByLabelText(labels.maxWidth!)).toBeTruthy();
  fireEvent.change(screen.getByLabelText(labels.maxWidth!),{target:{value:'2'}});
  fireEvent.click(screen.getByRole('button',{name:/Make \d+ images?/}));await screen.findByText('1 converted, 1 skipped');
  expect(h.host.run).toHaveBeenCalledWith('convert',expect.objectContaining({params:expect.objectContaining({format:'image/jpeg',resize:true,maxWidth:2})}),expect.any(Function));
  expect(h.host.requestUnlock).not.toHaveBeenCalled();
});
it.each([[5, '5 B', '5 bytes'], [1, '1 B', '1 byte'], [4200, '4.2 KB', '4,200 bytes'], [35000, '35 KB', '35,000 bytes'], [1_200_000, '1.2 MB', '1,200,000 bytes'], [5886, '5.9 KB', '5,886 bytes'], [5_886_000, '5.9 MB', '5,886,000 bytes']])('shows human units for %s with exact bytes accessible and on hover', async (bytes, human, exact) => {
  await setup('image/png', bytes);
  const size = screen.getByLabelText(exact);
  expect(size.textContent).toBe(human);
  expect(size.title).toBe(exact);
});
it('shows file dimensions and failures, previews the selection and downloads the successful result',async()=>{
  const h=await setup();fireEvent.click(screen.getByRole('button',{name:/Make \d+ images?/}));await screen.findByText('1 converted, 1 skipped');
  expect(within(screen.getByTestId('image-file-0')).getByText('4 × 2 px → 2 × 1 px')).toBeTruthy();expect(within(screen.getByTestId('image-file-1')).getByText(manifest.content.en.errorMessages['image-invalid']!)).toBeTruthy();
  await waitFor(()=>expect(document.querySelectorAll('.image-comparison img')).toHaveLength(2));
  fireEvent.click(screen.getByRole('button',{name:ui.download!}));expect(h.host.download).toHaveBeenCalledWith(expect.objectContaining({name:'one.png'}));
  expect(screen.queryByRole('button',{name:ui.downloadAll!})).toBeNull();
  fireEvent.click(screen.getByRole('button',{name:'Preview two.png'}));
  fireEvent.click(screen.getByRole('button',{name:ui.download!}));expect(h.host.download).toHaveBeenCalledTimes(2);
  h.unmount();expect(URL.revokeObjectURL).toHaveBeenCalled();
});
it.each([1,2,3])('marks only results that grew from an original of %s bytes with plain text',async(bytes)=>{
  const h=await setup('image/png',bytes);
  vi.mocked(h.host.run).mockImplementationOnce(async()=>{
    const output=await h.files.write(new Uint8Array(2),{name:'converted.png',type:'image/png'});
    return {outputs:[output],summary:{files:[{inputId:h.one.id,outputId:output.id,originalWidth:4,originalHeight:2,width:4,height:2}]}};
  });
  fireEvent.click(screen.getByRole('button',{name:/Make \d+ images?/}));await screen.findByTestId('batch-summary');
  const note=within(screen.getByTestId('image-file-0')).queryByText('Larger than the original');
  if(bytes<2){expect(note?.tagName).toBe('P');expect(note?.className).toBe('');expect(note?.getAttribute('role')).toBeNull();}
  else expect(note).toBeNull();
});
it('offers cancel while running and uses the host reset to cancel worker work and clear files',async()=>{
  const h=await setup();vi.mocked(h.host.run).mockImplementation(()=>new Promise(()=>{}));
  fireEvent.click(screen.getByRole('button',{name:/Make \d+ images?/}));expect(await screen.findByText(ui.working!)).toBeTruthy();
  fireEvent.click(screen.getByRole('button',{name:ui.reset!}));expect(h.host.reset).toHaveBeenCalledOnce();
});
