// @vitest-environment jsdom
import React from 'react';
import {afterEach,beforeEach,expect,it,vi} from 'vitest';
import {cleanup,fireEvent,render,screen,waitFor} from '@testing-library/react';
import {webcrypto} from 'node:crypto';
import {unzipSync,strFromU8} from 'fflate';
import {MemoryFileStore,RejectingAssetLoader,StaticEntitlements} from '@repo/core/memory';
import {resolveParams} from '@repo/core';
import type {ToolManifest,ToolEngine,WorkspaceHost,JsonValue} from '@repo/core/contract';
import {manifest as photo} from '../packages/tools/image-convert/src/manifest';
import {manifest as sheet} from '../packages/tools/sheet-kit/src/manifest';
import {manifest as hash} from '../packages/tools/file-hash/src/manifest';
import {engine as photos} from '../packages/tools/image-convert/src/engine';
import {engine as sheets} from '../packages/tools/sheet-kit/src/engine';
import {engine as hashes} from '../packages/tools/file-hash/src/engine';
import Photo from '../packages/tools/image-convert/src/ui/Workspace';
import Sheet from '../packages/tools/sheet-kit/src/ui/Workspace';
import Hash from '../packages/tools/file-hash/src/ui/Workspace';
import {imageProbes} from '../packages/core/src/platform/browser/image-probes';
beforeEach(()=>vi.stubGlobal('crypto',webcrypto));
afterEach(()=>{cleanup();vi.unstubAllGlobals();});
async function setup(manifest:ToolManifest,engine:ToolEngine,mode:string,count:number,params:Record<string,JsonValue>={}){
 const files=new MemoryFileStore(),inputs=await Promise.all(Array.from({length:count},(_,i)=>files.write(manifest===photo?new Uint8Array(Buffer.from(imageProbes['image/png']!,'base64')):new TextEncoder().encode(manifest===sheet?`id,name\n002,Bo\n001,${i?'Ann':'Ada'}\n`:'abc'),{name:manifest===photo?`photo-${i}.png`:manifest===sheet?`table-${i}.csv`:`file-${i}.bin`,type:manifest===photo?'image/png':manifest===sheet?'text/csv':'application/octet-stream'})));
 const host:WorkspaceHost={manifest,locale:'en',inputs,initialParams:resolveParams(Object.assign({},...manifest.operations.map(op=>op.params)),{mode,...params}),files,intakeSource:'drop',entitlements:new StaticEntitlements(),telemetry:{track:vi.fn()},download:vi.fn(async()=>{}),reset:vi.fn(),requestUnlock:vi.fn(async()=>false),run:vi.fn(async(id,request)=>engine.operations[id]!(request,{files,assets:new RejectingAssetLoader(),entitlements:new StaticEntitlements(),capabilities:{tier:'minimal',supported:[],hardwareConcurrency:1},signal:{aborted:false},report:()=>{}}))};
 return host;
}
function primary(){return document.querySelector<HTMLButtonElement>('button.primary')!;}
function guide(manifest:ToolManifest,id:string){expect(document.querySelector('.step-question')?.textContent).toBe(manifest.content.en.ui[`question.${id}`]);expect(document.querySelector('.step-help')?.textContent).toBe(manifest.content.en.ui[`help.${id}`]);expect(document.querySelector('.step-outcome')?.textContent).toBeTruthy();}
it.each([1,3])('shows photo details before removal and names a result for %s inputs',async count=>{
 const host=await setup(photo,photos,'remove-details',count);render(<Photo host={host}/>);guide(photo,'remove-details');await waitFor(()=>expect(primary().disabled).toBe(false));expect(primary().textContent).toBe('Remove details');expect(screen.getAllByText('Location present')).toHaveLength(count);expect(vi.mocked(host.run).mock.calls.map(([id])=>id)).toEqual(['photo-details']);
 fireEvent.click(primary());await waitFor(()=>expect(primary().textContent).toBe('Download'));expect(host.download).not.toHaveBeenCalled();expect(document.querySelector('.step-question')?.textContent).toBe(photo.content.en.ui['done.remove-details']);fireEvent.click(primary());await waitFor(()=>expect(host.download).toHaveBeenCalledWith(expect.objectContaining({type:count>1?'application/zip':'image/png'})));
});
it.each(['sort','filter','compare','join'])('guides %s through its options, result and virtual preview',async mode=>{
 const pair=mode==='compare'||mode==='join',host=await setup(sheet,sheets,mode,pair?2:1,{header:'yes'});render(<Sheet host={host}/>);guide(sheet,mode);await screen.findByRole('region');
 if(mode==='sort'){fireEvent.change(screen.getByLabelText('Sort columns'),{target:{value:'#0'}});expect(primary().textContent).toBe('Save sorted CSV');}
 if(pair){fireEvent.change(screen.getByLabelText('Key column'),{target:{value:'#0'}});fireEvent.change(screen.getByLabelText('Other key column'),{target:{value:'#0'}});}
 await waitFor(()=>expect(primary().disabled).toBe(false));fireEvent.click(primary());await waitFor(()=>expect(primary().textContent).toBe(mode==='compare'?'Download report':'Download'));expect(host.download).not.toHaveBeenCalled();expect(document.querySelector('.step-question')?.textContent).toBe(sheet.content.en.ui[`done.${mode}`]);expect(document.querySelector('.step-outcome')?.textContent).toBeTruthy();
 if(mode==='compare'){expect(document.querySelectorAll('mark')).toHaveLength(2);expect(screen.getByText('Added: 0. Removed: 0. Changed: 1.')).toBeTruthy();}
 fireEvent.click(primary());await waitFor(()=>expect(host.download).toHaveBeenCalled());
});
it.each(['compare','join'])('runs %s with automatically selected keys from the shell defaults',async mode=>{
 const host=await setup(sheet,sheets,mode,2);
 // resolveParams supplies empty strings, rather than missing keys, on real pages.
 expect(host.initialParams).toMatchObject({key:'',rightKey:'',header:'auto'});
 render(<Sheet host={host}/>);
 await waitFor(()=>expect(primary().disabled).toBe(false));
 expect((screen.getByLabelText('Key column') as HTMLSelectElement).value).toBe('#0');
 expect((screen.getByLabelText('Other key column') as HTMLSelectElement).value).toBe('#0');
 fireEvent.click(primary());
 await waitFor(()=>expect(primary().textContent).toBe(mode==='compare'?'Download report':'Download'));
 expect(vi.mocked(host.run).mock.calls.find(([id])=>id===mode)![1].params).toMatchObject({key:'#0',rightKey:'#0'});
 fireEvent.click(primary());await waitFor(()=>expect(host.download).toHaveBeenCalledOnce());
 const output=vi.mocked(host.download).mock.calls[0]![0],bytes=await host.files.read(output);
 if(mode==='compare')expect(new TextDecoder().decode(bytes)).toContain('Changed,001,name,Ada,Ann');
 else {
  expect(Array.from(bytes.subarray(0,4))).toEqual([80,75,3,4]);
  const entries=unzipSync(bytes);expect(Object.keys(entries).sort()).toEqual(['joined.csv','keys.csv']);
  expect(strFromU8(entries['joined.csv']!)).toContain('001,Ada,001,Ann');
 }
});
it.each(['sort','filter'])('applies %s settings to CSV and TSV together, then offers one ZIP',async mode=>{
 const host=await setup(sheet,sheets,mode,2,{header:'yes'});host.inputs[1]!.type='text/tab-separated-values';render(<Sheet host={host}/>);await screen.findByRole('region');if(mode==='sort')fireEvent.change(screen.getByLabelText('Sort columns'),{target:{value:'#0'}});expect(screen.getByText(sheet.content.en.ui.batchTransform!)).toBeTruthy();fireEvent.click(primary());await waitFor(()=>expect(primary().textContent).toBe('Download'));fireEvent.click(primary());await waitFor(()=>expect(host.download).toHaveBeenCalledWith(expect.objectContaining({type:'application/zip'})));
});
it.each([1,3])('automatically makes checksums for %s files, compares pasted values without rerunning, and waits to download',async count=>{
 const host=await setup(hash,hashes,'hash',count);render(<React.StrictMode><Hash host={host}/></React.StrictMode>);await waitFor(()=>expect(primary().textContent).toBe('Download checksums'));expect(host.run).toHaveBeenCalledTimes(1);expect(host.download).not.toHaveBeenCalled();expect(document.querySelectorAll('tbody tr')).toHaveLength(count);expect(document.querySelector('.step-question')?.textContent).toBe(hash.content.en.ui['done.checksum']);expect(document.querySelector('.step-outcome')?.textContent).toBeTruthy();
 fireEvent.change(screen.getByLabelText('Expected checksum'),{target:{value:'BA7816BF8F01CFEA414140DE5DAE2223B00361A396177A9CB410FF61F20015AD'}});expect(screen.getAllByText('Matches')).toHaveLength(count);expect(host.run).toHaveBeenCalledTimes(1);
 fireEvent.change(screen.getByLabelText('Expected checksum'),{target:{value:'bad'}});expect(screen.getByRole('alert').textContent).toBe(hash.content.en.ui.invalidExpected);
 fireEvent.click(primary());await waitFor(()=>expect(host.download).toHaveBeenCalled());
});
it('retries failed checksum work without automatically looping',async()=>{
 const host=await setup(hash,hashes,'hash',1);vi.mocked(host.run).mockRejectedValueOnce({code:'file-unavailable'});render(<Hash host={host}/>);await screen.findByRole('alert');expect(host.run).toHaveBeenCalledTimes(1);fireEvent.click(primary());await waitFor(()=>expect(primary().textContent).toBe('Download checksums'));expect(host.run).toHaveBeenCalledTimes(2);
});
