// @vitest-environment jsdom
import React from 'react';
import { afterEach,beforeEach,expect,it,vi } from 'vitest';
import { cleanup,fireEvent,render,screen,waitFor } from '@testing-library/react';
import type { ArtifactRef,JsonValue,OperationResult,WorkspaceHost } from '@repo/core/contract';
import { matchingActions,matchSelection,resolveParams } from '@repo/core';
import { manifest } from '../packages/tools/pdf-kit/src/manifest';
import Workspace from '../packages/tools/pdf-kit/src/ui/Workspace';
import { upgradeModes } from '../packages/tools/pdf-kit/src/upgrade';
const u=manifest.content.en.ui,l=manifest.content.en.paramLabels;
beforeEach(()=>{
  URL.createObjectURL=vi.fn(()=>'blob:preview');URL.revokeObjectURL=vi.fn();
  vi.stubGlobal('IntersectionObserver',class{observe(){}disconnect(){}});
  vi.stubGlobal('PointerEvent',class extends MouseEvent{pointerId:number;constructor(type:string,init:PointerEventInit={}){super(type,init);this.pointerId=init.pointerId??1;}});
  HTMLCanvasElement.prototype.setPointerCapture=vi.fn();HTMLImageElement.prototype.setPointerCapture=vi.fn();
  vi.spyOn(HTMLCanvasElement.prototype,'getContext').mockReturnValue({clearRect(){},beginPath(){},moveTo(){},quadraticCurveTo(){},lineTo(){},stroke(){},arc(){},fill(){}} as unknown as CanvasRenderingContext2D);
  vi.spyOn(Element.prototype,'getBoundingClientRect').mockReturnValue({left:0,top:0,width:600,height:200,right:600,bottom:200,x:0,y:0,toJSON(){}});
});
afterEach(()=>{cleanup();vi.restoreAllMocks();vi.unstubAllGlobals();});
function setup(mode:string,count=1,extra:Record<string,JsonValue>={}){
  const inputs:ArtifactRef[]=Array.from({length:count},(_,i)=>({id:`in-${i}`,name:`document-${i}.pdf`,type:'application/pdf',bytes:100}));
  const outputs=inputs.map((_,i)=>({id:`out-${i}`,name:`copy-${i}.pdf`,type:'application/pdf',bytes:80})),zip={id:'zip',name:'results.zip',type:'application/zip',bytes:100};
  const details={pages:3,before:100,after:80,smaller:true,removed:{infoFields:['Title'],xmp:1,javascript:1,attachments:1,thumbnails:1,comments:0}};
  const host:WorkspaceHost={manifest,locale:'en',initialParams:{mode,...extra},inputs,intakeSource:'drop',files:{read:vi.fn(async()=>new Uint8Array([1,2])),write:vi.fn(),remove:vi.fn(async()=>{})},entitlements:{has:()=>false},telemetry:{track:vi.fn()},requestUnlock:vi.fn(),download:vi.fn(async()=>{}),reset:vi.fn(),run:vi.fn(async(op):Promise<OperationResult>=>{
    if(op==='inspect')return {outputs:[],summary:{total:3,documents:[{id:'in-0',pages:[1,2,3].map(page=>({page,width:300,height:400,rotation:0}))}]}};
    if(op==='signature')return {outputs:[],summary:{png:'pixel',width:200,height:60}};
    if(op==='preview'||op==='thumbnail')return {outputs:[{id:'preview',name:'preview.png',type:'image/png',bytes:2}],summary:{width:300,height:400,page:1}};
    if(op==='__for-each')return {outputs:[...outputs,zip],summary:{completed:count,failed:0,archive:zip.id,files:inputs.map((ref,i)=>({input:ref.id,outputs:[outputs[i]!.id],summary:details}))}};
    return {outputs:[outputs[0]!],summary:details};
  })};
  const onOptionsChange=vi.fn();return {host,outputs,zip,onOptionsChange,...render(<Workspace host={host} onOptionsChange={onOptionsChange}/>)};
}
async function prepare(mode:string){
  if(mode==='protect')fireEvent.change(screen.getByLabelText(l.password!),{target:{value:'secret'}});
  if(mode==='sign'){fireEvent.change(screen.getByLabelText(l.signatureKind!),{target:{value:'type'}});fireEvent.change(screen.getByLabelText(l.signatureText!),{target:{value:'Ada'}});await screen.findByAltText(u.signatureMove!);}
}
for(const mode of upgradeModes)it.each([1,2])('%s file guide, result button and outcome for '+mode,async count=>{
  const {host,outputs,zip,onOptionsChange}=setup(mode,count);
  expect(document.querySelector('.step-question')?.textContent).toBe(u[`question.${mode}`]);expect(document.querySelector('.step-help')?.textContent).toBe(u[`help.${mode}`]);
  expect(document.querySelector('.step-outcome')?.textContent).toContain(count===1?'PDF':'2 separate PDFs');expect(document.querySelectorAll('button.primary')).toHaveLength(1);
  await prepare(mode);const button=screen.getByRole('button',{name:u[`buttonPlain.${mode}`]!});await waitFor(()=>expect((button as HTMLButtonElement).disabled).toBe(false));
  expect(vi.mocked(host.run).mock.calls.filter(([id])=>id===mode||id==='__for-each')).toHaveLength(0);fireEvent.click(button);
  await screen.findByRole('button',{name:count===1?u.download!:u.batchZip!});expect(host.download).not.toHaveBeenCalled();
  const call=vi.mocked(host.run).mock.calls.find(([id])=>id===(count===1?mode:'__for-each'))!;expect(call[1].inputs).toEqual(host.inputs);
  const options=(count===1?call[1].params:call[1].params.options) as Record<string,JsonValue>;expect(options.mode).toBe(mode);
  if(mode==='protect'){expect(options.password).toBe('secret');expect((screen.getByLabelText(l.password!) as HTMLInputElement).value).toBe('');}
  expect(JSON.stringify(onOptionsChange.mock.calls)).not.toContain('secret');expect(JSON.stringify(onOptionsChange.mock.calls)).not.toContain('signatureData');
  fireEvent.click(screen.getByRole('button',{name:count===1?u.download!:u.batchZip!}));expect(host.download).toHaveBeenCalledWith(count===1?outputs[0]:zip);
});
it('clears wrong passwords after errors, never stores them and allows an empty unlock password',async()=>{
  const {host}=setup('unlock');fireEvent.change(screen.getByLabelText(l.password!),{target:{value:'wrong'}});vi.mocked(host.run).mockRejectedValueOnce({code:'wrong-password'});fireEvent.click(screen.getByRole('button',{name:u['buttonPlain.unlock']!}));await screen.findByText(manifest.content.en.errorMessages['wrong-password']!);
  expect((screen.getByLabelText(l.password!) as HTMLInputElement).value).toBe('');expect(localStorage.length).toBe(0);expect(sessionStorage.length).toBe(0);expect(location.search).toBe('');
  fireEvent.click(screen.getByRole('button',{name:u['buttonPlain.unlock']!}));await screen.findByRole('button',{name:u.download!});expect(vi.mocked(host.run).mock.calls.filter(([op])=>op==='unlock').at(-1)![1].params.password).toBe('');
});
it('offers Unlock first and resumes the original PDF action and options with unencrypted copies',async()=>{
  const {host,outputs}=setup('organise',1,{intent:'remove'});
  // The initial inspect promise is still pending when its queued rejection is installed.
  cleanup();vi.mocked(host.run).mockRejectedValueOnce({code:'locked-pdf'});render(<Workspace host={host}/>);
  fireEvent.click(await screen.findByRole('button',{name:u.unlockFirst!}));expect(document.querySelector('.step-question')?.textContent).toBe(u['question.unlock']);
  fireEvent.change(screen.getByLabelText(l.password!),{target:{value:'opens'}});fireEvent.click(screen.getByRole('button',{name:u['buttonPlain.unlock']!}));
  fireEvent.click(await screen.findByRole('button',{name:u.unlockContinue!}));await screen.findByRole('list',{name:u.pagesLabel!});expect(document.querySelector('.step-question')?.textContent).toBe(u['question.remove']);
  expect(vi.mocked(host.run).mock.calls.filter(([op])=>op==='inspect').at(-1)![1].inputs).toEqual(outputs);
});
it.each(['numbers','watermark'])('refreshes %s previews with latest options, closes temporary artifacts and revokes URLs',async mode=>{
  const {host,unmount}=setup(mode);await screen.findByAltText(u.previewLive!);
  const field=mode==='numbers'?l.firstPage!:l.watermarkText!;fireEvent.change(screen.getByLabelText(field),{target:{value:mode==='numbers'?'2':'CONFIDENTIAL'}});
  await waitFor(()=>expect(vi.mocked(host.run).mock.calls.filter(([id])=>id==='preview').length).toBeGreaterThan(1));
  const params=vi.mocked(host.run).mock.calls.filter(([id])=>id==='preview').at(-1)![1].params;expect(params[mode==='numbers'?'firstPage':'watermarkText']).toBe(mode==='numbers'?2:'CONFIDENTIAL');
  await waitFor(()=>expect(host.files.remove).toHaveBeenCalledWith('preview'));unmount();expect(URL.revokeObjectURL).toHaveBeenCalled();
});
it('draws with pointer capture, keeps a drawing only in session memory, supports typing and keyboard placement',async()=>{
  const first=setup('sign');const canvas=screen.getByRole('img',{name:u.signatureCanvas!});
  fireEvent.pointerDown(canvas,{pointerId:2,clientX:10,clientY:20});fireEvent.pointerMove(canvas,{pointerId:2,clientX:100,clientY:50});fireEvent.pointerUp(canvas,{pointerId:2});
  await screen.findByAltText(u.signatureMove!);expect(HTMLCanvasElement.prototype.setPointerCapture).toHaveBeenCalledWith(2);
  fireEvent.click(screen.getByLabelText(u.keepSignature!));first.unmount();
  const second=setup('sign');await screen.findByAltText(u.signatureMove!);expect((screen.getByLabelText(u.keepSignature!) as HTMLInputElement).checked).toBe(true);
  const signature=screen.getByAltText(u.signatureMove!);fireEvent.keyDown(signature,{key:'ArrowRight'});expect(Number((screen.getByLabelText(l.signatureX!) as HTMLInputElement).value)).toBeCloseTo(0.11);
  fireEvent.pointerDown(signature,{pointerId:3,clientX:100,clientY:160});fireEvent.pointerMove(signature,{pointerId:3,clientX:200,clientY:170});fireEvent.pointerUp(signature,{pointerId:3});expect(Number((screen.getByLabelText(l.signatureX!) as HTMLInputElement).value)).toBeGreaterThan(0.11);
  expect(localStorage.length).toBe(0);expect(sessionStorage.length).toBe(0);expect(second.host.files.write).not.toHaveBeenCalled();fireEvent.click(screen.getByLabelText(u.keepSignature!));
});
it('shows real compression sizes and explicitly offers an unchanged original',async()=>{
  const {host,outputs}=setup('compress');vi.mocked(host.run).mockResolvedValueOnce({outputs:[outputs[0]!],summary:{before:100,after:100,smaller:false}});fireEvent.click(screen.getByRole('button',{name:u['buttonPlain.compress']!}));await screen.findByText(u.nothingSmaller!);expect(screen.getByText('document-0.pdf: 100 B → 100 B')).toBeTruthy();expect(screen.queryByText(/% smaller/)).toBeNull();expect(host.download).not.toHaveBeenCalled();
});
it('says how much smaller the copy is and explains the chosen level',async()=>{
  const {host,outputs}=setup('compress');expect(screen.getByText(u['compressionHelp.balanced']!)).toBeTruthy();
  vi.mocked(host.run).mockResolvedValueOnce({outputs:[outputs[0]!],summary:{before:1950347,after:522099,smaller:true}});fireEvent.click(screen.getByRole('button',{name:u['buttonPlain.compress']!}));
  expect(await screen.findByText('73% smaller')).toBeTruthy();expect(screen.getByText('document-0.pdf: 2.0 MB → 522 KB')).toBeTruthy();
});
it('names removed metadata categories without exposing values and makes comment removal explicit',async()=>{
  const {host}=setup('clean');fireEvent.click(screen.getByLabelText(l.removeComments!));fireEvent.click(screen.getByRole('button',{name:u['buttonPlain.clean']!}));await screen.findByText(u.removalList!);expect(screen.getByText('Info fields: Title')).toBeTruthy();expect(vi.mocked(host.run).mock.calls.filter(([op])=>op==='clean').at(-1)![1].params.removeComments).toBe(true);expect(screen.getByText(u.cleanNotice!)).toBeTruthy();
});
it('preselects every non-secret option from URLs, excludes signature data and passwords, and keeps mixed type routing honest',()=>{
  const schema=Object.assign({},...manifest.operations.map(op=>op.params)),query=new URLSearchParams('mode=numbers&position=top-right&startNumber=42&firstPage=2&numberFormat=fraction&fontSize=18&watermarkText=PRIVATE&opacity=0.5&watermarkStyle=centred&watermarkSize=60&ranges=2-3&signatureKind=type&keepDrawing=true&signatureX=0.4&signatureY=0.2&signatureWidth=0.5&removeComments=true&compression=strong&password=secret&signatureText=private&signatureStrokes=private&signatureData=private&signatureUpload=private');
  const params=resolveParams(schema,{},query);expect(params).toMatchObject({position:'top-right',startNumber:42,firstPage:2,numberFormat:'fraction',fontSize:18,watermarkText:'PRIVATE',opacity:0.5,watermarkStyle:'centred',watermarkSize:60,ranges:'2-3',signatureKind:'type',keepDrawing:true,signatureX:0.4,signatureY:0.2,signatureWidth:0.5,removeComments:true,compression:'strong'});
  for(const key of ['password','signatureText','signatureStrokes','signatureData','signatureUpload'])expect(params[key]).toBe('');
  const match=matchSelection([{type:'application/pdf'},{type:'image/png'}],[manifest]);expect(match.all.offered.map(c=>c.action.id)).toEqual(['merge']);expect(match.groups[0]!.offered.map(c=>c.action.id)).toEqual(expect.arrayContaining(upgradeModes));
  for(const id of upgradeModes)expect(matchingActions([{type:'application/pdf'},{type:'image/png'}],[manifest]).some(c=>c.action.id===id)).toBe(false);
});
it('unlocks only the PDFs in a mixed merge and restores the images in order',async()=>{
 const {host,outputs}=setup('merge');cleanup();
 const picture={id:'image',name:'picture.png',type:'image/png',bytes:20};host.inputs=[picture,...host.inputs];
 vi.mocked(host.run).mockRejectedValueOnce({code:'locked-pdf'});render(<Workspace host={host}/>);
 fireEvent.click(await screen.findByRole('button',{name:u.unlockFirst!}));fireEvent.click(screen.getByRole('button',{name:u['buttonPlain.unlock']!}));
 fireEvent.click(await screen.findByRole('button',{name:u.unlockContinue!}));
 await waitFor(()=>expect(vi.mocked(host.run).mock.calls.filter(([op])=>op==='inspect').at(-1)![1].inputs).toEqual([picture,outputs[0]]));
 const unlocked=vi.mocked(host.run).mock.calls.find(([op])=>op==='unlock')!;expect(unlocked[1].inputs.map(ref=>ref.type)).toEqual(['application/pdf']);
});
it('shows all batch failures and resumes automatic text extraction after unlocking the batch',async()=>{
 const {host}=setup('clean',2);cleanup();host.initialParams={mode:'text'};
 const normal=vi.mocked(host.run).getMockImplementation()!;
 vi.mocked(host.run).mockImplementationOnce(async()=>({outputs:[],summary:{completed:0,failed:2,files:host.inputs.map(ref=>({input:ref.id,outputs:[],error:'locked-pdf'}))}}));
 render(<Workspace host={host}/>);
 await screen.findByRole('button',{name:u.unlockFirst!});expect(screen.getAllByRole('alert')).toHaveLength(2);
 fireEvent.click(screen.getByRole('button',{name:u.unlockFirst!}));fireEvent.click(screen.getByRole('button',{name:u['buttonPlain.unlock']!}));
 fireEvent.click(await screen.findByRole('button',{name:u.unlockContinue!}));
 await waitFor(()=>{const calls=vi.mocked(host.run).mock.calls.filter(([op])=>op==='__for-each');expect(calls.at(-1)![1].params.operation).toBe('text');expect(calls.at(-1)![1].inputs.map(ref=>ref.id)).toEqual(['out-0','out-1']);});
 expect(normal).toBeDefined();expect(host.download).not.toHaveBeenCalled();
});

it('continues the original action after Unlock first from the shell batch workspace',async()=>{
 const {host}=setup('clean',2);cleanup();host.initialParams={mode:'unlock',unlockFrom:'text'};render(<Workspace host={host}/>);
 fireEvent.click(screen.getByRole('button',{name:u['buttonPlain.unlock']!}));fireEvent.click(await screen.findByRole('button',{name:u.unlockContinue!}));
 await waitFor(()=>expect(vi.mocked(host.run).mock.calls.filter(([op])=>op==='__for-each').at(-1)![1].params.operation).toBe('text'));
});
