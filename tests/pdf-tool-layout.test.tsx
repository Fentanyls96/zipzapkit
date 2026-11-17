// @vitest-environment jsdom
import React, { useState } from 'react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import type { ArtifactRef, WorkspaceHost } from '@repo/core/contract';
import { manifest } from '../packages/tools/pdf-kit/src/manifest';
import Workspace from '../packages/tools/pdf-kit/src/ui/Workspace';
import { OptionField, Picture } from '../packages/tools/pdf-kit/src/ui/ToolLayout';

const {ui:u,paramLabels:l}=manifest.content.en;
beforeEach(()=>{
  vi.stubGlobal('IntersectionObserver',class{observe(){}disconnect(){}});
  URL.createObjectURL=vi.fn(()=> 'blob:picture');URL.revokeObjectURL=vi.fn();
});
afterEach(()=>{cleanup();vi.unstubAllGlobals();});
function hostFor(mode='merge'):WorkspaceHost {
  const inputs:ArtifactRef[]=[
    {id:'z',name:'zebra.pdf',type:'application/pdf',bytes:200},
    {id:'a',name:'apple.pdf',type:'application/pdf',bytes:300},
    {id:'m',name:'middle.png',type:'image/png',bytes:100},
  ];
  return {manifest,locale:'en',initialParams:{mode},inputs,intakeSource:'picker',
    files:{read:vi.fn(async()=>new Uint8Array([137,80,78,71])),write:vi.fn(),remove:vi.fn(async()=>{})},
    entitlements:{has:()=>false},telemetry:{track(){}},requestUnlock:vi.fn(),download:vi.fn(),reset:vi.fn(),
    run:vi.fn(async operation=>operation==='inspect'?{outputs:[],summary:{total:6,documents:[{id:'z',pages:[1,2]},{id:'a',pages:[1,2,3]}]}}:operation==='thumbnail'?{outputs:[]}:{outputs:[{id:'out',name:'merged.pdf',type:'application/pdf',bytes:400}],summary:{pages:6,files:2}}),
  };
}

it('falls back to the labelled select if any option sentence is missing',()=>{
  const onChange=vi.fn(),ui={...u};delete ui['optionHelp.compression.strong'];
  render(<OptionField name="compression" values={['light','balanced','strong']} value="balanced" labels={l} ui={ui} disabled={false} onChange={onChange}/>);
  expect(screen.queryByRole('radio')).toBeNull();
  fireEvent.change(screen.getByRole('combobox',{name:l.compression!}),{target:{value:'strong'}});
  expect(onChange).toHaveBeenCalledWith('strong');
});

it('labels native radio groups and their help, and supports focused keyboard activation',()=>{
  function Options(){const [value,setValue]=useState('balanced');return <OptionField name="compression" values={['light','balanced','strong']} value={value} labels={l} ui={u} disabled={false} onChange={setValue}/>;}
  render(<Options/>);
  const group=screen.getByRole('group',{name:l.compression!}),radios=within(group).getAllByRole('radio') as HTMLInputElement[];
  expect(radios.map(radio=>radio.name)).toEqual([radios[0]!.name,radios[0]!.name,radios[0]!.name]);
  expect(radios[1]!.checked).toBe(true);
  const strong=within(group).getByRole('radio',{name:l.strong!}) as HTMLInputElement;
  strong.focus();expect(document.activeElement).toBe(strong);
  // Keyboard activation produces a click with detail 0. Native arrow navigation
  // is exercised by the real-browser case, since jsdom has no default key actions.
  fireEvent.click(strong,{detail:0});expect(strong.checked).toBe(true);expect(radios[1]!.checked).toBe(false);
  expect(document.getElementById(strong.getAttribute('aria-describedby')!)?.textContent).toBe(u['optionHelp.compression.strong']);
});

