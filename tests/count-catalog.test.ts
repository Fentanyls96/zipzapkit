import { expect, it } from 'vitest';
import { formatCount, resolveContent } from '@repo/core';
import type { Locale } from '@repo/core/contract';
import { toolCatalog } from '../apps/web/src/catalog';

const countToken=/\{(?:n|rows|columns|bytes|exportedRows|totalRows|done|total|removed|converted|skipped|start|end|row|page)\}/;
const pluralAfterOne=/\b1 (?:empty )?(?:pages|files|rows|columns|sheets|images|tables|duplicates|bytes|PDFs|PNGs|icons)\b/;
const singularAfterTwo=/\b2 (?:empty )?(?:page|file|row|column|sheet|image|table|duplicate|byte|PDF|PNG|icon)\b/;
const catalogs=toolCatalog.flatMap(({manifest})=>(Object.keys(manifest.content) as Locale[]).flatMap(locale=>[
  {id:`${manifest.id}/${locale}`,locale,content:resolveContent(manifest,locale)},
  ...manifest.presets.filter(p=>p.content[locale]).map(preset=>({id:`${preset.slug}/${locale}`,locale,content:resolveContent(manifest,locale,preset)})),
]));

it.each(catalogs)('renders every count template in $id with singular 1 and plural 2',({id,locale,content})=>{
  // The word lists below are English; other locales are checked for unfilled counts only (planner, 2026-11-19).
  const english=locale==='en';
  // Walk the whole content catalog, so a future count outside ui is audited too.
  function visit(value:unknown,path:string[]=[]){
    if(typeof value==='object'&&value!==null){for(const [key,child] of Object.entries(value))visit(child,[...path,key]);return;}
    if(typeof value!=='string'||!countToken.test(value))return;
    expect(path[0],`${id}: count outside the audited UI catalog: ${path.join('.')}`).toBe('ui');
    const rawKey=path.at(-1)!,key=rawKey.replace(/One$/,'');
    for(const n of [1,2]){
      const values=Object.fromEntries([...value.matchAll(/\{(\w+)\}/g)].map(([,name])=>[name!,n]));
      // Row/column counts vary independently; the other families use key / keyOne.
      const selectedKey=rawKey.startsWith('status')?n===1?'statusOneRowOneColumn':'status':key;
      const rendered=formatCount(content.ui,selectedKey,n,values);
      expect(rendered,`${id}.${rawKey}(${n})`).not.toMatch(countToken);
      if(english)expect(rendered,`${id}.${rawKey}(${n})`).not.toMatch(pluralAfterOne);
      if(english)expect(rendered,`${id}.${rawKey}(${n})`).not.toMatch(singularAfterTwo);
      // Plural-sensitive templates must supply an explicit singular catalog entry.
      if(english&&/\{\w+\} (?:empty )?(?:pages|files|rows|columns|sheets|images|tables|duplicates|bytes|PDFs|PNGs|icons)\b/.test(value)&&!rawKey.startsWith('status'))expect(content.ui[`${key}One`],`${id}.${key}One`).toBeTruthy();
    }
  }
  visit(content);
});

it('renders independent row and column counts in the sheet catalog',()=>{
  const u=toolCatalog.find(({manifest})=>manifest.id==='sheet-kit')!.manifest.content.en.ui;
  for(const rows of [1,2])for(const columns of [1,2]){
    const key=`status${rows===1?'OneRow':''}${columns===1?'OneColumn':''}`;
    expect(formatCount(u,key,rows,{rows,columns})).toBe(`${rows} ${rows===1?'row':'rows'}, ${columns} ${columns===1?'column':'columns'}`);
  }
});

it('audits guided button and outcome families across the tool catalog',()=>{
  for(const {manifest} of toolCatalog){
    const u=manifest.content.en.ui;
    for(const key of Object.keys(u).filter(key=>/^(button|outcome)\./.test(key)&&!key.endsWith('One'))){
      for(const n of [1,2]){
        const rendered=formatCount(u,key,n,{format:'PNG',ranges:'page 1'});
        expect(rendered).not.toMatch(/\{n\}/);
        expect(rendered.replaceAll('**','')).not.toMatch(pluralAfterOne);
        expect(rendered.replaceAll('**','')).not.toMatch(singularAfterTwo);
      }
    }
  }
});
