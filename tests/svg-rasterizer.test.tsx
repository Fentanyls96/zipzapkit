// @vitest-environment jsdom
import React from 'react';
import { Blob as NodeBlob } from 'node:buffer';
import { webcrypto } from 'node:crypto';
import { MessageChannel } from 'node:worker_threads';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { createEngineClient, exposeFileStore } from '@repo/core/runtime';
import { bootBrowserToolWorker } from '@repo/core/browser';
import { MemoryFileStore, NoopTelemetry, StaticEntitlements } from '@repo/core/memory';
import { resolveParams } from '@repo/core';
import type { WorkspaceHost } from '@repo/core/contract';
import { createRemoteSvgRasterizer, exposeSvgRasterizer, rasterizeSvg } from '../packages/core/src/platform/browser/svg';
import { engine } from '../packages/tools/image-convert/src/engine';
import { manifest } from '../packages/tools/image-convert/src/manifest';
import Images from '../packages/tools/image-convert/src/ui/Workspace';

beforeEach(()=>{
  vi.stubGlobal('crypto',webcrypto);vi.stubGlobal('Blob',NodeBlob);
  URL.createObjectURL=vi.fn(()=>'blob:sanitized');URL.revokeObjectURL=vi.fn();
});
afterEach(()=>{cleanup();vi.restoreAllMocks();vi.unstubAllGlobals();});

it('rasterizes a blob URL at the sanitized pixel size and releases its URL and canvas',async()=>{
  const sanitized=new TextEncoder().encode('<svg xmlns="http://www.w3.org/2000/svg" width="7" height="3"></svg>');
  const sources:string[]=[],draw=vi.fn(),pixels=new Uint8ClampedArray(7*3*4).fill(45);
  vi.stubGlobal('Image',class {
    naturalWidth=7;naturalHeight=3;onload:(()=>void)|null=null;onerror:(()=>void)|null=null;
    set src(value:string){sources.push(value);if(value)queueMicrotask(()=>this.onload?.());}
  });
  const canvas={width:0,height:0,getContext:()=>({drawImage:draw,getImageData:vi.fn(()=>({data:pixels}))})};
  vi.spyOn(document,'createElement').mockReturnValue(canvas as unknown as HTMLCanvasElement);
  const image=await rasterizeSvg(sanitized);
  expect(image).toEqual({width:7,height:3,data:new Uint8Array(pixels)});
  const blob=vi.mocked(URL.createObjectURL).mock.calls[0]![0] as Blob;
  expect(blob.type).toBe('image/svg+xml');expect([...new Uint8Array(await blob.arrayBuffer())]).toEqual([...sanitized]);
  expect(sources).toEqual(['blob:sanitized','']);expect(draw).toHaveBeenCalledWith(expect.anything(),0,0,7,3);
  expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:sanitized');expect(canvas).toMatchObject({width:0,height:0});
});

it.each(['load','oversize','readback'])('releases the SVG URL after %s failure',async failure=>{
  vi.stubGlobal('Image',class {
    naturalWidth=failure==='oversize'?40_000_001:1;naturalHeight=1;
    onload:(()=>void)|null=null;onerror:(()=>void)|null=null;
    set src(value:string){if(value)queueMicrotask(()=>failure==='load'?this.onerror?.():this.onload?.());}
  });
  const canvas={width:0,height:0,getContext:()=>({drawImage(){},getImageData(){throw new Error('read failed');}})};
  const create=vi.spyOn(document,'createElement').mockReturnValue(canvas as unknown as HTMLCanvasElement);
  await expect(rasterizeSvg(new Uint8Array([1]))).rejects.toBeDefined();
  expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:sanitized');
  if(failure!=='readback')expect(create).not.toHaveBeenCalled();
  expect(canvas).toMatchObject({width:0,height:0});
});

it('relays fake rasterizer pixels and errors and cancels pending port calls on disposal',async()=>{
  const {port1,port2}=new MessageChannel(),pixels={width:2,height:1,data:new Uint8Array(8).fill(56)};
  const fake=vi.fn().mockResolvedValueOnce(pixels).mockRejectedValueOnce({code:'image-too-large'});
  const stop=exposeSvgRasterizer(port1,fake),remote=createRemoteSvgRasterizer(port2);
  try {
    const bytes=new Uint8Array([1,2]),result=await remote.rasterize(bytes);expect(result).toMatchObject({width:2,height:1});expect([...result.data]).toEqual([...pixels.data]);expect([...fake.mock.calls[0]![0]]).toEqual([...bytes]);
    await expect(remote.rasterize(bytes)).rejects.toEqual({code:'image-too-large'});
    stop();const pending=remote.rasterize(bytes);const rejected=expect(pending).rejects.toEqual({code:'cancelled'});remote.dispose();await rejected;
    await expect(remote.rasterize(bytes)).rejects.toEqual({code:'cancelled'});
  } finally {remote.dispose();stop();port1.close();port2.close();}
});

