// @vitest-environment jsdom
import React from 'react';
import { File as NodeFile } from 'node:buffer';
import { webcrypto } from 'node:crypto';
import { afterEach,beforeEach,expect,it,vi } from 'vitest';
import { cleanup,fireEvent,render,screen } from '@testing-library/react';
import { MemoryFileStore } from '@repo/core/memory';
import type { ArtifactRef,ToolManifest } from '@repo/core/contract';
import { toolCatalog } from '../apps/web/src/catalog';
import Home from '../apps/web/src/components/HomeDropzone';
const h=vi.hoisted(()=>({store:undefined as unknown as MemoryFileStore,refs:[] as ArtifactRef[]}));
vi.mock('@repo/core/browser',()=>({getBrowserFileStore:()=>h.store}));
vi.mock('../apps/web/src/components/ToolIsland',()=>({default:({initialInputs,manifest}:{initialInputs:ArtifactRef[];manifest:ToolManifest})=>{h.refs=initialInputs;return <div data-testid="opened">{manifest.id}</div>;}}));
beforeEach(()=>{vi.stubGlobal('crypto',webcrypto);vi.stubGlobal('File',NodeFile);h.store=new MemoryFileStore();history.replaceState(null,'','/');});
afterEach(()=>{cleanup();vi.restoreAllMocks();vi.unstubAllGlobals();});
it('offers an unrecognised format a checksum without importing it',async()=>{
 render(<Home manifests={toolCatalog.map(e=>e.manifest)}/>);const file=new NodeFile(['local-only'],'drawing.dwg') as unknown as File,write=vi.spyOn(h.store,'write');fireEvent.drop(screen.getByTestId('box-drop-target'),{dataTransfer:{files:[file]}});await screen.findByRole('button',{name:'File checksum'});expect(write).not.toHaveBeenCalled();expect(screen.queryByTestId('opened')).toBeNull();
});
it('shows image edits, Images to PDF and ZIP in the image picker',async()=>{
 render(<Home manifests={toolCatalog.map(e=>e.manifest)}/>);const file=new NodeFile([new Uint8Array([137,80,78,71,13,10,26,10])],'photo.png') as unknown as File;fireEvent.drop(screen.getByTestId('box-drop-target'),{dataTransfer:{files:[file]}});
 fireEvent.click(await screen.findByRole('button',{name:'More'}));
 for(const label of ['Convert images','Crop image','Rotate image','Make favicon','Make PDF','Zip it'])expect(await screen.findByRole('button',{name:label})).toBeTruthy();
 fireEvent.click(screen.getByRole('button',{name:'Make PDF'}));expect((await screen.findByTestId('opened')).textContent).toBe('pdf-kit');expect(h.refs).toHaveLength(1);
});

it('accepts a folder dropped on the page even when FileList is empty',async()=>{
 render(<Home manifests={toolCatalog.map(e=>e.manifest)}/>);
 const file=new NodeFile(['%PDF-1.4'],'one.pdf'),entry={isDirectory:false,isFile:true,name:'one.pdf',file:(done:(file:unknown)=>void)=>done(file)};
 const folder={isDirectory:true,isFile:false,name:'Folder',createReader:()=>{let sent=false;return {readEntries:(done:(entries:unknown[])=>void)=>{done(sent?[]:[entry]);sent=true;}};}};
 fireEvent.drop(document,{dataTransfer:{files:[],items:[{webkitGetAsEntry:()=>folder}]}});
 fireEvent.click(await screen.findByRole('button',{name:'Split PDF'}));expect((await screen.findByTestId('opened')).textContent).toBe('pdf-kit');expect(h.refs[0]!.name).toBe('Folder/one.pdf');
});
