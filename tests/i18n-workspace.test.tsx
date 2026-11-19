import { describe, expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import {createRequire} from 'node:module';
const {JSDOM}=createRequire(import.meta.url)('jsdom') as {JSDOM:new (html:string)=>{window:{document:Document}}};
import { resolveContent, formatCount, formatFileSize, validateManifest } from '@repo/core';
import { locales, translations, pageManifest, pagePreset } from '../apps/web/src/i18n';
import { toolCatalog, toolRoutes } from '../apps/web/src/catalog';
import { toolCatalog as originals } from '../apps/web/src/catalog-base';
import { CopyContext } from '../apps/web/src/locale-copy';
import { guideGraph, guideLinks, guideTool } from '../apps/web/src/guides/discovery';
import { processingRows } from '../apps/web/src/discovery';
import { renderToolDirectory } from '../apps/web/src/tool-directory';
import ToolIsland from '../apps/web/src/components/ToolIsland';
import FileStrip from '../apps/web/src/components/FileStrip';
import { site } from '../apps/web/src/site.config';

describe('locale isolation', () => {
  it('keeps build translations out of the original runtime manifests', () => {
    for (const {manifest} of originals) expect(Object.keys(manifest.content)).toEqual(['en']);
  });
  for (const locale of locales) it(`${locale}: sends only the page language to each tool island`, () => {
    for (const {manifest,errorCodes} of toolCatalog) {
      expect(validateManifest(manifest,errorCodes,[],toolCatalog.map(entry=>entry.manifest.id))).toEqual([]);
      const current=pageManifest(manifest,locale);
      expect(resolveContent(current,locale)).toEqual(resolveContent(manifest,locale));
      for(const preset of manifest.presets) expect(resolveContent(current,locale,pagePreset(manifest,locale,preset))).toEqual(resolveContent(manifest,locale,preset));
      const serialized=JSON.stringify(current);
      for(const other of ['es','ja'].filter(other=>other!==locale))expect(serialized).not.toContain(`⟦${other}⟧`);
      if(locale!=='en')expect(serialized).not.toContain(JSON.stringify(manifest.content.en.answer));
    }
  });
  it.each(['es','ja'] as const)('%s: renders shell buttons and tool errors from that locale', locale => {
    const manifest=toolCatalog.find(entry=>entry.manifest.id==='pdf-kit')!.manifest,copy=translations(locale);
    const html=renderToStaticMarkup(<ToolIsland manifest={pageManifest(manifest,locale)} locale={locale} copy={copy}/>);
    const doc=new JSDOM(html).window.document;
    expect(doc.querySelector('.box-title')?.textContent).toBe(resolveContent(manifest,locale).ui.bubbleIdle);
    expect(doc.querySelector('.box-label button')?.textContent).toBe(copy.messages.chooseMany);
    expect(doc.querySelector('.box-privacy')?.textContent).toBe(copy.messages.privacyTag);
    expect(doc.querySelector('[data-testid=workspace-status]')?.textContent).toBe(copy.messages.preparing);
    expect(resolveContent(pageManifest(manifest,locale),locale).errorMessages).toEqual(manifest.content[locale]?.errorMessages);
  });
});

describe('localized navigation and discovery', () => {
  it.each(['es','ja'] as const)('%s: resolves guide embeds, related pages, categories and processing facts', locale => {
    const copy=translations(locale);
    for(const guide of copy.guides){
      expect(guideTool(guide.tool,toolRoutes,locale).slug).toBe(`${locale}/${guide.tool}`);
      const links=guideLinks(guide.related,toolRoutes,locale);
      for(const link of links)expect(link.title).toBe(resolveContent(guideTool(link.slug,toolRoutes,locale).manifest,locale,guideTool(link.slug,toolRoutes,locale).preset).title);
      const graph=guideGraph(guide,site,undefined,locale,copy.messages)['@graph'];
      expect(graph.find(node=>node['@type']==='Article')).toMatchObject({inLanguage:locale,url:`${site.url}/${locale}/guides/${guide.slug}/`});
    }
    const doc=new JSDOM(renderToolDirectory(toolCatalog.map(entry=>entry.manifest),locale)).window.document;
    for(const link of doc.querySelectorAll('a'))expect(link.getAttribute('href')).toMatch(new RegExp(`^/${locale}/`));
    expect(doc.querySelector('h3')?.textContent).toBe(copy.messages.categories.documents);
    expect(processingRows(toolCatalog[0]!.manifest,locale,copy.discovery)[0]?.label).toBe(copy.discovery.processing);
  });
  it('formats sizes and count values while retaining One/other keys', () => {
    const catalog={files:'{n} files, {total} total',filesOne:'{n} file, {total} total'};
    expect(formatCount(catalog,'files',10000,{total:20000},'es')).toBe(`${new Intl.NumberFormat('es').format(10000)} files, ${new Intl.NumberFormat('es').format(20000)} total`);
    expect(formatCount(catalog,'files',1,{total:1},'ja')).toBe('1 file, 1 total');
    const copy=translations('es');
    const doc=new JSDOM(renderToStaticMarkup(<CopyContext.Provider value={{...copy,locale:'es'}}><FileStrip files={[{name:'sample.pdf',bytes:1500000}]}/></CopyContext.Provider>)).window.document;
    expect(doc.querySelector('.file-meta')?.textContent).toBe(formatFileSize(1500000,'es'));
  });
});
