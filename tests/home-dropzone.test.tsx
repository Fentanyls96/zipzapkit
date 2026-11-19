// @vitest-environment jsdom
import React from 'react';
import { File as NodeFile } from 'node:buffer';
import { webcrypto } from 'node:crypto';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryFileStore } from '@repo/core/memory';
import type { ArtifactRef, ToolManifest } from '@repo/core/contract';
import { manifest as bank } from '../packages/tools/bank-pdf-to-excel/src/manifest';
import { manifest as allImages } from '../packages/tools/image-convert/src/manifest';
import { messages as m } from '../apps/web/src/messages/en';
import { translations } from '../apps/web/src/i18n';
import { homeTool } from '../apps/web/src/home-tools';
import HomeDropzone from '../apps/web/src/components/HomeDropzone';

const images = {...allImages, actions: allImages.actions.filter(action=>action.id==='convert')};
const mocks=vi.hoisted(()=>({store:undefined as unknown as MemoryFileStore,received:[] as ArtifactRef[],type:''}));
vi.mock('@repo/core/browser',()=>({getBrowserFileStore:()=>mocks.store}));
vi.mock('../apps/web/src/components/ToolIsland',()=>({default:({initialInputs,manifest}:{initialInputs:ArtifactRef[];manifest:ToolManifest})=>{
  mocks.received=initialInputs;mocks.type=manifest.id;return <div data-testid="routed-workspace">{initialInputs.map(ref=>ref.name).join(',')}</div>;
}}));
let timestamp=1;
const png=()=>new NodeFile([new Uint8Array([137,80,78,71,13,10,26,10])],'disguised.pdf',{type:'application/pdf',lastModified:timestamp++}) as unknown as File;
const pdf=()=>new NodeFile(['%PDF-1.7\n'],'statement.pdf',{lastModified:timestamp++}) as unknown as File;
function setup(manifests=[bank,images]) {return render(<HomeDropzone manifests={manifests} />);}
function drop(files:File[]) {fireEvent.drop(screen.getByTestId('home-dropzone').querySelector('section')!,{dataTransfer:{files}});}
beforeEach(()=>{vi.stubGlobal('crypto',webcrypto);mocks.store=new MemoryFileStore();mocks.received=[];history.replaceState(null,'','/');});
afterEach(()=>{cleanup();vi.restoreAllMocks();vi.unstubAllGlobals();});
it('keeps idle Ready announcements available only to assistive technology',()=>{
  setup();const statuses=screen.getAllByRole('status');
  expect(statuses).toHaveLength(2);
  expect(statuses[0]!.textContent).toBe(m.bubbleIdle);expect(statuses[1]!.textContent).toBe(m.ready);
  fireEvent.dragOver(screen.getByTestId('home-dropzone').querySelector('section')!);
  expect(statuses[0]!.textContent).toBe(m.bubbles.over);expect(statuses[0]!.className).toBe('sr-only');
  expect(statuses[1]!.textContent).toBe(m.bubbles.over);expect(statuses[1]!.className).toBe('sr-only');
  fireEvent.dragLeave(screen.getByTestId('home-dropzone').querySelector('section')!);
  expect(statuses[0]!.textContent).toBe(m.bubbleIdle);expect(statuses[1]!.textContent).toBe(m.ready);
});
it.each(['es', 'ja'] as const)('announces the idle home status in %s', locale => {
  const { messages, discovery } = translations(locale);
  render(<HomeDropzone manifests={[]} locale={locale} copy={{ messages, discovery }} />);
  expect(screen.getAllByRole('status').map(status => status.textContent)).toEqual([messages.bubbleIdle, messages.ready]);
});
it('accepts any file, detects magic bytes first, and hands local refs to the tool without a second drop',async()=>{
  const fetcher=vi.fn();vi.stubGlobal('fetch',fetcher);setup();const file=png();drop([file]);
  expect(await screen.findByTestId('routed-workspace')).toBeTruthy();expect(mocks.type).toBe('image-convert');
  expect(mocks.received[0]).toMatchObject({type:'image/png',name:'disguised.pdf'});
  expect(await mocks.store.read(mocks.received[0]!)).toEqual(new Uint8Array(await file.arrayBuffer()));
  expect(location.pathname).toBe('/image-convert/');expect(screen.queryByTestId('home-dropzone')).toBeNull();expect(fetcher).not.toHaveBeenCalled();
});
it('shows unsupported files without writing, uploading or logging them',async()=>{
  const write=vi.spyOn(mocks.store,'write'),fetcher=vi.fn(),log=vi.spyOn(console,'debug');vi.stubGlobal('fetch',fetcher);setup();drop([new NodeFile(['unknown'],'photo.heic') as unknown as File]);
  expect((await screen.findAllByText(/photo.heic/)).length).toBeGreaterThan(0);expect(screen.getAllByText(m.homeUnsupported).length).toBeGreaterThan(0);expect(write).not.toHaveBeenCalled();expect(fetcher).not.toHaveBeenCalled();expect(log).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole('button',{name:m.homeRetry}));expect(screen.queryByText(/photo.heic/)).toBeNull();
});
it('offers each supported group in a mixed drop without storing skipped files',async()=>{
  const write=vi.spyOn(mocks.store,'write');setup();drop([png(),pdf(),new NodeFile(['bad'],'unknown.bin') as unknown as File]);
  await screen.findByRole('heading',{name:m.actionChoice});expect(write).not.toHaveBeenCalled();expect(screen.getByRole('button',{name:'1 image'})).toBeTruthy();
  expect(document.querySelector('.selection-skipped')?.textContent).toBe("Can't open 1 file: unknown.bin");
});
it('asks when several manifests match one file',async()=>{
  setup([bank,images,{...images,id:'alternate',content:{en:{...images.content.en,title:'Alternate image tool'}}}]);drop([png()]);
  await screen.findByRole('heading',{name:m.homeChoice});expect(screen.getAllByRole('button',{name:'Convert images'})).toHaveLength(2);expect(mocks.received).toEqual([]);
});
it('shows checking and opening states and ignores concurrent drops',async()=>{
  setup();const file=png();let release!:()=>void;const slice=file.slice.bind(file);
  const gate=new Promise<void>(resolve=>{release=resolve;});vi.spyOn(file,'slice').mockImplementation((...args)=>{const part=slice(...args);const read=part.arrayBuffer.bind(part);part.arrayBuffer=async()=>{await gate;return read();};return part;});
  drop([file]);expect(screen.getByText(m.homeChecking)).toBeTruthy();drop([pdf()]);
  await act(async()=>{release();});await screen.findByTestId('routed-workspace');expect(mocks.type).toBe('image-convert');
});
it('keeps oversized groups out of storage and reports local read failures',async()=>{
  const write=vi.spyOn(mocks.store,'write');setup([{...images,accepts:{...images.accepts,maxFiles:1}}]);drop([png(),png()]);
  expect((await screen.findByText(/Takes one file at a time/)).textContent).toContain('Choose one file');expect(write).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole('button',{name:m.homeRetry}));const bad=png();vi.spyOn(bad,'slice').mockImplementation(()=>{throw new Error('unreadable');});drop([bad]);expect((await screen.findByRole('alert')).textContent).toBe(m.homeReadError);
});
it('cleans handed off refs on return and unmount, including memory fallback',async()=>{
  const view=setup();drop([png()]);await screen.findByTestId('routed-workspace');const ref=mocks.received[0]!;
  fireEvent.click(screen.getByRole('button',{name:m.homeBack}));await expect(mocks.store.read(ref)).rejects.toEqual({code:'file-not-found'});expect(location.pathname).toBe('/');
  drop([png()]);await screen.findByTestId('routed-workspace');const next=mocks.received[0]!;view.unmount();await expect(mocks.store.read(next)).rejects.toEqual({code:'file-not-found'});
});
it('removes partial writes when a handoff fails',async()=>{
  const original=mocks.store.write.bind(mocks.store),created:ArtifactRef[]=[];let count=0;
  vi.spyOn(mocks.store,'write').mockImplementation(async(data,meta)=>{if(++count===2)throw new Error('full');const ref=await original(data,meta);created.push(ref);return ref;});
  setup();drop([png(),png()]);expect((await screen.findByRole('alert')).textContent).toBe(m.failedLoad);
  await waitFor(async()=>{await expect(mocks.store.read(created[0]!)).rejects.toEqual({code:'file-not-found'});});
});

