// @vitest-environment jsdom
import React from 'react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import type { JsonValue, ToolManifest, WorkspaceHost } from '@repo/core/contract';
import { formatCount, resolveParams } from '@repo/core';
import { manifest as pdf } from '../packages/tools/pdf-kit/src/manifest';
import { manifest as sheet } from '../packages/tools/sheet-kit/src/manifest';
import { manifest as zip } from '../packages/tools/zip-kit/src/manifest';
import { manifest as doc } from '../packages/tools/doc-text/src/manifest';
import { manifest as image } from '../packages/tools/image-convert/src/manifest';
import PDF from '../packages/tools/pdf-kit/src/ui/Workspace';
import Sheet from '../packages/tools/sheet-kit/src/ui/Workspace';
import ZIP from '../packages/tools/zip-kit/src/ui/Workspace';
import Doc from '../packages/tools/doc-text/src/ui/Workspace';
import Image from '../packages/tools/image-convert/src/ui/Workspace';
const observerCallbacks:IntersectionObserverCallback[]=[];
beforeEach(()=>{
  observerCallbacks.length=0;
  vi.stubGlobal('IntersectionObserver',class {constructor(callback:IntersectionObserverCallback){observerCallbacks.push(callback);}observe(){}disconnect(){}});
  URL.createObjectURL=vi.fn(()=>'blob:preview');URL.revokeObjectURL=vi.fn();
});
afterEach(()=>{cleanup();vi.restoreAllMocks();vi.unstubAllGlobals();});
function setup(manifest:ToolManifest,mode:string,count=1,params:Record<string,JsonValue>={}){
  const type=manifest===pdf?mode==='from-images'?'image/png':'application/pdf':manifest===sheet?params.actionKind==='combine-sheets'?'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet':'text/csv':manifest===doc?'application/vnd.openxmlformats-officedocument.wordprocessingml.document':'image/png';
  const inputs=Array.from({length:count},(_,i)=>({id:`in-${i}`,name:`file-${i}.${manifest===pdf?'pdf':'png'}`,type,bytes:12}));
  const tables=inputs.map((ref,i)=>({id:ref.id,file:ref.name,name:`Table ${i}`,columns:['name'],rows:count,preview:[['Ada']],types:['text'],detection:{encoding:'utf-8',encodingSource:'detected',delimiter:',',delimiterUncertain:false,quote:'none',lineEnding:'LF',bom:false}}));
  const result={id:'out',name:'result.txt',type:'text/plain',bytes:10};
  const initial=resolveParams(Object.assign({},...manifest.operations.map(op=>op.params)),{mode,...params});
  const host:WorkspaceHost={manifest,locale:'en',initialParams:initial,inputs,intakeSource:'drop',files:{read:vi.fn(async()=>new TextEncoder().encode('hello')),write:vi.fn(),remove:vi.fn(async()=>{})},entitlements:{has:()=>false},telemetry:{track:vi.fn()},reset:vi.fn(),requestUnlock:vi.fn(),download:vi.fn(async()=>{}),run:vi.fn(async operation=>{
    if(operation==='inspect')return manifest===pdf?{outputs:[],summary:{total:count,documents:[{id:inputs[0]!.id,pages:Array.from({length:count},(_,i)=>({page:i+1,width:100,height:100,rotation:0}))}]}}:manifest===sheet?{outputs:[],summary:{tables}}:{outputs:[],summary:{entries:inputs.map((ref,i)=>({index:i,name:ref.name,size:12,compressed:10,directory:false})),totalEntries:count,fileIndices:inputs.map((_,i)=>i)}};
    if(operation==='photo-details')return {outputs:[],summary:{photos:inputs.map(ref=>({id:ref.id,camera:'',date:'',location:false,software:'',comment:'',orientation:1,removed:0}))}};
    if(operation==='capabilities')return {outputs:[],summary:{decodes:['image/png'],encodes:['image/png','image/jpeg','image/webp']}};
    return {outputs:[result],summary:{preview:'hello',pages:count,files:[],sheets:count,rows:count,columns:1}};
  })};
  return {host,tables,result};
}
function primary(){const buttons=document.querySelectorAll('button.primary');expect(buttons).toHaveLength(1);return buttons[0] as HTMLButtonElement;}
function guidance(manifest:ToolManifest,action:string){expect(document.querySelector('.step-question')?.textContent).toBe(manifest.content.en.ui[`question.${action}`]);expect(document.querySelector('.step-help')?.textContent).toBe(manifest.content.en.ui[`help.${action}`]);expect(document.querySelector('.step-outcome')?.textContent).toBeTruthy();}
for(const [manifest,Component] of [[pdf,PDF],[sheet,Sheet],[zip,ZIP],[doc,Doc],[image,Image]] as const){
  it.each(manifest.actions.map(action=>[action.id,action] as const))(`${manifest.id}: gives the %s action its own question, help, outcome and primary button`,async(id,action)=>{
    const {host}=setup(manifest,String(action.params.mode??action.operation),action.minFiles,{...action.params,...(id==='combine-sheets'?{actionKind:id}:{})});
    render(<Component host={host}/>);
    guidance(manifest,id);
    primary();
    expect(document.querySelector('.step-outcome')?.textContent).not.toMatch(/\{\w+\}/);
    expect(screen.queryByRole('progressbar')).toBeNull();
    await waitFor(()=>expect(host.run).toBeDefined());
  });
}
it('changes the PDF question and result preview when the action changes',async()=>{
  const {host}=setup(pdf,'organise',2),view=render(<PDF key="organise" host={host}/>);await waitFor(()=>expect(primary().textContent).toBe('Save 2 pages'));
  // The action is chosen outside the panel ("Change action" in the shell); the panel has no action drop-down.
  expect(screen.queryByLabelText(pdf.content.en.paramLabels.mode!)).toBeNull();
  view.rerender(<PDF key="images" host={{...host,initialParams:{...host.initialParams,mode:'images'}}}/>);
  guidance(pdf,'images');await waitFor(()=>expect(primary().textContent).toBe('Make 2 images'));expect(document.querySelector('.step-outcome')?.textContent).toBe("You'll get 2 images in one ZIP.");
});
it.each([1,2])('uses live PDF range and page counts for %s outputs',async n=>{
  const {host}=setup(pdf,'split',1,{ranges:n===1?'1':'1,2'});
  vi.mocked(host.run).mockResolvedValue({outputs:[],summary:{total:3,documents:[{id:'in-0',pages:[1,2,3].map(page=>({page,width:100,height:100,rotation:0}))}]}});
  render(<PDF host={host}/>);await waitFor(()=>expect(primary().textContent).toBe(`Split into ${n} ${n===1?'file':'files'}`));
  expect(document.querySelector('.step-outcome')?.textContent).toBe(n===1?"You'll get 1 PDF: page 1.":"You'll get 2 PDFs in one ZIP: page 1 and page 2.");
  fireEvent.change(screen.getByLabelText(pdf.content.en.paramLabels.ranges!),{target:{value:'wrong'}});expect(primary().disabled).toBe(true);expect(primary().textContent).toBe('Split PDF');
});
it.each([1,2])('names the Excel result and known sheet count %s',async n=>{
  const {host}=setup(sheet,'csv-xlsx',n);render(<Sheet host={host}/>);await waitFor(()=>expect(primary().disabled).toBe(false));
  expect(primary().textContent).toBe('Convert to Excel');expect(document.querySelector('.step-outcome')?.textContent).toBe(`You'll get one Excel file with ${n} ${n===1?'sheet':'sheets'}.`);
  expect(screen.queryByLabelText(sheet.content.en.paramLabels.mode!)).toBeNull();cleanup();
  const inspect=setup(sheet,'inspect',n);render(<Sheet host={inspect.host}/>);await waitFor(()=>expect(document.querySelector('.step-question')?.textContent).toBe(sheet.content.en.ui['done.inspect']));
});
it.each([1,3])('names ZIP and image results for %s inputs',async n=>{
  const z=setup(zip,'zip',n),view=render(<ZIP host={z.host}/>);expect(primary().textContent).toBe(`Zip ${n} ${n===1?'file':'files'}`);expect(document.querySelector('.step-outcome')?.textContent).toBe(`You'll get one ZIP with ${n} ${n===1?'file':'files'}.`);view.unmount();
  const i=setup(image,'convert',n);render(<Image host={i.host}/>);await waitFor(()=>expect(primary().disabled).toBe(false));expect(primary().textContent).toBe(`Make ${n} ${n===1?'image':'images'}`);expect(document.querySelector('.step-outcome strong')?.textContent).toContain(String(n));
});
it.each(['text','md','html','markdown'])('automatically prepares document %s without downloading or printing',async action=>{
  const {host}=setup(doc,action==='markdown'?'markdown':'word',1,{format:action==='markdown'?'html':action});const open=vi.spyOn(window,'open');render(<Doc host={host}/>);
  await waitFor(()=>expect(primary().textContent).toBe('Download'));expect(host.run).toHaveBeenCalledTimes(1);expect(host.download).not.toHaveBeenCalled();expect(open).not.toHaveBeenCalled();expect(document.querySelector('.step-help')).toBeNull();expect(document.querySelector('.step-question')?.textContent).toBe(doc.content.en.ui[`done.${action}`]);
});
it.each(['csv-json','json-csv','table-csv'])('automatically prepares unambiguous %s without a download or print',async mode=>{
  const {host}=setup(sheet,mode);const open=vi.spyOn(window,'open');render(<Sheet host={host}/>);await waitFor(()=>expect(primary().textContent).toBe('Download'));expect(vi.mocked(host.run).mock.calls.filter(([id])=>id===mode)).toHaveLength(1);expect(host.download).not.toHaveBeenCalled();expect(open).not.toHaveBeenCalled();
});
it.each(['encoding','delimiter'])('waits for confirmation of ambiguous %s',async ambiguity=>{
  const {host,tables}=setup(sheet,'csv-json');if(ambiguity==='encoding')tables[0]!.detection.encodingSource='suggested';else tables[0]!.detection.delimiterUncertain=true;
  render(<Sheet host={host}/>);await waitFor(()=>expect(primary().disabled).toBe(false));expect(host.run).toHaveBeenCalledTimes(1);expect(primary().textContent).toBe('Convert to JSON');fireEvent.click(primary());await waitFor(()=>expect(primary().textContent).toBe('Download'));
});
it('lists a ZIP immediately and never starts extraction or a download',async()=>{
  const {host}=setup(zip,'unzip',2);const open=vi.spyOn(window,'open');render(<ZIP host={host}/>);await screen.findByRole('table');expect(host.run).toHaveBeenCalledTimes(1);expect(host.download).not.toHaveBeenCalled();expect(open).not.toHaveBeenCalled();expect(primary().textContent).toBe('Download 2 files');
  expect(document.querySelectorAll('table .type-badge')).toHaveLength(2);
});
it('keeps Markdown printing explicit',async()=>{
  const {host}=setup(doc,'print');const open=vi.spyOn(window,'open');render(<Doc host={host}/>);expect(host.run).not.toHaveBeenCalled();expect(primary().textContent).toBe('Prepare PDF');fireEvent.click(primary());await waitFor(()=>expect(primary().textContent).toBe('Print PDF'));expect(open).not.toHaveBeenCalled();expect(host.download).not.toHaveBeenCalled();
});
it('starts the visible first thumbnail row before observer callbacks, with one job at a time',async()=>{
  vi.spyOn(Element.prototype,'getBoundingClientRect').mockImplementation(function(this:Element){const index=Array.from(this.closest('ol')?.querySelectorAll('.pdf-thumbnail')??[]).indexOf(this);const top=index<2?100:2000;return {top,bottom:top+192,height:192,width:192,left:0,right:192,x:0,y:top,toJSON(){}};});
  const {host,result}=setup(pdf,'organise',3);let running=0,max=0;const run=host.run;
  const inspect=await run('inspect',{inputs:host.inputs,params:{}});vi.mocked(host.run).mockClear();vi.mocked(host.run).mockImplementation(async operation=>{if(operation==='inspect')return inspect;running++;max=Math.max(max,running);await Promise.resolve();running--;return {outputs:[result]};});
  render(<PDF host={host}/>);await waitFor(()=>expect(vi.mocked(host.run).mock.calls.filter(([id])=>id==='thumbnail')).toHaveLength(2));expect(observerCallbacks).toHaveLength(3);expect(max).toBe(1);expect(vi.mocked(host.run).mock.calls.filter(([id])=>id==='thumbnail').map(([,request])=>request.params.page)).toEqual([1,2]);
});
it('makes icons immediately because there are no settings to choose',async()=>{
  const {host}=setup(image,'favicon');const open=vi.spyOn(window,'open');render(<Image host={host}/>);
  await waitFor(()=>expect(primary().textContent).toBe('Download'));expect(vi.mocked(host.run).mock.calls.filter(([id])=>id==='favicon')).toHaveLength(1);expect(host.download).not.toHaveBeenCalled();expect(open).not.toHaveBeenCalled();expect(document.querySelector('.step-help')).toBeNull();
});
it('changes document guidance with the format and prepares the new result',async()=>{
  const {host}=setup(doc,'word',1,{format:'text'});render(<Doc host={host}/>);await waitFor(()=>expect(primary().textContent).toBe('Download'));
  fireEvent.click(within(screen.getByRole('group',{name:doc.content.en.paramLabels.format!})).getByRole('radio',{name:doc.content.en.paramLabels.md!}));guidance(doc,'md');await waitFor(()=>expect(vi.mocked(host.run).mock.calls).toHaveLength(2));await waitFor(()=>expect(primary().textContent).toBe('Download'));expect(host.download).not.toHaveBeenCalled();
});
it.each([doc,sheet,image])('$id retries a failed automatic action without looping or downloading',async manifest=>{
  const {host,result}=setup(manifest,manifest===doc?'word':manifest===sheet?'csv-json':'favicon');
  const original=vi.mocked(host.run).getMockImplementation()!,operation=manifest===doc?'word':manifest===sheet?'csv-json':'favicon';let failed=false;
  vi.mocked(host.run).mockImplementation(async(id,request,progress)=>{if(id===operation&&!failed){failed=true;throw {code:'internal-error'};}return id===operation?{outputs:[result],summary:{preview:'hello'}}:original(id,request,progress);});
  const Component=manifest===doc?Doc:manifest===sheet?Sheet:Image;
  render(<Component host={host}/>);await screen.findByRole('alert');expect(vi.mocked(host.run).mock.calls.filter(([id])=>id===operation)).toHaveLength(1);expect(primary().disabled).toBe(false);fireEvent.click(primary());await waitFor(()=>expect(primary().textContent).toBe('Download'));expect(vi.mocked(host.run).mock.calls.filter(([id])=>id===operation)).toHaveLength(2);expect(host.download).not.toHaveBeenCalled();
});
it('automatically gets PDF text again when returning to that action',async()=>{
  const {host}=setup(pdf,'text');const open=vi.spyOn(window,'open');const view=render(<PDF key="text" host={host}/>);await waitFor(()=>expect(primary().textContent).toBe('Download'));expect(host.download).not.toHaveBeenCalled();expect(open).not.toHaveBeenCalled();
  // The shell opens a fresh workspace for each chosen action.
  view.rerender(<PDF key="split" host={{...host,initialParams:{...host.initialParams,mode:'split'}}}/>);guidance(pdf,'split');view.rerender(<PDF key="text-again" host={{...host,initialParams:{...host.initialParams,mode:'text'}}}/>);await waitFor(()=>expect(vi.mocked(host.run).mock.calls.filter(([id])=>id==='text')).toHaveLength(2));
});
it('changes split guidance for pages per file and for grouping rows',async()=>{
  const p=setup(pdf,'split',3,{ranges:'1,2-3'}),view=render(<PDF host={p.host}/>);await waitFor(()=>expect(primary().disabled).toBe(false));fireEvent.click(within(screen.getByRole('group',{name:pdf.content.en.paramLabels.splitMode!})).getByRole('radio',{name:pdf.content.en.ui['optionLabel.splitMode.every']!}));guidance(pdf,'split-every');expect(primary().textContent).toBe('Split into 3 files');view.unmount();
  const s=setup(sheet,'split');render(<Sheet host={s.host}/>);await waitFor(()=>expect(primary().disabled).toBe(false));fireEvent.click(within(screen.getByRole('group',{name:sheet.content.en.paramLabels.splitMode!})).getByRole('radio',{name:sheet.content.en.paramLabels.value!}));guidance(sheet,'split-value');expect(primary().disabled).toBe(true);expect(primary().textContent).toBe('Split CSV');
});
it.each([pdf,sheet,zip])('$id can retry a failed initial inspection',async manifest=>{
  const {host}=setup(manifest,manifest===pdf?'text':manifest===sheet?'csv-json':'unzip'),original=vi.mocked(host.run).getMockImplementation()!;let inspected=false;
  vi.mocked(host.run).mockImplementation(async(id,request,progress)=>{if(id==='inspect'&&!inspected){inspected=true;throw {code:'internal-error'};}return original(id,request,progress);});
  const Component=manifest===pdf?PDF:manifest===sheet?Sheet:ZIP;render(<Component host={host}/>);await screen.findByRole('alert');expect(primary().disabled).toBe(false);fireEvent.click(primary());await waitFor(()=>expect(screen.queryByRole('alert')).toBeNull());
  if(manifest!==zip)await waitFor(()=>expect(primary().textContent).toBe('Download'));else await within(screen.getByRole('table')).findByText('file-0.png');expect(host.download).not.toHaveBeenCalled();
});
it.each([doc,sheet,image,pdf])('$id runs its automatic conversion once under StrictMode',async manifest=>{
  const mode=manifest===doc?'word':manifest===sheet?'csv-json':manifest===image?'favicon':'text',operation=manifest===doc?'word':mode;
  const {host}=setup(manifest,mode);const Component=manifest===doc?Doc:manifest===sheet?Sheet:manifest===image?Image:PDF;
  render(<React.StrictMode><Component host={host}/></React.StrictMode>);await waitFor(()=>expect(primary().textContent).toBe('Download'));expect(vi.mocked(host.run).mock.calls.filter(([id])=>id===operation)).toHaveLength(1);expect(host.download).not.toHaveBeenCalled();
});
