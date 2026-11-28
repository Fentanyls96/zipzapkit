// @vitest-environment jsdom
import { readFileSync } from 'node:fs';
import { afterEach, expect, it, vi } from 'vitest';
import { fireEvent } from '@testing-library/dom';
import postcss from 'postcss';
import { renderToolDirectory } from '../apps/web/src/tool-directory';
import { attachToolsMenu } from '../apps/web/src/tools-menu';
import { toolCatalog } from '../apps/web/src/catalog';
import { messages as m } from '../apps/web/src/messages/en';
import type { ToolManifest } from '@repo/core/contract';

const manifests=toolCatalog.map(entry=>entry.manifest);
let dispose=()=>{};
afterEach(()=>{dispose();document.body.innerHTML='';vi.useRealTimers();});
function markup(tools:ToolManifest[]) {document.body.innerHTML=renderToolDirectory(tools);return document.body;}
it.each([1,2])('renders %s populated categories with each registered tool and action once',count=>{
  const tools=manifests.slice(0,count),root=markup(tools);
  expect(root.querySelectorAll('.directory-category')).toHaveLength(count);
  for(const tool of tools) {
    expect(root.querySelectorAll(`a[href="/${tool.id}/"]`)).toHaveLength(1);
    expect(root.querySelector(`a[href="/${tool.id}/"]`)!.textContent).toBe(tool.content.en.title);
    expect(root.querySelector(`a[href="/${tool.id}/"]`)!.nextElementSibling!.textContent).toBe(tool.content.en.ui.menuLine);
    for(const action of tool.actions)expect(root.querySelector(`[data-testid="tool-${tool.id}"]`)!.closest('li')!.textContent).toContain(tool.content.en.ui[`action.${action.id}`]);
  }
  expect(root.textContent).not.toContain(m.categories.media);
  expect(root.querySelectorAll('button,astro-island')).toHaveLength(0);
});
it('escapes catalog copy and marks the current real anchor',()=>{
  const tool=structuredClone(manifests[0]!);tool.content.en.title='<b>Safe & sound</b>';
  document.body.innerHTML=renderToolDirectory([tool],'en',`/${tool.id}/`);
  expect(document.querySelector('b')).toBeNull();expect(document.querySelector('a')!.textContent).toBe(tool.content.en.title);
  expect(document.querySelector('a')!.getAttribute('aria-current')).toBe('page');
  tool.content.en.ui.menuLine='This description has six words here';
  expect(()=>renderToolDirectory([tool])).toThrow('Invalid menuLine');
});
function setup() {
  document.body.innerHTML=`<div data-tools-menu><button aria-haspopup="true" aria-expanded="false">${m.tools}</button><div class="tools-panel">${renderToolDirectory(manifests)}<a href="/">${m.menuHome}</a></div></div><button id="outside">Outside</button>`;
  const root=document.querySelector<HTMLElement>('[data-tools-menu]')!,button=root.querySelector('button')!,links=[...root.querySelectorAll('a')];
  dispose=attachToolsMenu(root);return {root,button,links};
}
function pointer(root:Element,type:string,pointerType='mouse') {const event=new Event(type,{bubbles:type==='pointerdown'});Object.defineProperty(event,'pointerType',{value:pointerType});fireEvent(root,event);}
it('opens on focus, follows reading order with arrows, and returns focus on Escape',()=>{
  const {root,button,links}=setup();button.focus();expect(button.getAttribute('aria-expanded')).toBe('true');
  expect([...root.querySelectorAll('button,a')]).toEqual([button,...links]);
  fireEvent.keyDown(button,{key:'ArrowDown'});expect(document.activeElement).toBe(links[0]);
  fireEvent.keyDown(links[0]!,{key:'ArrowRight'});expect(document.activeElement).toBe(links[1]);
  fireEvent.keyDown(links[1]!,{key:'ArrowDown'});expect(document.activeElement).toBe(links[2]);
  fireEvent.keyDown(links[2]!,{key:'ArrowUp'});expect(document.activeElement).toBe(links[1]);
  fireEvent.keyDown(links[1]!,{key:'End'});expect(document.activeElement).toBe(links.at(-1));
  fireEvent.keyDown(links.at(-1)!,{key:'ArrowDown'});expect(document.activeElement).toBe(links[0]);
  fireEvent.keyDown(links[0]!,{key:'Escape'});expect(document.activeElement).toBe(button);expect(root.dataset.open).toBe('false');expect(button.getAttribute('aria-expanded')).toBe('false');
  fireEvent.keyDown(button,{key:'ArrowUp'});expect(document.activeElement).toBe(links.at(-1));
  document.getElementById('outside')!.focus();expect(root.dataset.open).toBe('false');
});
it('keeps the gap open, cancels a pending close on reentry, then closes after a short grace',()=>{
  vi.useFakeTimers();const {root,button}=setup();pointer(root,'pointerenter');expect(button.getAttribute('aria-expanded')).toBe('true');
  pointer(root,'pointerleave');vi.advanceTimersByTime(120);expect(root.dataset.open).toBe('true');
  pointer(root,'pointerenter');vi.advanceTimersByTime(200);expect(root.dataset.open).toBe('true');
  pointer(root,'pointerleave');vi.advanceTimersByTime(180);expect(root.dataset.open).toBe('false');
  const css=readFileSync('apps/web/src/styles/global.css','utf8');
  expect(css).toContain('.tools-panel::before');expect(css).toContain('inset: -8px 0 auto; height: 8px');
});
it('toggles on touch, closes on outside tap and link activation, and preserves focused links on pointer leave',()=>{
  vi.useFakeTimers();const {root,button,links}=setup();
  const tap=()=>{pointer(button,'pointerdown','touch');button.focus();fireEvent.click(button,{detail:1});};
  tap();expect(root.dataset.open).toBe('true');tap();expect(root.dataset.open).toBe('false');
  tap();pointer(document.getElementById('outside')!,'pointerdown','touch');expect(root.dataset.open).toBe('false');
  pointer(root,'pointerenter');links[0]!.focus();pointer(root,'pointerleave');vi.advanceTimersByTime(200);expect(root.dataset.open).toBe('true');
  links[0]!.addEventListener('click',event=>event.preventDefault());fireEvent.click(links[0]!);expect(root.dataset.open).toBe('false');
});
it('fits twelve fake tools into a 1280×720 viewport using the emitted CSS caps',()=>{
  const fake=Array.from({length:12},(_,index)=>({...manifests[0]!,id:`fake-${index}`,actions:[],presets:[],content:{en:{...manifests[0]!.content.en,title:`Tool ${index}`,ui:{menuLine:'Check your file'}}}}));
  const root=markup(fake);expect(root.querySelectorAll('.directory-tools.scrolls')).toHaveLength(1);expect(root.querySelectorAll('a')).toHaveLength(12);
  const css=postcss.parse(readFileSync('apps/web/src/styles/global.css','utf8'));
  const get=(selector:string,property:string)=>{let value='';css.walkRules(rule=>{if(rule.selector===selector&&rule.parent?.type==='root')rule.walkDecls(property,decl=>{value=decl.value;});});return value;};
  // The panel stays inside the viewport. Wider screens: two panes at a capped height, each scrolling on its own
  // (brief 2026-11-28, frame 7); phones keep the scrolling sheet. Home cards sit in four columns.
  expect(get('.tools-panel','overflow')).toBe('auto');
  expect(get('.tools-panel','width')).toBe('min(1040px, calc(100vw - 32px))');
  expect(get('.tools-panel','max-height')).toBe('calc(100svh - 88px)');
  expect(Number.parseFloat(get('.site-header','height'))+8+16).toBeLessThanOrEqual(88);
  const wide=(selector:string,property:string)=>{let value='';css.walkAtRules('media',media=>{if(media.params==='(min-width: 641px)')media.walkRules(rule=>{if(rule.selector===selector)rule.walkDecls(property,decl=>{value=decl.value;});});});return value;};
  expect(wide('.tools-panel.kinds-panel','height')).toBe('min(560px, calc(100svh - 88px))');
  expect(wide('.tools-panel.kinds-panel','overflow')).toBe('hidden');
  expect(wide('.kinds-panel .directory-columns','overflow')).toBe('auto');
  let pane='';css.walkRules(rule=>{if(rule.selector.startsWith('.kinds-panel .directory-tool[data-active] > .tool-actions'))rule.walkDecls('overflow',decl=>{pane=decl.value;});});expect(pane).toBe('auto');
  expect(get('.directory-columns','grid-template-columns')).toBe('repeat(4, minmax(0, 1fr))');
  expect(readFileSync('apps/web/src/styles/global.css','utf8')).toContain('.tools-menu:not([data-enhanced]):is(:hover,:focus-within)');
});

