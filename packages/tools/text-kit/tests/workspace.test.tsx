// @vitest-environment jsdom
import React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { resolveParams } from '@repo/core';
import { MemoryFileStore, RejectingAssetLoader, StaticEntitlements } from '@repo/core/memory';
import { runEach } from '@repo/core/runtime';
import type { EngineContext, WorkspaceHost } from '@repo/core/contract';
import { engine } from '../src/engine/index';
import { manifest, engineErrorCodes } from '../src/manifest';
import Workspace from '../src/ui/Workspace';
import BatchWorkspace from '../../../../apps/web/src/components/BatchWorkspace';
afterEach(cleanup);
async function hostFor(slug:string,source:string){
  const preset=manifest.presets.find(p=>p.slug===slug)!,action=manifest.actions.find(a=>a.presetId===slug)!;
  const files=new MemoryFileStore(),input=await files.write(new TextEncoder().encode(source),{name:'private-config.'+(action.accepts[0]==='application/xml'?'xml':action.accepts[0]==='application/yaml'?'yaml':'json'),type:action.accepts[0]!});
  const ctx:EngineContext={files,assets:new RejectingAssetLoader(),entitlements:new StaticEntitlements(),capabilities:{supported:[],tier:'minimal',hardwareConcurrency:1},signal:{aborted:false},report:vi.fn()};
  const host:WorkspaceHost={manifest,locale:'en',inputs:[input],initialParams:resolveParams(Object.assign({},...manifest.operations.map(op=>op.params)),preset.params),intakeSource:'picker',files,entitlements:ctx.entitlements,telemetry:{track:vi.fn()},requestUnlock:vi.fn(),reset:vi.fn(),download:vi.fn(async()=>{}),run:vi.fn((operation,request)=>operation==='__for-each'?runEach(engine,request,ctx):engine.operations[operation]!(request,ctx))};
  return {host,action};
}
const journeys=[
  ['json-formatter','{"n":12345678901234567890,"f":1.10}'],['json-validator','{"n":12345678901234567890}'],['minify-json','{ "n": 1.10 }'],
  ['yaml-to-json','country: NO\n'],['json-to-yaml','{"yes":"no"}'],['xml-formatter','<r><i/></r>'],['xml-to-json','<r id="007"/>'],['json-to-xml','{"r":{"@id":"007"}}'],
] as const;
it.each(journeys)('%s sends only operation options to the real strict engine and creates the intended result',async(slug,source)=>{
  const {host,action}=await hostFor(slug,source);render(<Workspace host={host}/>);
  expect(host.run).not.toHaveBeenCalled();expect(document.querySelectorAll('button.primary')).toHaveLength(1);
  fireEvent.click(document.querySelector('button.primary')!);
  await waitFor(()=>expect(host.run).toHaveBeenCalledOnce());
  expect(host.run).toHaveBeenCalledWith(action.operation,{inputs:host.inputs,params:expect.objectContaining(action.params)});
  if(slug==='json-validator'){
    await screen.findByText('Valid.');expect(screen.queryByRole('button',{name:'Download'})).toBeNull();
  }else{
    fireEvent.click(await screen.findByRole('button',{name:'Download'}));
    await waitFor(()=>expect(host.download).toHaveBeenCalledOnce());
    const output=vi.mocked(host.download).mock.calls[0]![0],text=new TextDecoder().decode(await host.files.read(output));
    expect(output.type).toBe(manifest.operations.find(op=>op.id===action.operation)!.output[0]);
    if(slug==='json-formatter'){expect(text).toContain('12345678901234567890');expect(text).toContain('1.10');}
    if(slug==='yaml-to-json')expect(JSON.parse(text).country).toBe('NO');
    if(slug==='xml-to-json')expect(JSON.parse(text).r['@id']).toBe('007');
  }
  expect(screen.queryByRole('alert')).toBeNull();expect(host.telemetry.track).not.toHaveBeenCalled();
});
it('shows validation errors with location and never offers a download',async()=>{
  const {host}=await hostFor('json-validator','{\n "a":1\n "b":2}');render(<Workspace host={host}/>);fireEvent.click(document.querySelector('button.primary')!);
  const result=await screen.findByLabelText('Validation result');await waitFor(()=>expect(result.textContent).toContain('Line 3, column 2.'));
  expect(screen.queryByRole('button',{name:'Download'})).toBeNull();expect(host.download).not.toHaveBeenCalled();
});
it('shows duplicate warnings for validation without creating an output',async()=>{
  const {host}=await hostFor('json-validator','{"a":1,"a":2}');render(<Workspace host={host}/>);fireEvent.click(document.querySelector('button.primary')!);
  await screen.findByText(/Duplicate keys found: 1/);expect(screen.queryByRole('button',{name:'Download'})).toBeNull();
});
it('runs changed options again, keeps the source, and downloads the new output explicitly',async()=>{
  const {host}=await hostFor('json-formatter','{"a":1}');render(<Workspace host={host}/>);fireEvent.click(document.querySelector('button.primary')!);await screen.findByRole('button',{name:'Download'});
  fireEvent.click(screen.getByRole('radio',{name:'Tabs'}));await waitFor(()=>expect(host.run).toHaveBeenCalledTimes(2));
  fireEvent.click(await screen.findByRole('button',{name:'Download'}));await waitFor(()=>expect(host.download).toHaveBeenCalledOnce());
  const output=vi.mocked(host.download).mock.calls[0]![0];expect(new TextDecoder().decode(await host.files.read(output))).toContain('\n\t"a"');expect(await host.files.read(host.inputs[0]!)).toBeDefined();
});
describe('actionable error codes, including platform and download failures',()=>{
  it.each(engineErrorCodes)('shows %s with the next step',async code=>{
    const {host}=await hostFor('json-formatter','{}');
    if(code!=='export-failed')host.run=vi.fn(async()=>{throw {code,detail:{line:7,col:9}};});
    else host.download=vi.fn(async()=>{throw {code};});
    render(<Workspace host={host}/>);fireEvent.click(document.querySelector('button.primary')!);
    if(code==='export-failed')fireEvent.click(await screen.findByRole('button',{name:'Download'}));
    const alert=await screen.findByRole('alert');expect(alert.textContent).toContain(manifest.content.en.errorMessages[code]);
    if(code!=='export-failed')expect(alert.textContent).toContain('Line 7, column 9.');
  });
  it('maps an untyped platform failure to the internal error without exposing its text',async()=>{
    const {host}=await hostFor('json-formatter','{}');host.run=vi.fn(async()=>{throw Error('private file contents');});render(<Workspace host={host}/>);fireEvent.click(document.querySelector('button.primary')!);
    const alert=await screen.findByRole('alert');expect(alert.textContent).toBe(manifest.content.en.errorMessages['internal-error']);expect(document.body.textContent).not.toContain('private file contents');
  });
});
it('displays every batch validation result and its location without downloads',async()=>{
  const {host,action}=await hostFor('json-validator','{}');host.inputs.push(await host.files.write(new TextEncoder().encode('[1,,2]'),{name:'broken.json',type:'application/json'}));
  render(<BatchWorkspace host={host} action={action}/>);
  await screen.findByText('Valid.');await screen.findByText('Needs a look.');expect(screen.getByRole('alert').textContent).toContain('Line 1, column 4.');
  expect(screen.queryByRole('button',{name:/^Download/})).toBeNull();expect(document.querySelector('.step-outcome')!.textContent).toBe('The check creates no download.');
});
it('displays batch parse errors, preserves successful downloads, and keeps per-file warnings',async()=>{
  const {host,action}=await hostFor('json-formatter','{"a":1,"a":2}');host.inputs.push(await host.files.write(new TextEncoder().encode('{\n"a":1\n"b":2}'),{name:'broken.json',type:'application/json'}));
  render(<BatchWorkspace host={host} action={action}/>);
  await screen.findByRole('button',{name:'Download ZIP'});expect(await screen.findByText(/broken.json.*Line 3, column 1/)).toBeTruthy();expect(await screen.findByText(/Duplicate keys found: 1/)).toBeTruthy();
  expect(screen.getByRole('button',{name:/Download private-config.json/})).toBeTruthy();
});
