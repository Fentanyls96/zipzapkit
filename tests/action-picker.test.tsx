// @vitest-environment jsdom
import React from 'react';
import { File as NodeFile } from 'node:buffer';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { webcrypto } from 'node:crypto';
import type { ArtifactRef, ToolManifest } from '@repo/core/contract';
import { matchingActions, validateManifest } from '@repo/core';
import { MemoryFileStore } from '@repo/core/memory';
import ActionPicker from '../apps/web/src/components/ActionPicker';
import HomeDropzone from '../apps/web/src/components/HomeDropzone';
import { manifest as pdf } from '../packages/tools/pdf-kit/src/manifest';
import { manifest as bank } from '../packages/tools/bank-pdf-to-excel/src/manifest';
import { manifest as images } from '../packages/tools/image-convert/src/manifest';
import { homeTool } from '../apps/web/src/home-tools';
const h=vi.hoisted(()=>({store:undefined as unknown as MemoryFileStore,params:{} as unknown,inputs:[] as ArtifactRef[]}));
vi.mock('@repo/core/browser',()=>({getBrowserFileStore:()=>h.store}));
vi.mock('../apps/web/src/components/ToolIsland',()=>({default:({initialInputs,presetParams}:{initialInputs:ArtifactRef[];presetParams:unknown})=>{h.params=presetParams;h.inputs=initialInputs;return <div data-testid="chosen-action"/>;}}));
beforeEach(()=>{vi.stubGlobal('crypto',webcrypto);h.store=new MemoryFileStore();history.replaceState(null,'','/');});
afterEach(()=>{cleanup();vi.unstubAllGlobals();});
const types=(type:string,n=1)=>Array.from({length:n},()=>({type}));
it('matches only actions that accept every file and the complete count, in rank order',()=>{
  expect(matchingActions(types('application/octet-stream'),[bank,images,pdf])).toEqual([]);
  expect(matchingActions(types('application/pdf',2),[bank,images,pdf]).map(choice=>choice.action.id)).toEqual(['merge','images','text','markdown','protect','unlock','numbers','watermark','sign','clean','compress']);
  expect(matchingActions(types('image/png',51),[bank,images,pdf]).map(choice=>choice.action.id)).toEqual(['from-images']);
  expect(matchingActions([...types('application/pdf'),...types('image/png')],[bank,images,pdf]).map(choice=>choice.action.id)).toEqual(['merge']);
});
it('caps the label list at six and reveals remaining actions with More',()=>{
  const choices=matchingActions(types('application/pdf'),[bank,pdf]).map(choice=>({...choice,label:choice.action.id})),pick=vi.fn();
  render(<ActionPicker choices={choices} onPick={pick}/>);expect(screen.getAllByRole('button')).toHaveLength(7);expect(screen.queryByRole('button',{name:'extract'})).toBeNull();
  fireEvent.click(screen.getByRole('button',{name:'More'}));expect(screen.getByRole('button',{name:'extract'})).toBeTruthy();fireEvent.click(screen.getByRole('button',{name:'extract'}));expect(pick).toHaveBeenCalledWith(choices.find(choice=>choice.action.id==='extract'));
});
it('supports arrow navigation, Home and End while retaining native buttons',()=>{
  const choices=matchingActions(types('application/pdf'),[pdf]).map(choice=>({...choice,label:choice.action.id}));render(<ActionPicker choices={choices} onPick={()=>{}}/>);
  const buttons=screen.getAllByRole('button');buttons[0]!.focus();fireEvent.keyDown(buttons[0]!,{key:'ArrowDown'});expect(document.activeElement).toBe(buttons[1]);fireEvent.keyDown(buttons[1]!,{key:'End'});expect(document.activeElement).toBe(buttons.at(-1));fireEvent.keyDown(buttons.at(-1)!,{key:'Home'});expect(document.activeElement).toBe(buttons[0]);fireEvent.keyDown(buttons[0]!,{key:'ArrowUp'});expect(document.activeElement).toBe(buttons.at(-1));
});
it('keeps files on the shipping label and hands off all refs and action params once',async()=>{
  const file=new NodeFile(['%PDF-1.7'],'one.pdf') as unknown as File,read=vi.spyOn(file,'arrayBuffer'),write=vi.spyOn(h.store,'write');
  render(<HomeDropzone manifests={[homeTool(bank),homeTool(pdf)]}/>);fireEvent.drop(screen.getByTestId('box-drop-target'),{dataTransfer:{files:[file]}});
  const choose=await screen.findByRole('button',{name:'Split PDF'});expect(choose.closest('.box-label')).toBeTruthy();expect(screen.getAllByText('What would you like to do?').length).toBeGreaterThan(0);expect(write).not.toHaveBeenCalled();
  fireEvent.click(choose);await screen.findByTestId('chosen-action');expect(h.params).toEqual({mode:'split'});expect(h.inputs).toHaveLength(1);expect(read).toHaveBeenCalledOnce();expect(write).toHaveBeenCalledOnce();
});
it('validates action ids, labels, operation references, bounds, accepts, rank and preset references',()=>{
  for(const update of [{rank:NaN},{minFiles:0},{maxFiles:101},{accepts:['video/mp4']},{operation:'missing'},{presetId:'missing'},{params:{missing:true}}]){
    const copy=structuredClone(pdf);Object.assign(copy.actions[0]!,update);expect(validateManifest(copy,[],[],[pdf.id,...pdf.related]).length).toBeGreaterThan(0);
  }
  const copy:ToolManifest=structuredClone(pdf);copy.actions.push(copy.actions[0]!);delete copy.content.en.ui['action.merge'];expect(validateManifest(copy,[],[],[pdf.id,...pdf.related])).toEqual(expect.arrayContaining(['Duplicate actions id: merge','Missing action label: action.merge']));
});
it('keeps the phone label short and puts the remaining actions behind More',()=>{
  vi.stubGlobal('matchMedia',()=>({matches:true,addEventListener:vi.fn(),removeEventListener:vi.fn()}));
  const choices=matchingActions(types('application/pdf'),[bank,pdf]).map(choice=>({...choice,label:choice.action.id}));render(<ActionPicker choices={choices} onPick={()=>{}}/>);expect(screen.getAllByRole('button')).toHaveLength(5);expect(screen.queryByRole('button',{name:'text'})).toBeNull();expect(screen.getByRole('button',{name:'More'})).toBeTruthy();
});
