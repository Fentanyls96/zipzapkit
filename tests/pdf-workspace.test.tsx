// @vitest-environment jsdom
import React from 'react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import type { ArtifactRef, JsonValue, WorkspaceHost } from '@repo/core/contract';
import Workspace from '../packages/tools/pdf-kit/src/ui/Workspace';
import { manifest } from '../packages/tools/pdf-kit/src/manifest';
const u=manifest.content.en.ui,l=manifest.content.en.paramLabels;
let observers:{callback:IntersectionObserverCallback;target:Element;disconnected:boolean}[]=[];
beforeEach(()=>{
  observers=[];
  vi.stubGlobal('IntersectionObserver',class {
    entry={callback:undefined as unknown as IntersectionObserverCallback,target:undefined as unknown as Element,disconnected:false};
    constructor(callback:IntersectionObserverCallback){this.entry.callback=callback;observers.push(this.entry);}
    observe(target:Element){this.entry.target=target;}
    disconnect(){this.entry.disconnected=true;}
  });
  vi.stubGlobal('requestAnimationFrame',(callback:()=>void)=>{callback();return 0;});
  URL.createObjectURL=vi.fn(()=>'blob:page');URL.revokeObjectURL=vi.fn();
});
afterEach(()=>{cleanup();vi.unstubAllGlobals();});
function setup(mode:string,count=1,extra:Record<string,JsonValue>={}) {
  const inputs:ArtifactRef[]=Array.from({length:count},(_,i)=>({id:`input-${i}`,name:`file-${i}.${mode==='from-images'?'png':'pdf'}`,bytes:100,type:mode==='from-images'?'image/png':'application/pdf'}));
  const output={id:'output',name:'done.pdf',type:'application/pdf',bytes:50};
  const host:WorkspaceHost={manifest,locale:'en',initialParams:{mode,...extra},inputs,intakeSource:'drop',files:{read:vi.fn(async()=>new Uint8Array([1])),write:vi.fn(),remove:vi.fn(async()=>{})},entitlements:{has:()=>false},telemetry:{track:()=>{}},requestUnlock:vi.fn(),download:vi.fn(async()=>{}),reset:vi.fn(),run:vi.fn(async(operation)=>operation==='inspect'?{outputs:[],summary:{total:3,documents:[{id:inputs[0]!.id,pages:[{page:1,width:100,height:200,rotation:0},{page:2,width:200,height:100,rotation:90},{page:3,width:100,height:100,rotation:0}]}]}}:operation==='thumbnail'?{outputs:[{...output,type:'image/png'}]}:{outputs:[output],summary:{pages:2,files:2,removed:1}})};
  const view=render(<Workspace host={host}/>);return {host,output,...view};
}
it.each([['merge',2,/Merge 2 files/],['split',1,/Split into 1 file/],['organise',1,/Save 3 pages/],['images',1,/Make 3 images/],['from-images',2,/Make PDF/]] as const)('runs %s on request, then switches the primary action to Download',async(mode,count,label)=>{
  const {host,output}=setup(mode,count,{ranges:'1-3'});await waitFor(()=>expect((screen.getByRole('button',{name:label}) as HTMLButtonElement).disabled).toBe(false));
  expect(vi.mocked(host.run).mock.calls.filter(call=>call[0]===mode)).toHaveLength(0);fireEvent.click(screen.getByRole('button',{name:label}));await screen.findByRole('button',{name:u.download!});
  expect(host.run).toHaveBeenCalledWith(mode,expect.objectContaining({inputs:host.inputs}),expect.any(Function));fireEvent.click(screen.getByRole('button',{name:u.download!}));expect(host.download).toHaveBeenCalledWith(output);
});
it('edits order, rotation, removal and duplication, and saves only the chosen pages',async()=>{
  const {host}=setup('organise');await screen.findByRole('list',{name:u.pagesLabel!});await waitFor(()=>expect(screen.getAllByRole('button',{name:u.rotate!})).toHaveLength(3));
  fireEvent.click(screen.getAllByRole('button',{name:u.rotate!})[1]!);fireEvent.click(screen.getAllByRole('button',{name:u.duplicate!})[1]!);fireEvent.click(screen.getAllByRole('button',{name:u.delete!})[0]!);fireEvent.click(screen.getAllByRole('button',{name:u.moveBefore!})[2]!);
  fireEvent.click(screen.getByRole('button',{name:/Save \d+ pages?/}));await screen.findByRole('button',{name:u.download!});
  const request=vi.mocked(host.run).mock.calls.find(call=>call[0]==='organise')![1];expect(JSON.parse(String(request.params.pages))).toEqual([{page:2,rotation:90},{page:3,rotation:0},{page:2,rotation:90}]);
});