it.each([['images',png,'image-convert'],['statement',pdf,'bank-pdf-to-excel']] as const)('hands %s to its tool after reading the selected File only once',async(_label,create,id)=>{
  setup();const file=create(),read=vi.spyOn(file,'arrayBuffer'),write=vi.spyOn(mocks.store,'write');
  drop([file]);await screen.findByTestId('routed-workspace');
  expect(mocks.type).toBe(id);expect(read).toHaveBeenCalledOnce();expect(write).toHaveBeenCalledOnce();
});
it('routes multiple files of one kind together',async()=>{
  setup();drop([png(),png()]);await screen.findByTestId('routed-workspace');
  expect(mocks.type).toBe('image-convert');expect(mocks.received).toHaveLength(2);
});
it('rejects an individual file over the size limit before reading or storing it',async()=>{
  setup();const file=png();Object.defineProperty(file,'size',{value:images.accepts.maxBytes+1});
  const read=vi.spyOn(file,'arrayBuffer'),write=vi.spyOn(mocks.store,'write');drop([file]);
  expect((await screen.findByText(/per file;/)).textContent).toContain('over');expect(write).not.toHaveBeenCalled();expect(read).not.toHaveBeenCalled();
});
it('accepts clipboard files while leaving text paste alone',async()=>{
  setup();const text=new Event('paste',{bubbles:true,cancelable:true});Object.defineProperty(text,'clipboardData',{value:{files:[]}});fireEvent(document,text);expect(text.defaultPrevented).toBe(false);
  const paste=new Event('paste',{bubbles:true,cancelable:true});Object.defineProperty(paste,'clipboardData',{value:{files:[png()]}});fireEvent(document,paste);
  await screen.findByTestId('routed-workspace');expect(paste.defaultPrevented).toBe(true);expect(mocks.type).toBe('image-convert');
});
it.each(['Enter',' '])('activates the native file picker with %s and accepts its selection',async(key)=>{
  setup();const input=screen.getByLabelText(m.inputLabel),click=vi.spyOn(input,'click');input.focus();expect(document.activeElement).toBe(input);
  fireEvent.keyDown(input,{key});expect(click).toHaveBeenCalledOnce();
  fireEvent.change(input,{target:{files:[pdf()]}});await screen.findByTestId('routed-workspace');expect(mocks.type).toBe('bank-pdf-to-excel');
});
it('sets and clears the box drag-over visual state',()=>{
  setup();const box=screen.getByTestId('home-dropzone'),zone=box.querySelector('section')!;
  fireEvent.dragOver(zone);expect(box.dataset.state).toBe('over');fireEvent.dragLeave(zone);expect(box.dataset.state).toBe('idle');
});