it('releases the picture URL on unmount and never creates one after an unmount during reading',async()=>{
  const host=hostFor(),view=render(<Picture host={host} file={host.inputs[2]!}/>);
  const image=screen.getByRole('img') as HTMLImageElement;
  await waitFor(()=>expect(image.getAttribute('src')).toBe('blob:picture'));
  view.unmount();expect(image.hasAttribute('src')).toBe(false);expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:picture');
  let finish!:(bytes:Uint8Array)=>void;vi.mocked(host.files.read).mockImplementationOnce(()=>new Promise(resolve=>{finish=resolve;}));
  const pending=render(<Picture host={host} file={host.inputs[2]!}/>);pending.unmount();
  await act(async()=>finish(new Uint8Array([1])));expect(URL.createObjectURL).toHaveBeenCalledTimes(1);
});

it('sorts, removes and moves the exact engine inputs in the order shown, updating page totals',async()=>{
  const host=hostFor();render(<Workspace host={host}/>);
  await screen.findByText('2 pages · 200 B');
  expect(document.querySelector('.step-outcome')?.textContent).toContain('6 pages');
  fireEvent.click(screen.getByRole('button',{name:u.sortByName!}));
  expect(Array.from(document.querySelectorAll('.tool-file-name'),node=>node.textContent)).toEqual(['apple.pdf','middle.png','zebra.pdf']);
  fireEvent.click(screen.getByRole('button',{name:'Remove zebra.pdf'}));
  await waitFor(()=>expect(document.querySelector('.step-outcome')?.textContent).toContain('4 pages'));
  expect(Array.from(document.querySelectorAll('.tool-num'),node=>node.textContent)).toEqual(['1','2']);
  fireEvent.click(screen.getAllByRole('button',{name:u.moveAfter!})[0]!);
  expect(Array.from(document.querySelectorAll('.tool-file-name'),node=>node.textContent)).toEqual(['middle.png','apple.pdf']);
  fireEvent.click(screen.getByRole('button',{name:'Merge 2 files'}));await screen.findByRole('button',{name:u.download!});
  expect(vi.mocked(host.run).mock.calls.find(([operation])=>operation==='merge')![1].inputs.map(ref=>ref.id)).toEqual(['m','a']);
  expect(document.querySelectorAll('.tool-side-foot .primary')).toHaveLength(1);
  expect(document.querySelectorAll('.workspace-result .primary')).toHaveLength(1);
});

it('opens the existing picker from the add tile and resets when the last file is removed',async()=>{
  const host=hostFor('from-images');host.inputs=[host.inputs[2]!];const onAddFiles=vi.fn();
  render(<Workspace host={host} onAddFiles={onAddFiles}/>);
  fireEvent.click(screen.getByRole('button',{name:u.addFiles!}));expect(onAddFiles).toHaveBeenCalledOnce();
  fireEvent.click(screen.getByRole('button',{name:'Remove middle.png'}));expect(host.reset).toHaveBeenCalledOnce();
});

it('clears the compression headline and download after a radio choice changes',async()=>{
  const host=hostFor('compress');host.inputs=[host.inputs[0]!];
  vi.mocked(host.run).mockResolvedValue({outputs:[{id:'out',name:'smaller.pdf',type:'application/pdf',bytes:100}],summary:{before:200,after:100,smaller:true}});
  render(<Workspace host={host} duration="23 ms"/>);
  expect(screen.getAllByRole('radio')).toHaveLength(3);
  expect(screen.getByRole('button',{name:u['buttonPlain.compress']!}).closest('.tool-side-foot')).toBeTruthy();
  fireEvent.click(screen.getByRole('button',{name:u['buttonPlain.compress']!}));await screen.findByRole('button',{name:u.download!});
  expect(document.querySelector('.tool-headline')?.textContent).toBe('50% smaller');expect(screen.getByText('Done in 23 ms')).toBeTruthy();
  fireEvent.click(screen.getByRole('radio',{name:l.strong!}));
  expect(document.querySelector('.tool-headline')).toBeNull();expect(screen.queryByRole('button',{name:u.download!})).toBeNull();
  expect(host.files.remove).toHaveBeenCalledWith('out');expect(document.querySelectorAll('.tool-side-foot .primary')).toHaveLength(1);
});