// Home and menu by kind (brief 2026-11-28): lead actions, the rest in a closed "All N", one data source for picks.
it('leads each kind with its picked actions and keeps every other action in a closed All N disclosure',async()=>{
  const {leadActions,leadCount,startHere}=await import('../apps/web/src/directory-picks');
  const {startHereLinks}=await import('../apps/web/src/tool-directory');
  const {toolRoutes}=await import('../apps/web/src/catalog');
  const root=markup(manifests);
  expect(root.querySelectorAll('.directory-tool')).toHaveLength(manifests.length);
  for(const tool of manifests){
    const item=root.querySelector(`[data-testid="tool-${tool.id}"]`)!.closest('li')!,count=tool.actions.length||tool.presets.length;
    const lead=[...item.querySelectorAll(':scope > .tool-actions > .directory-presets a')],more=item.querySelector<HTMLDetailsElement>('.directory-more');
    expect(lead).toHaveLength(Math.min(count,leadCount));
    expect(lead.map(link=>link.querySelector('.item-name')?.textContent)).toEqual((leadActions[tool.id]??[]).slice(0,leadCount).map(id=>tool.content.en.ui[`action.${id}`]));
    expect(item.querySelector('.tool-count')!.textContent).toBe(String(count));
    if(count>leadCount){expect(more!.hasAttribute('open')).toBe(false);expect(more!.querySelector('summary')!.textContent).toBe(m.allActions.replace('{n}',String(count)));expect(more!.querySelectorAll('a')).toHaveLength(count-leadCount);}
    else expect(more).toBeNull();
  }
  const start=startHereLinks(toolRoutes);
  expect(start.map(link=>link.href)).toEqual(startHere.map(slug=>`/${slug}/`));
  for(const link of start)expect(link.title).toBeTruthy();
});
it('shows the kind that holds focus, opens its disclosures before arrow focus, and filters from the menu search',()=>{
  document.body.innerHTML=`<div data-tools-menu><button aria-haspopup="true" aria-expanded="false">${m.tools}</button><div class="tools-panel"><label><input type="search"></label><p data-search-empty hidden>${m.searchEmpty}</p>${renderToolDirectory(manifests)}<a href="/">${m.menuHome}</a></div></div>`;
  const root=document.querySelector<HTMLElement>('[data-tools-menu]')!;dispose=attachToolsMenu(root);
  const kinds=[...root.querySelectorAll<HTMLElement>('.directory-tool')],active=()=>kinds.filter(kind=>kind.hasAttribute('data-active'));
  expect(active()).toEqual([]); // CSS shows the current page's kind, or the first, until one is chosen
  expect([...root.querySelectorAll<HTMLDetailsElement>('.directory-more')].every(details=>details.open)).toBe(true);
  kinds[1]!.querySelector<HTMLAnchorElement>('.tool-name')!.focus();expect(active()).toEqual([kinds[1]]);
  const more=kinds[0]!.querySelector<HTMLDetailsElement>('.directory-more')!,last=[...more.querySelectorAll('a')].at(-1)!,after=[...root.querySelectorAll('a')];
  after[after.indexOf(last)+1]!.focus();fireEvent.keyDown(document.activeElement!,{key:'ArrowUp'});
  expect(document.activeElement).toBe(last);expect(active()).toEqual([kinds[0]]);
  // A link inside a closed disclosure (a folded phone accordion) is skipped rather than focused invisibly.
  more.open=false;after[after.indexOf(last)+1]!.focus();fireEvent.keyDown(document.activeElement!,{key:'ArrowUp'});
  expect(more.contains(document.activeElement)).toBe(false);
  const input=root.querySelector('input')!,empty=root.querySelector<HTMLElement>('[data-search-empty]')!;
  fireEvent.input(input,{target:{value:'zzzz'}});expect(kinds.every(kind=>kind.hidden)).toBe(true);expect(empty.hidden).toBe(false);
  fireEvent.input(input,{target:{value:'json'}});
  const shown=kinds.filter(kind=>!kind.hidden);expect(shown.length).toBeGreaterThan(0);expect(shown.length).toBeLessThan(kinds.length);expect(empty.hidden).toBe(true);
  expect(shown).toContain(active()[0]);
  for(const kind of shown)for(const item of kind.querySelectorAll<HTMLElement>('.directory-presets li:not([hidden])'))expect(item.textContent!.toLowerCase()).toContain('json');
  fireEvent.input(input,{target:{value:''}});expect(kinds.every(kind=>!kind.hidden)).toBe(true);
});
