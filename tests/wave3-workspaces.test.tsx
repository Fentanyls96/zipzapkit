// @vitest-environment jsdom
import React from 'react';
import { webcrypto } from 'node:crypto';
import { Blob as NodeBlob } from 'node:buffer';
import { readFile } from 'node:fs/promises';
import { zipSync, unzipSync } from 'fflate';
import { afterEach,beforeEach,expect,it,vi } from 'vitest';
import { cleanup,fireEvent,render,screen,waitFor,within } from '@testing-library/react';
import type { EngineContext,ToolEngine,ToolManifest,WorkspaceHost } from '@repo/core/contract';
import { MemoryFileStore,NoopTelemetry,RejectingAssetLoader,StaticEntitlements } from '@repo/core/memory';
import { createNodeImageCodec } from '@repo/core/node';
import { resolveParams } from '@repo/core';
import { manifest as zm } from '../packages/tools/zip-kit/src/manifest';
import { manifest as dm } from '../packages/tools/doc-text/src/manifest';
import { manifest as im } from '../packages/tools/image-convert/src/manifest';
import { engine as ze } from '../packages/tools/zip-kit/src/engine';
import { engine as de } from '../packages/tools/doc-text/src/engine';
import { engine as ie } from '../packages/tools/image-convert/src/engine';
import Zip from '../packages/tools/zip-kit/src/ui/Workspace';
import Docs from '../packages/tools/doc-text/src/ui/Workspace';
import Images from '../packages/tools/image-convert/src/ui/Workspace';
const DOCX='application/vnd.openxmlformats-officedocument.wordprocessingml.document';
beforeEach(()=>{vi.stubGlobal('crypto',webcrypto);vi.stubGlobal('Blob',NodeBlob);URL.createObjectURL=vi.fn(()=>`blob:${Math.random()}`);URL.revokeObjectURL=vi.fn();});
afterEach(()=>{cleanup();vi.restoreAllMocks();vi.unstubAllGlobals();});
async function setup(manifest:ToolManifest,engine:ToolEngine,name:string,type:string,params:Record<string,string|number|boolean>){
 const files=new MemoryFileStore(),ref=await files.write(new Uint8Array(await readFile(`packages/tools/${manifest.id}/fixtures/${name}`)),{name,type}),image=createNodeImageCodec();
 const ctx:EngineContext={files,image,signal:{aborted:false},assets:new RejectingAssetLoader(),entitlements:new StaticEntitlements(),capabilities:{supported:[],tier:'minimal',hardwareConcurrency:1},report:()=>{}};
 const schema=Object.assign({},...manifest.operations.map(op=>op.params));
 const host:WorkspaceHost={manifest,locale:'en',initialParams:resolveParams(schema,params,{}),inputs:[ref],intakeSource:'drop',files,entitlements:ctx.entitlements,telemetry:new NoopTelemetry(),reset:vi.fn(),requestUnlock:vi.fn(async()=>false),download:vi.fn(async()=>{}),run:vi.fn((operation,request)=>engine.operations[operation]!(request,ctx))};return {host,ctx};
}
it('zips files on demand, applies compression and folder choices, then downloads',async()=>{
 const h=await setup(zm,ze,'files.zip','application/zip',{mode:'zip'});render(<Zip host={h.host}/>);expect(h.host.run).not.toHaveBeenCalled();
 fireEvent.click(within(screen.getByRole('group',{name:zm.content.en.paramLabels.level!})).getByRole('radio',{name:zm.content.en.paramLabels['0']!}));fireEvent.click(screen.getByLabelText(zm.content.en.paramLabels.keepFolders!));fireEvent.click(screen.getByRole('button',{name:/Zip \d+ files?/}));
 const download=await screen.findByRole('button',{name:zm.content.en.ui.download!});fireEvent.click(download);await waitFor(()=>expect(h.host.download).toHaveBeenCalledOnce());expect(h.host.run).toHaveBeenCalledWith('zip',expect.objectContaining({params:{level:'0',keepFolders:false}}));
});
it('lists ZIP sizes, downloads one, selected or all and clears selection',async()=>{
 const h=await setup(zm,ze,'files.zip','application/zip',{mode:'unzip'});render(<Zip host={h.host}/>);await screen.findByText('notes/hello.txt');expect(screen.getByText('20 B')).toBeTruthy();
 fireEvent.click(screen.getByRole('button',{name:zm.content.en.ui.selectNone!}));expect((screen.getByRole('button',{name:zm.content.en.ui['buttonPlain.unzip']!}) as HTMLButtonElement).disabled).toBe(true);
 fireEvent.click(screen.getByLabelText('Select image.bin'));fireEvent.click(screen.getByRole('button',{name:/Download \d+ files?/}));await waitFor(()=>expect(h.host.download).toHaveBeenCalledTimes(1));
 fireEvent.click(screen.getByRole('button',{name:zm.content.en.ui.downloadAll!}));await waitFor(()=>expect(h.host.download).toHaveBeenCalledTimes(3));
 fireEvent.click(screen.getAllByRole('button',{name:zm.content.en.ui.downloadOne!})[0]!);await waitFor(()=>expect(h.host.download).toHaveBeenCalledTimes(4));expect(h.host.requestUnlock).not.toHaveBeenCalled();
});
it('shows the skipped count while offering and downloading safe files',async()=>{
 const h=await setup(zm,ze,'zip-slip.zip','application/zip',{mode:'unzip'});render(<Zip host={h.host}/>);
 await screen.findByText('safe.txt');expect(screen.getByText('Skipped 1 unsafe entry. Only safe files are available to download.').getAttribute('role')).toBe('status');
 expect(screen.queryByText('../outside.txt')).toBeNull();expect(screen.queryByRole('alert')).toBeNull();
 fireEvent.click(screen.getByRole('button',{name:'Download 1 file'}));
 await waitFor(()=>expect(h.host.download).toHaveBeenCalledWith(expect.objectContaining({name:'safe.txt'})));
 const ref=vi.mocked(h.host.download).mock.calls[0]![0];expect(new TextDecoder().decode(await h.host.files.read(ref))).toBe('Safe file from the archive.\n');
 expect(screen.getByText(/Skipped 1 unsafe entry/)).toBeTruthy();
});
it('shows a plural skipped note and disables downloads when no safe files remain',async()=>{
 const h=await setup(zm,ze,'zip-slip.zip','application/zip',{mode:'unzip'});
 h.host.inputs=[await h.host.files.write(zipSync({'../a':new Uint8Array([1]),'/b':new Uint8Array([2])}),{name:'unsafe.zip',type:'application/zip'})];
 render(<Zip host={h.host}/>);await screen.findByText('Skipped 2 unsafe entries. Only safe files are available to download.');
 expect(screen.getByText(zm.content.en.ui.empty!)).toBeTruthy();
 for(const name of [zm.content.en.ui['buttonPlain.unzip']!,zm.content.en.ui.downloadAll!])expect((screen.getByRole('button',{name}) as HTMLButtonElement).disabled).toBe(true);
 expect(h.host.download).not.toHaveBeenCalled();
});
it.each(['zip-bomb.zip','locked.zip'])('shows an actionable error for %s',async(name)=>{
 const h=await setup(zm,ze,name,'application/zip',{mode:'unzip'});render(<Zip host={h.host}/>);expect((await screen.findByRole('alert')).textContent).toMatch(/Recreate|Unlock/);expect(h.host.download).not.toHaveBeenCalled();
});
it.each(['text','md','html'])('exports and downloads the Word %s action as soon as the file is loaded',async(format)=>{
 const h=await setup(dm,de,'content.docx',DOCX,{mode:'word',format});render(<Docs host={h.host}/>);expect((within(screen.getByRole('group',{name:dm.content.en.paramLabels.format!})).getByRole('radio',{name:dm.content.en.paramLabels[format]!}) as HTMLInputElement).checked).toBe(true);
 const download=await screen.findByRole('button',{name:dm.content.en.ui.download!});const preview=screen.getByLabelText(dm.content.en.ui.preview!);expect(preview.textContent).toContain('Box notes');fireEvent.click(download);await waitFor(()=>expect(h.host.download).toHaveBeenCalledWith(expect.objectContaining({name:'document.zip'})));
 const ref=vi.mocked(h.host.download).mock.calls[0]![0],entries=unzipSync(await h.host.files.read(ref)),text=new TextDecoder().decode(entries[`document.${format==='text'?'txt':format==='md'?'md':'html'}`]);
 if(format==='html'){expect(screen.getByText(dm.content.en.ui.htmlNote!)).toBeTruthy();expect(preview.querySelector('h1')).toBeNull();expect(preview.textContent).not.toContain('<h1>');expect(text).toContain('<h1>');}
 else {expect(preview.textContent).toBe(text);expect(screen.queryByText(dm.content.en.ui.htmlNote!)).toBeNull();if(format==='md'){expect(preview.textContent).toContain('# Box notes');expect(preview.textContent).toContain('**Bold**');}}
});
it.each(['text','md'])('shows the exact empty %s export rather than the empty-state prompt',async format=>{
 const h=await setup(dm,de,'text.docx',DOCX,{mode:'word',format});
 const output=await h.host.files.write(new Uint8Array(),{name:`document.${format==='text'?'txt':'md'}`,type:format==='text'?'text/plain':'text/markdown'});
 vi.mocked(h.host.run).mockResolvedValue({outputs:[output],summary:{preview:''}});render(<Docs host={h.host}/>);
 await screen.findByRole('button',{name:dm.content.en.ui.download!});expect(screen.getByLabelText(dm.content.en.ui.preview!).textContent).toBe('');
});
it.each(['markdown','print'])('prepares the Markdown %s action; printing follows a separate click',async(mode)=>{
 const h=await setup(dm,de,'notes.md','text/markdown',{mode});const popup={opener:{},document:{open:vi.fn(),write:vi.fn(),close:vi.fn()},focus:vi.fn(),print:vi.fn(),close:vi.fn()};const open=vi.spyOn(window,'open').mockReturnValue(popup as unknown as Window);
 render(<Docs host={h.host}/>);expect(open).not.toHaveBeenCalled();if(mode==='print')fireEvent.click(screen.getByRole('button',{name:dm.content.en.ui['buttonPlain.print']!}));
 const button=await screen.findByRole('button',{name:mode==='print'?dm.content.en.ui.print!:dm.content.en.ui.download!});expect(open).not.toHaveBeenCalled();await waitFor(()=>expect((button as HTMLButtonElement).disabled).toBe(false));fireEvent.click(button);
 if(mode==='print'){expect(open).toHaveBeenCalledOnce();expect(popup.document.write).toHaveBeenCalledWith(expect.stringContaining('@media print'));expect(popup.print).toHaveBeenCalledOnce();expect(popup.opener).toBeNull();}else await waitFor(()=>expect(h.host.download).toHaveBeenCalledOnce());
});
it('explains blocked printing and allows retry',async()=>{
 const h=await setup(dm,de,'notes.md','text/markdown',{mode:'print'});vi.spyOn(window,'open').mockReturnValue(null);render(<Docs host={h.host}/>);fireEvent.click(screen.getByRole('button',{name:dm.content.en.ui['buttonPlain.print']!}));const button=await screen.findByRole('button',{name:dm.content.en.ui.print!});await waitFor(()=>expect((button as HTMLButtonElement).disabled).toBe(false));fireEvent.click(button);expect((await screen.findByRole('alert')).textContent).toBe(dm.content.en.ui.printFailed);
});
it.each(['crop','rotate','svg','favicon'])('previews and explicitly saves the image %s action',async(mode)=>{
 const name=mode==='svg'?'hostile.svg':'rgba-metadata.png',type=mode==='svg'?'image/svg+xml':'image/png',h=await setup(im,ie,name,type,{mode});
 if(mode==='svg')h.ctx.image={...h.ctx.image!,decode:async()=>({width:2,height:1,data:new Uint8Array(8)})};const view=render(<Images host={h.host}/>);expect(h.host.run).not.toHaveBeenCalled();
 if(mode==='crop'){fireEvent.click(within(screen.getByRole('group',{name:im.content.en.paramLabels.aspect!})).getByRole('radio',{name:im.content.en.paramLabels.custom!}));fireEvent.change(screen.getByLabelText(im.content.en.paramLabels.ratioWidth!),{target:{value:'4'}});fireEvent.change(screen.getByLabelText(im.content.en.paramLabels.ratioHeight!),{target:{value:'3'}});}
 if(mode==='rotate'){fireEvent.click(within(screen.getByRole('group',{name:im.content.en.paramLabels.angle!})).getByRole('radio',{name:im.content.en.paramLabels['90']!}));fireEvent.click(screen.getByLabelText(im.content.en.paramLabels.flipX!));}
 if(mode==='svg')fireEvent.change(screen.getByLabelText(im.content.en.paramLabels.svgWidth!),{target:{value:'128'}});
 await screen.findByRole('img',{name:im.content.en.ui.livePreview!});expect(vi.mocked(h.host.run).mock.calls.map(call=>call[0])).toEqual(mode==='svg'?['svg']:mode==='favicon'?['favicon','preview']:['preview']);
 expect(h.host.download).not.toHaveBeenCalled();if(!['favicon','svg'].includes(mode))fireEvent.click(screen.getByRole('button',{name:im.content.en.ui[`buttonPlain.${mode}`]!}));const download=await screen.findByRole('button',{name:im.content.en.ui.download!});fireEvent.click(download);await waitFor(()=>expect(h.host.download).toHaveBeenCalledOnce());expect(h.host.requestUnlock).not.toHaveBeenCalled();view.unmount();expect(URL.revokeObjectURL).toHaveBeenCalled();
});