it('previews and saves SVG through the main-thread seam when Chrome worker SVG decoding fails',async()=>{
  const bitmap=vi.fn(async(blob:Blob)=>{if(blob.type==='image/svg+xml')throw new Error('Chrome worker cannot decode SVG');return {width:2,height:2,close(){}};});
  vi.stubGlobal('createImageBitmap',bitmap);
  vi.stubGlobal('ImageData',class {constructor(public data:Uint8ClampedArray,public width:number,public height:number){}});
  const encoded=vi.fn(async({type}:{type:string})=>new NodeBlob([new Uint8Array([137,80,78,71])],{type}));
  vi.stubGlobal('OffscreenCanvas',class {
    constructor(public width:number,public height:number){}
    getContext(){return {drawImage(){},putImageData(){},getImageData:()=>({data:new Uint8ClampedArray(this.width*this.height*4)})};}
    convertToBlob=encoded;
  });
  const {port1,port2}=new MessageChannel(),files=new MemoryFileStore();
  const raw='<svg xmlns="http://www.w3.org/2000/svg" width="2" height="2" onload="alert(1)"><image href="https://evil.invalid/a"/><script>alert(1)</script><rect width="2" height="2"/></svg>';
  const input=await files.write(new TextEncoder().encode(raw),{name:'drawing.svg',type:'image/svg+xml'});
  const fake=vi.fn(async(bytes:Uint8Array)=>{
    const text=new TextDecoder().decode(bytes);expect(text).not.toMatch(/onload|<script|<image|evil\.invalid/);
    const svg=new DOMParser().parseFromString(text,'image/svg+xml').documentElement;
    const width=Number(svg.getAttribute('width')),height=Number(svg.getAttribute('height'));
    return {width,height,data:new Uint8Array(width*height*4)};
  });
  const stopSvg=exposeSvgRasterizer(port1,fake),stopFiles=exposeFileStore(files,port1);
  const ready=new Promise<void>(resolve=>port1.addEventListener('message',function listener(event){if((event as MessageEvent).data.kind==='ready'){port1.removeEventListener('message',listener);resolve();}}));
  const stopWorker=bootBrowserToolWorker(engine,{port:port2,svg:true}),client=createEngineClient(port1);
  port1.postMessage({kind:'init',capabilities:{supported:[],tier:'minimal',hardwareConcurrency:1},features:[]});
  try {
    await ready;
    const capabilities=await client.run('capabilities',{inputs:[],params:{}});
    expect(capabilities.summary).toMatchObject({decodes:expect.arrayContaining(['image/svg+xml']),encodes:expect.arrayContaining(['image/png'])});
    const schema=Object.assign({},...manifest.operations.map(op=>op.params));
    const host:WorkspaceHost={manifest,locale:'en',initialParams:resolveParams(schema,{mode:'svg',svgWidth:8,svgHeight:4}),inputs:[input],intakeSource:'drop',files,entitlements:new StaticEntitlements(),telemetry:new NoopTelemetry(),reset:vi.fn(),requestUnlock:vi.fn(),download:vi.fn(),run:(operation,request,progress)=>client.run(operation,request,progress)};
    const view=render(<Images host={host}/>);await screen.findByRole('img',{name:manifest.content.en.ui.livePreview!});
    expect(screen.queryByRole('alert')).toBeNull();expect(fake).toHaveBeenCalledOnce();
    fireEvent.change(screen.getByLabelText(manifest.content.en.paramLabels.svgWidth!),{target:{value:'12'}});
    await waitFor(()=>expect(fake).toHaveBeenCalledTimes(2));
    const download=await screen.findByRole('button',{name:manifest.content.en.ui.download!});await waitFor(()=>expect((download as HTMLButtonElement).disabled).toBe(false));
    expect(host.download).not.toHaveBeenCalled();expect(fake).toHaveBeenCalledTimes(2);expect(new TextDecoder().decode(fake.mock.calls[1]![0])).toContain('width="12" height="4"');
    fireEvent.click(download);await waitFor(()=>expect(host.download).toHaveBeenCalledOnce());
    expect(bitmap.mock.calls.filter(([blob])=>blob.type==='image/svg+xml')).toHaveLength(1); // Probe only; original SVG never reaches a decoder.
    expect(encoded).toHaveBeenCalledWith(expect.objectContaining({type:'image/png'}));view.unmount();
  } finally {client.dispose();stopWorker();stopSvg();stopFiles();port1.close();port2.close();}
});
