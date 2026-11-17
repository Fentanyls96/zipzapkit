// @vitest-environment jsdom
import React, { useRef } from 'react';
import { readFileSync } from 'node:fs';
import { afterEach, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import postcss from 'postcss';
import FileBox, { usePageDrop } from '../apps/web/src/components/FileBox';
import BoxScene, { bubbleText, type KitState } from '../apps/web/src/components/BoxScene';
import { messages as m } from '../apps/web/src/messages/en';
const css=readFileSync('apps/web/src/styles/global.css','utf8'),root=postcss.parse(css);
function declaration(selector:string,prop:string,media?:string) {
  let value:string|undefined;
  root.walkRules(rule=>{ if(rule.selector!==selector)return; const parent=rule.parent as postcss.AtRule|postcss.Root; const inMedia=parent.type==='atrule'?(parent as postcss.AtRule).params.replace(/\s/g,''):undefined; if(inMedia!==media?.replace(/\s/g,''))return; rule.walkDecls(prop,decl=>{value=decl.value;}); });
  return value;
}
afterEach(cleanup);
function Fixture({files=vi.fn(),over=vi.fn()}) {
  const ref=useRef<HTMLInputElement>(null);
  usePageDrop(true,files,over);
  return <FileBox state="idle" idle={m.bubbleIdle} chips={m.homeFormats} disabled={false} inputRef={ref} onFiles={files} onOver={over}><button className="secondary">Try a sample</button></FileBox>;
}
it('uses a labelled region, hidden bubble, real picker and independent buttons',()=>{
  render(<Fixture />);
  const region=screen.getByRole('region',{name:m.bubbleIdle}),input=screen.getByTestId('file-input');
  const click=vi.spyOn(input,'click');
  fireEvent.click(screen.getByRole('button',{name:m.choose}));expect(click).toHaveBeenCalledTimes(1);
  fireEvent.click(screen.getByRole('button',{name:'Try a sample'}));expect(click).toHaveBeenCalledTimes(1);
  fireEvent.click(region.querySelector('.box-face')!);expect(click).toHaveBeenCalledTimes(2);
  for(const key of ['Enter',' '])fireEvent.keyDown(region,{key});expect(click).toHaveBeenCalledTimes(4);
  expect(region.getAttribute('tabindex')).toBe('0');
  expect(region.querySelector('.box-title')!.getAttribute('aria-hidden')).toBe('true');
  expect(input.getAttribute('type')).toBe('file');
  expect(input.getAttribute('tabindex')).toBe('-1');
  expect(css).toContain('[tabindex]):focus-visible');
});
it('accepts page drops once and ignores internal drag transitions',()=>{
  const files=vi.fn(),over=vi.fn();render(<Fixture files={files} over={over} />);
  const file=new File(['a'],'a.png'),region=screen.getByRole('region');
  fireEvent.drop(document,{dataTransfer:{files:[file]}});expect(files).toHaveBeenCalledTimes(1);
  fireEvent.drop(region,{dataTransfer:{files:[file]}});expect(files).toHaveBeenCalledTimes(2);
  fireEvent.dragLeave(region,{relatedTarget:region.querySelector('button')});expect(over).not.toHaveBeenLastCalledWith(true);
});
it('shows each state line as the box title and only a bolt in the compact scene',()=>{
  for(const state of ['idle','over','working','done','error'] as KitState[]) {
    const view=render(<BoxScene state={state} idle={m.dropTitle} />);expect(view.container.querySelector('.box-title')!.textContent).toBe(bubbleText(state,m.dropTitle));view.unmount();
  }
  const view=render(<BoxScene state="done" compact />);
  expect(view.container.querySelector('.box-label,.box-title,.box-face,picture')).toBeNull();
  expect(view.container.querySelector('.box-scene-compact svg.box-bolt')).not.toBeNull();
  expect(css).toContain('animation: none !important');
});
it('draws a regular dashed box with the title, bolt, chips and privacy line (brief v4.1)',()=>{
  render(<Fixture />);
  const face=document.querySelector('.box-face')!;
  expect(face.querySelector('.box-title')!.textContent).toBe(m.bubbleIdle);
  expect(face.querySelector('svg.box-bolt')).not.toBeNull();
  expect([...face.querySelectorAll('.format-chips li')].map(li=>li.textContent)).toEqual(m.homeFormats);
  expect(face.querySelector('.box-privacy')!.textContent).toBe(m.privacyTag);
  expect(declaration('.box-face','border')).toBe('2px dashed var(--line-strong)');
  expect(declaration('.box-face','border-radius')).toBe('20px');
  expect(declaration('.box-face','min-height')).toBe('392px');
  expect(declaration('.box-target','max-width')).toBe('1040px');
  expect(css).not.toMatch(/rotate\(var\(--label-rotation\)\)|clip-path: polygon/);
  expect(declaration('.label-actions button','min-height')).toBe('52px');
});
it('has no mascot, paws, bubble or tape anywhere in the box',()=>{
  const view=render(<BoxScene state="idle" />);
  expect(view.container.querySelectorAll('picture,.kitten-peek,.kitten-paw,.scene-bubble,.scene-bolts,.label-tape')).toHaveLength(0);
  expect(css).not.toMatch(/\.kitten-|\.scene-bubble|--peek/);
});
it('shows the question as the title while actions are offered and marks each state on the box edge',()=>{
  const ref={current:null};
  const view=render(<FileBox state="idle" idle={m.bubbleIdle} disabled={false} inputRef={ref} label={<button>Merge PDFs</button>} bubble={m.actionChoice} onFiles={()=>{}} onOver={()=>{}} />);
  expect(view.container.querySelector('.box-bolt,.box-or')).toBeNull();
  expect(view.container.querySelector('.box-title')!.textContent).toBe(m.actionChoice);
  expect(declaration('.box-scene[data-state=over] .box-face','border-color')).toBe('var(--zap-deep)');
  expect(declaration('.box-scene[data-state=done] .box-face','border-color')).toBe('var(--vault)');
  expect(declaration('.box-scene[data-state=error] .box-face','border-color')).toBe('var(--alert)');
});
