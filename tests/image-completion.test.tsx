// @vitest-environment jsdom
import React from 'react';
import { Blob as NodeBlob } from 'node:buffer';
import { webcrypto } from 'node:crypto';
import sharp from 'sharp';
import { unzipSync } from 'fflate';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryFileStore, NoopTelemetry, RejectingAssetLoader, StaticEntitlements } from '@repo/core/memory';
import { resolveParams } from '@repo/core';
import type { EngineContext, ImageCodec, JsonValue, OperationResult, RasterImage, WorkspaceHost } from '@repo/core/contract';
import { engine } from '../packages/tools/image-convert/src/engine';
import { manifest } from '../packages/tools/image-convert/src/manifest';
import BoxScene from '../apps/web/src/components/BoxScene';
import Workspace from '../packages/tools/image-convert/src/ui/Workspace';

const ui=manifest.content.en.ui,labels=manifest.content.en.paramLabels;
const types=['image/jpeg','image/png','image/webp'];
const pixels:RasterImage={width:4,height:2,data:Uint8Array.from({length:32},(_,i)=>[40,80,120,0][i%4]!)};
function pipeline(image:RasterImage) {return sharp(image.data,{raw:{width:image.width,height:image.height,channels:4}});}
function codec():ImageCodec {
  return {decodes:types,encodes:types,
    async decode(bytes) {const result=await sharp(bytes).ensureAlpha().raw().toBuffer({resolveWithObject:true});return {width:result.info.width,height:result.info.height,data:new Uint8Array(result.data)};},
    async encode(image,options) {const pipe=pipeline(image);const format=options.type==='image/jpeg'?'jpeg':options.type==='image/webp'?'webp':'png';return new Uint8Array(await pipe.toFormat(format,{quality:Math.max(1,Math.round((options.quality??1)*100))}).toBuffer());},
    async resize(image,size) {return {...size,data:new Uint8Array(await pipeline(image).resize(size.width,size.height,{fit:'fill'}).raw().toBuffer())};}
  };
}
beforeEach(()=>{vi.stubGlobal('crypto',webcrypto);vi.stubGlobal('Blob',NodeBlob);URL.createObjectURL=vi.fn(()=>`blob:preview-${Math.random()}`);URL.revokeObjectURL=vi.fn();});
afterEach(()=>{cleanup();vi.restoreAllMocks();vi.unstubAllGlobals();});
async function setup(inputTypes=['image/png'], image=codec(), initial:Record<string,JsonValue>={}) {
  const files=new MemoryFileStore(),signal={aborted:false};
  const inputs=await Promise.all(inputTypes.map(async(type,index)=>files.write(await codec().encode(pixels,{type}),{name:`photo-${index}.${type.split('/')[1]}`,type})));
  const ctx:EngineContext={files,image,signal,assets:new RejectingAssetLoader(),entitlements:new StaticEntitlements(),capabilities:{supported:[],tier:'minimal',hardwareConcurrency:1},report:()=>{}};
  const downloaded:{ref:WorkspaceHost['inputs'][number];bytes:Uint8Array}[]=[];
  const host:WorkspaceHost={manifest,locale:'en',inputs,intakeSource:'picker',initialParams:resolveParams(manifest.operations[0]!.params,{format:'image/png',...initial},{}),files,entitlements:ctx.entitlements,telemetry:new NoopTelemetry(),reset:vi.fn(),requestUnlock:vi.fn(async()=>false),download:vi.fn(async(ref)=>{downloaded.push({ref,bytes:await files.read(ref)});}),run:vi.fn(async(operation,request,progress):Promise<OperationResult>=>engine.operations[operation]!(request,{...ctx,report:value=>progress?.(value)}))};
  const view=render(<Workspace host={host} scene={<BoxScene state="idle" compact />} />);
  await waitFor(()=>expect((screen.getByRole('button',{name:/Make \d+ images?/}) as HTMLButtonElement).disabled).toBe(false));
  return {files,signal,ctx,inputs,host,downloaded,...view};
}
const run=()=>fireEvent.click(screen.getByRole('button',{name:/Make \d+ images?/}));
const summary=()=>screen.findByTestId('batch-summary',{}, {timeout:5000});
it.each([1,2])('uses image headlines and follows the next action for %s successful files',async(count)=>{
  const h=await setup(Array(count).fill('image/png'));
  expect(screen.getAllByRole('heading',{level:2})[0]!.textContent).toBe(`${count} ${count===1?'image':'images'} in the box`);
  expect(document.querySelector('.tool-side .workspace-heading .box-scene-compact')).toBeTruthy();
  // One primary button in the panel foot: it converts, then the same button downloads.
  const primary=()=>[...document.querySelectorAll('button.primary')];
  const label=()=>primary().map(button=>button.textContent);
  const convert=`Make ${count} ${count===1?'image':'images'}`,download=count===1 ? ui.download! : ui.downloadAll!;
  expect(label()).toEqual([convert]);expect(primary()[0]!.closest('.tool-side-foot')).toBeTruthy();
  run();await summary();
  expect(screen.getByTestId('batch-summary').textContent).toBe(`${count} converted`);
  expect(label()).toEqual([download]);expect(primary()[0]).toBe(screen.getByRole('button',{name:download}));
  if(count>1) {
    const selected=screen.getAllByRole('button',{name:ui.downloadSelected!})[0]!;
    expect(selected.classList.contains('secondary')).toBe(true);expect(selected.closest('[data-testid=image-file-0]')).toBeTruthy();
    fireEvent.click(selected);await waitFor(()=>expect(h.downloaded).toHaveLength(1));
    expect(h.downloaded[0]!.ref.type).toBe('image/png');
  }
  // Changing a choice after a run runs the work again; the button returns to Download.
  const conversions=()=>vi.mocked(h.host.run).mock.calls.filter(call=>call[0]==='convert');
  fireEvent.click(screen.getByLabelText(labels.resize!));expect(label()).toEqual([convert]);
  fireEvent.change(screen.getByLabelText(labels.maxWidth!),{target:{value:'2'}});
  await waitFor(()=>expect(label()).toEqual([download]));expect(conversions().at(-1)![1].params).toMatchObject({resize:true,maxWidth:2});
  fireEvent.click(screen.getByRole('radio',{name:labels['image/jpeg']!}));expect(label()).toEqual([convert]);
  await waitFor(()=>expect(label()).toEqual([download]));expect(conversions().at(-1)![1].params).toMatchObject({format:'image/jpeg'});
  fireEvent.change(screen.getByLabelText(labels.quality!),{target:{value:'0.5'}});expect(label()).toEqual([convert]);
  await waitFor(()=>expect(label()).toEqual([download]));expect(conversions().at(-1)![1].params).toMatchObject({quality:0.5});
  expect(conversions()).toHaveLength(4);
});