it('routes from the small home inventory and loads the complete tool only on selection', async () => {
  render(<HomeDropzone manifests={[homeTool(bank), homeTool(images)]} />);
  drop([png()]); await screen.findByTestId('routed-workspace');
  expect(mocks.type).toBe('image-convert');
  expect(mocks.received[0]!.type).toBe('image/png');
});

it('shows all and kind chips, adds deduplicated drops/paste, and imports only the active group',async()=>{
  const {toolCatalog}=await import('../apps/web/src/catalog');setup(toolCatalog.map(entry=>entry.manifest));
  const a=pdf(),b=pdf(),x=png(),y=png(),z=png(),bad=new NodeFile(['bad'],'photo.heic') as unknown as File;
  const reads=[a,b,x,y,z,bad].map(file=>vi.spyOn(file,'arrayBuffer')),write=vi.spyOn(mocks.store,'write');
  drop([a,x,b]);await screen.findByRole('button',{name:'All 3 files'});
  drop([y,z,a,bad]);await screen.findByRole('button',{name:'All 6 files'});expect(screen.getByRole('button',{name:'2 PDFs'})).toBeTruthy();
  expect(screen.getByRole('button',{name:'3 images'})).toBeTruthy();expect(document.querySelector('.selection-skipped')).toBeNull();
  expect(screen.queryByRole('button',{name:'Convert images'})).toBeNull();expect(screen.queryByRole('button',{name:'Merge PDFs'})).toBeNull();expect(screen.getByRole('button',{name:'File checksum'})).toBeTruthy();expect(screen.getByRole('button',{name:'Zip it'})).toBeTruthy();expect(write).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole('button',{name:'3 images'}));expect(screen.getByRole('button',{name:'3 images'}).getAttribute('aria-pressed')).toBe('true');
  fireEvent.click(screen.getByRole('button',{name:'Convert images'}));await screen.findByTestId('routed-workspace');expect(mocks.received).toHaveLength(3);
  expect(reads[0]).not.toHaveBeenCalled();expect(reads[1]).not.toHaveBeenCalled();expect(reads[5]).not.toHaveBeenCalled();expect(write).toHaveBeenCalledTimes(3);
});
it('adds clipboard files while showing choices and keeps exact duplicates out',async()=>{
  const {toolCatalog}=await import('../apps/web/src/catalog');setup(toolCatalog.map(entry=>entry.manifest));const a=pdf();drop([a]);await screen.findByRole('button',{name:'Split PDF'});
  const paste=new Event('paste',{bubbles:true,cancelable:true});Object.defineProperty(paste,'clipboardData',{value:{files:[png()]}});fireEvent(document,paste);
  await screen.findByRole('button',{name:'All 2 files'});expect(screen.getByRole('button',{name:'1 PDF'})).toBeTruthy();expect(screen.getByRole('button',{name:'1 image'})).toBeTruthy();
});