it('uses singular page wording before and after saving an organised PDF',async()=>{
  const {host,output}=setup('organise');await screen.findByText('3 pages, 0 removed');
  fireEvent.click(screen.getAllByRole('button',{name:u.delete!})[0]!);fireEvent.click(screen.getAllByRole('button',{name:u.delete!})[0]!);
  expect(screen.getByRole('status').textContent).toBe('1 page, 2 removed');
  vi.mocked(host.run).mockResolvedValueOnce({outputs:[output],summary:{pages:1,removed:2}});
  fireEvent.click(screen.getByRole('button',{name:/Save \d+ pages?/}));await screen.findByRole('button',{name:u.download!});expect(screen.getByRole('status').textContent).toBe('1 page, 2 removed');
});
it('reorders input files using buttons, keyboard and drag',async()=>{
  const {host}=setup('merge',3);await waitFor(()=>expect((screen.getByRole('button',{name:/Merge \d+ files?/}) as HTMLButtonElement).disabled).toBe(false));
  const list=screen.getByRole('list',{name:u.files!});fireEvent.click(within(list).getAllByRole('button',{name:u.moveAfter!})[0]!);fireEvent.keyDown(within(list).getAllByRole('listitem')[0]!,{key:'ArrowDown',altKey:true});
  const rows=within(list).getAllByRole('listitem');fireEvent.drop(rows[0]!,{dataTransfer:{getData:()=> '2'}});fireEvent.click(screen.getByRole('button',{name:/Merge \d+ files?/}));await screen.findByRole('button',{name:u.download!});expect(vi.mocked(host.run).mock.calls.find(call=>call[0]==='merge')![1].inputs.map(ref=>ref.id)).toEqual(['input-2','input-0','input-1']);
});
it('applies ranges, every N, image format, scale and paper settings',async()=>{
  const first=setup('split',1,{ranges:'1-3'});await waitFor(()=>expect((screen.getByRole('button',{name:/Split (PDF|into \d+ files?)/}) as HTMLButtonElement).disabled).toBe(false));fireEvent.change(screen.getByLabelText(l.ranges!),{target:{value:'2-'}});fireEvent.click(screen.getByRole('button',{name:/Split (PDF|into \d+ files?)/}));await screen.findByRole('button',{name:u.download!});expect(vi.mocked(first.host.run).mock.calls.at(-1)![1].params.ranges).toBe('2-');
  fireEvent.click(within(screen.getByRole('group',{name:l.splitMode!})).getByRole('radio',{name:u['optionLabel.splitMode.every']!}));fireEvent.change(screen.getByLabelText(l.every!),{target:{value:'2'}});fireEvent.click(screen.getByRole('button',{name:/Split (PDF|into \d+ files?)/}));await screen.findByRole('button',{name:u.download!});expect(vi.mocked(first.host.run).mock.calls.at(-1)![1].params).toMatchObject({splitMode:'every',every:2});first.unmount();
  const second=setup('images');await waitFor(()=>expect((screen.getByRole('button',{name:/Make \d+ images?/}) as HTMLButtonElement).disabled).toBe(false));fireEvent.click(within(screen.getByRole('group',{name:l.format!})).getByRole('radio',{name:l['image/jpeg']!}));fireEvent.change(screen.getByLabelText(l.scale!),{target:{value:'2'}});fireEvent.click(screen.getByRole('button',{name:/Make \d+ images?/}));await screen.findByRole('button',{name:u.download!});expect(vi.mocked(second.host.run).mock.calls.at(-1)![1].params).toMatchObject({format:'image/jpeg',scale:2});second.unmount();
  const third=setup('from-images');fireEvent.click(within(screen.getByRole('group',{name:l.pageSize!})).getByRole('radio',{name:l.a4!}));fireEvent.change(screen.getByLabelText(l.margin!),{target:{value:'24'}});fireEvent.click(screen.getByRole('button',{name:u['buttonPlain.from-images']!}));await screen.findByRole('button',{name:u.download!});expect(vi.mocked(third.host.run).mock.calls.at(-1)![1].params).toMatchObject({pageSize:'a4',margin:24});
});
it('renders thumbnails only in view, serialises them and releases local artifacts and URLs',async()=>{
  const {host,unmount}=setup('organise');await waitFor(()=>expect(observers.filter(observer=>observer.target)).toHaveLength(3));expect(vi.mocked(host.run).mock.calls.filter(call=>call[0]==='thumbnail')).toHaveLength(0);
  const visible=observers.filter(observer=>observer.target);await act(async()=>{for(const observer of visible)observer.callback([{isIntersecting:true}] as IntersectionObserverEntry[],{} as IntersectionObserver);});
  await waitFor(()=>expect(host.files.remove).toHaveBeenCalledTimes(3));expect(screen.getAllByRole('img')).toHaveLength(3);expect(vi.mocked(host.run).mock.calls.filter(call=>call[0]==='thumbnail').map(call=>call[1].params.page)).toEqual([1,2,3]);
  await act(async()=>{visible[0]!.callback([{isIntersecting:false}] as IntersectionObserverEntry[],{} as IntersectionObserver);});expect(URL.revokeObjectURL).toHaveBeenCalled();unmount();expect(URL.revokeObjectURL).toHaveBeenCalledTimes(3);
});
it('detaches thumbnail sources before revoking URLs on scroll, page deletion, processing and unmount',async()=>{
  let nextUrl=0;
  const images=new Set<HTMLImageElement>();
  URL.createObjectURL=vi.fn(()=>`blob:page-${++nextUrl}`);
  URL.revokeObjectURL=vi.fn(url=>{
    // Include detached nodes: a removed image may still be loading its source.
    for(const image of images)expect(image.getAttribute('src')).not.toBe(url);
  });
  const {unmount}=setup('organise');
  await waitFor(()=>expect(observers.filter(observer=>observer.target)).toHaveLength(3));
  const activeObservers=()=>observers.filter(observer=>observer.target&&!observer.disconnected);
  const show=async()=>{
    // Saving pauses previews. Wait for React to attach the replacement observers.
    await waitFor(()=>expect(activeObservers()).toHaveLength(screen.getAllByRole('button',{name:u.delete!}).length));
    await act(async()=>{for(const observer of activeObservers())observer.callback([{isIntersecting:true}] as IntersectionObserverEntry[],{} as IntersectionObserver);});
    await waitFor(()=>expect(screen.getAllByRole('img').length).toBe(screen.getAllByRole('button',{name:u.delete!}).length));
    for(const image of screen.getAllByRole('img'))images.add(image as HTMLImageElement);
  };
  await show();
  await act(async()=>{observers[0]!.callback([{isIntersecting:false}] as IntersectionObserverEntry[],{} as IntersectionObserver);});
  expect(URL.revokeObjectURL).toHaveBeenCalledTimes(1);
  await show();
  fireEvent.click(screen.getAllByRole('button',{name:u.delete!})[1]!);
  expect(URL.revokeObjectURL).toHaveBeenCalledTimes(2);
  fireEvent.click(screen.getByRole('button',{name:/Save 2 pages/}));
  await screen.findByRole('button',{name:u.download!});
  expect(URL.revokeObjectURL).toHaveBeenCalledTimes(4);
  await show();
  unmount();
  expect(URL.revokeObjectURL).toHaveBeenCalledTimes(6);
  expect(vi.mocked(URL.revokeObjectURL).mock.calls.map(([url])=>url).sort()).toEqual(vi.mocked(URL.createObjectURL).mock.results.map(result=>result.value).sort());
});
it('automatically gets PDF text and lets a failed attempt retry',async()=>{
  const {host,output}=setup('text');
  vi.mocked(host.run).mockRejectedValueOnce({code:'no-text-layer'});
  expect((await screen.findByRole('alert')).textContent).toBe(manifest.content.en.errorMessages['no-text-layer']);
  expect(vi.mocked(host.run).mock.calls.filter(call=>call[0]==='text')).toHaveLength(1);
  expect(host.download).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole('button',{name:u['buttonPlain.text']!}));await screen.findByRole('button',{name:u.download!});
  expect(host.download).not.toHaveBeenCalled();fireEvent.click(screen.getByRole('button',{name:u.download!}));expect(host.download).toHaveBeenCalledWith(output);
});
it('opens the remove and extract actions with the appropriate controls',async()=>{
  const remove=setup('organise',1,{intent:'remove'});await waitFor(()=>expect(screen.getAllByRole('button',{name:u.delete!})).toHaveLength(3));fireEvent.click(screen.getAllByRole('button',{name:u.delete!})[0]!);fireEvent.click(screen.getByRole('button',{name:/Save \d+ pages?/}));await screen.findByRole('button',{name:u.download!});expect(vi.mocked(remove.host.run).mock.calls.at(-1)![1].params.intent).toBe('remove');remove.unmount();
  const extract=setup('split',1,{intent:'extract',ranges:'1'});await waitFor(()=>expect((screen.getByRole('button',{name:/Extract (pages|\d+ pages?)/}) as HTMLButtonElement).disabled).toBe(false));expect(screen.queryByLabelText(l.splitMode!)).toBeNull();fireEvent.change(screen.getByLabelText(l.ranges!),{target:{value:'1,3'}});fireEvent.click(screen.getByRole('button',{name:/Extract (pages|\d+ pages?)/}));await screen.findByRole('button',{name:u.download!});expect(vi.mocked(extract.host.run).mock.calls.at(-1)![1].params).toMatchObject({intent:'extract',ranges:'1,3'});
});