it('keeps the converted headline when the shell supplies a measured duration',async()=>{
  const h=await setup();run();await summary();h.rerender(<Workspace host={h.host} duration="0.4 s" />);
  expect(screen.getByTestId('batch-summary').textContent).toBe('1 converted');
  expect(screen.getByText('Done in 0.4 s')).toBeTruthy();
});

it('uses the image failure headline when every file fails and keeps Convert primary',async()=>{
  const image=codec();image.decode=async()=>{throw {code:'image-invalid'};};
  await setup(['image/png','image/png'],image);run();await summary();
  expect(screen.getByTestId('batch-summary').textContent).toBe("Couldn't convert these");
  expect(screen.getByRole('button',{name:/Make \d+ images?/}).classList.contains('primary')).toBe(true);
  expect(screen.queryByRole('button',{name:ui.download!})).toBeNull();
});
it.each([1,50])('converts %s real images through the public workspace',async(count)=>{
  const h=await setup(Array(count).fill('image/png'));run();expect((await summary()).textContent).toBe(`${count} converted`);
  expect(document.querySelectorAll('[data-testid^=image-file-]')).toHaveLength(count);
  expect(within(screen.getByTestId('image-file-0')).getByText('4 × 2 px → 4 × 2 px')).toBeTruthy();
  fireEvent.click(screen.getByRole('button',{name:count===1 ? ui.download! : ui.downloadAll!}));await waitFor(()=>expect(h.downloaded).toHaveLength(1));
  if(count===1)expect(h.downloaded[0]!.ref.type).toBe('image/png');
  else {expect(Object.keys(unzipSync(h.downloaded[0]!.bytes))).toHaveLength(count);
    const zip=h.downloaded[0]!.ref;await waitFor(async()=>{await expect(h.files.read(zip)).rejects.toMatchObject({code:'file-not-found'});});}
});
it.each(types)('applies output %s and quality through controls, then downloads real encoded bytes',async(type)=>{
  const h=await setup();fireEvent.click(screen.getByRole('radio',{name:labels[type]!}));
  if(type!=='image/png')fireEvent.change(screen.getByLabelText(labels.quality!),{target:{value:'0.42'}});
  else expect((screen.getByLabelText(labels.quality!) as HTMLInputElement).disabled).toBe(true);
  run();await summary();fireEvent.click(screen.getByRole('button',{name:ui.download!}));await waitFor(()=>expect(h.downloaded).toHaveLength(1));
  expect(h.downloaded[0]!.ref.type).toBe(type);
  const metadata=await sharp(h.downloaded[0]!.bytes).metadata();expect(metadata.format).toBe(type==='image/jpeg'?'jpeg':type.split('/')[1]);
  expect(h.host.run).toHaveBeenCalledWith('convert',expect.objectContaining({params:expect.objectContaining({format:type,quality:type==='image/png'?0.85:0.42})}),expect.any(Function));
});
it.each([[true,2,1],[false,2,2],[true,4,2],[false,4,2]] as const)('resizes with aspect lock %s to %s×%s, without upscaling',async(lock,width,height)=>{
  const h=await setup();fireEvent.click(screen.getByLabelText(labels.resize!));
  fireEvent.change(screen.getByLabelText(labels.maxWidth!),{target:{value:String(width===4?20:2)}});
  fireEvent.change(screen.getByLabelText(labels.maxHeight!),{target:{value:String(width===4?20:2)}});
  if(!lock)fireEvent.click(screen.getByLabelText(labels.keepAspect!));
  run();await summary();fireEvent.click(screen.getByRole('button',{name:ui.download!}));await waitFor(()=>expect(h.downloaded).toHaveLength(1));
  const decoded=await codec().decode(h.downloaded[0]!.bytes,'image/png');expect([decoded.width,decoded.height]).toEqual([width,height]);
});
it('flattens a transparent PNG onto the JPEG background selected in the workspace',async()=>{
  const h=await setup();fireEvent.click(screen.getByRole('radio',{name:labels['image/jpeg']!}));
  fireEvent.change(screen.getByLabelText(labels.background!),{target:{value:'#123456'}});
  run();await summary();fireEvent.click(screen.getByRole('button',{name:ui.download!}));await waitFor(()=>expect(h.downloaded).toHaveLength(1));
  const decoded=await codec().decode(h.downloaded[0]!.bytes,'image/jpeg');
  [18,52,86].forEach((value,index)=>expect(Math.abs(decoded.data[index]!-value)).toBeLessThanOrEqual(2));expect(decoded.data[3]).toBe(255);
});
it('converts mixed formats, skips one corrupt file, and resets from the public action',async()=>{
  const h=await setup(types);const bad=await h.files.write(new Uint8Array([1,2,3]),{name:'bad.png',type:'image/png'});
  h.host.inputs.push(bad);h.rerender(<Workspace host={h.host} />);run();
  expect((await summary()).textContent).toBe('3 converted, 1 skipped');
  expect(screen.getByTestId('batch-summary').closest('.tool-side')).toBeTruthy();
  expect(screen.getByRole('button',{name:ui.downloadAll!}).classList.contains('secondary')).toBe(false);
  expect(within(screen.getByTestId('image-file-3')).getByRole('status').textContent).toBe(manifest.content.en.errorMessages['image-invalid']);
  fireEvent.click(screen.getByRole('button',{name:ui.reset!}));expect(h.host.reset).toHaveBeenCalledOnce();
});
it('shows each file waiting, opening, converting and checked, and cancels before the second file completes',async()=>{
  const image=codec(),base=image.encode;let release!:()=>void;
  const gate=new Promise<void>(resolve=>{release=resolve;});
  const encode=vi.fn(async(...args:Parameters<ImageCodec['encode']>)=>{if(encode.mock.calls.length===2)await gate;return base(...args);});
  image.encode=encode;const h=await setup(['image/png','image/png','image/png'],image),remove=vi.spyOn(h.files,'remove');
  vi.mocked(h.host.reset).mockImplementation(()=>{h.signal.aborted=true;h.unmount();});
  run();expect(within(screen.getByTestId('image-file-0')).getByText(ui.decoding!)).toBeTruthy();expect(within(screen.getByTestId('image-file-2')).getByText(ui.waiting!)).toBeTruthy();
  await waitFor(()=>expect(encode).toHaveBeenCalledTimes(2));
  expect(within(screen.getByTestId('image-file-0')).getByText(ui.checked!)).toBeTruthy();
  expect(within(screen.getByTestId('image-file-1')).getByText(ui.encoding!)).toBeTruthy();
  expect(screen.queryByRole('progressbar')).toBeNull();
  const pending=vi.mocked(h.host.run).mock.results.at(-1)!.value;
  fireEvent.click(screen.getByRole('button',{name:ui.reset!}));
  await act(async()=>{release();await expect(pending).rejects.toMatchObject({code:'cancelled'});});
  expect(encode).toHaveBeenCalledTimes(2);expect(remove).toHaveBeenCalledTimes(1);
  expect(URL.revokeObjectURL).toHaveBeenCalled();
});
it('reports pixel and byte limits with a next step, then allows another conversion',async()=>{
  const image=codec();image.decode=vi.fn(async()=>({width:10001,height:4000,data:new Uint8Array()}));
  const h=await setup(['image/png'],image);run();expect((await summary()).textContent).toBe("Couldn't convert these");
  expect(screen.getByText(manifest.content.en.errorMessages['image-too-large']!)).toBeTruthy();
  h.host.inputs[0]!.bytes=manifest.accepts.maxBytes+1;run();
  expect((await screen.findByRole('alert')).textContent).toBe(manifest.content.en.errorMessages['intake-invalid']);
  expect(image.decode).toHaveBeenCalledOnce();
});
it.each(['one','all'])('reports a failed %s download and permits retry',async(kind)=>{
  const h=await setup(kind==='one' ? ['image/png'] : ['image/png','image/png']);run();await summary();vi.mocked(h.host.download).mockRejectedValueOnce(new Error('disk'));
  const button=screen.getByRole('button',{name:kind==='one'?ui.download!:ui.downloadAll!});fireEvent.click(button);
  expect((await screen.findByRole('alert')).textContent).toBe(manifest.content.en.errorMessages['export-failed']);
  await waitFor(()=>expect((button as HTMLButtonElement).disabled).toBe(false));fireEvent.click(button);await waitFor(()=>expect(h.downloaded).toHaveLength(1));
});
it.each(manifest.presets.filter(preset=>!preset.params.mode))('applies preset $id to the public controls before conversion',async(preset)=>{
  const h=await setup(['image/png'],codec(),preset.params);
  expect((screen.getByRole('radio',{name:labels[String(preset.params.format)]!}) as HTMLInputElement).checked).toBe(true);
  expect((screen.getByLabelText(labels.quality!) as HTMLInputElement).valueAsNumber).toBe(preset.params.quality??0.85);
  expect((screen.getByLabelText(labels.resize!) as HTMLInputElement).checked).toBe(preset.params.resize??false);
  if(preset.params.resize)expect((screen.getByLabelText(labels.keepAspect!) as HTMLInputElement).checked).toBe(true);
  expect(vi.mocked(h.host.run).mock.calls.map(call=>call[0])).toEqual(['capabilities']);
});