it('uses the current routing inventory for clipboard files without opening an old default',async()=>{
  const {toolCatalog}=await import('../apps/web/src/catalog');
  const manifests=toolCatalog.map(entry=>entry.manifest);
  const view=setup([bank]);
  // Selection and workspace are unchanged; the listener must still see this render's tools.
  view.rerender(<HomeDropzone manifests={manifests}/>);
  const event=new Event('paste',{bubbles:true,cancelable:true});
  Object.defineProperty(event,'clipboardData',{value:{files:[pdf()]}});fireEvent(document,event);
  await screen.findByRole('button',{name:'Split PDF'});
  expect(screen.queryByTestId('routed-workspace')).toBeNull();expect(mocks.received).toEqual([]);
});

it('appends page-wide drops and duplicate paste to the current selection',async()=>{
  const {toolCatalog}=await import('../apps/web/src/catalog');setup(toolCatalog.map(entry=>entry.manifest));
  const statement=pdf(),image=png();drop([statement]);await screen.findByRole('button',{name:'Split PDF'});
  fireEvent.drop(document,{dataTransfer:{files:[image]}});
  await screen.findByRole('button',{name:'All 2 files'});
  const paste=new Event('paste',{bubbles:true,cancelable:true});
  Object.defineProperty(paste,'clipboardData',{value:{files:[image,statement]}});fireEvent(document,paste);
  await waitFor(()=>expect(screen.getByTestId('file-input').hasAttribute('disabled')).toBe(false));
  expect(screen.getByRole('button',{name:'All 2 files'})).toBeTruthy();
  expect(screen.getByRole('button',{name:'1 PDF'})).toBeTruthy();expect(screen.getByRole('button',{name:'1 image'})).toBeTruthy();
  expect(mocks.received).toEqual([]);
});
