import {expect,it} from 'vitest';
import {toolCatalog,routesFor} from '../apps/web/src/catalog';
import {resolveContent,isIndependentAction} from '@repo/core';
import {llmsText,toolGraph} from '../apps/web/src/discovery';
import {renderToolDirectory} from '../apps/web/src/tool-directory';
import {coverageReport} from '../scripts/report-coverage';
const tools=toolCatalog.map(entry=>entry.manifest),site={name:'Files',url:'https://example.test',operator:'Owner',supportEmail:'owner@example.test'},payment={configured:false,skus:[]};
it('derives mixed merge discovery from one manifest preset, including its factual answer and distinct FAQs',()=>{
 const route=routesFor(tools).find(route=>route.slug==='merge-pdf-and-images')!;expect(route).toBeTruthy();const content=resolveContent(route.manifest,'en',route.preset);
 for(const field of ['title','h1','tagline','description','answer'] as const)expect(content[field]).toBeTruthy();expect(content.steps).toHaveLength(3);expect(content.faq.length).toBeGreaterThanOrEqual(3);
 const base=new Set(route.manifest.content.en.faq.map(faq=>faq.q));expect(content.faq.filter(faq=>!base.has(faq.q)).length).toBeGreaterThanOrEqual(3);
 const graph=toolGraph(route,content,site,payment),full=llmsText(tools,site,payment,[],true),short=llmsText(tools,site,payment,[],false);
 expect(JSON.stringify(graph)).toContain(content.answer);for(const copy of [full,short])expect(copy).toContain('/merge-pdf-and-images/');
 expect(renderToolDirectory(tools)).toContain(route.manifest.content.en.ui['actionHint.merge']);expect(renderToolDirectory(tools)).toContain('href="/merge-pdf-and-images/"');expect(coverageReport()).toContain('Merge PDFs (pdf-kit; 2–50 files)');
});
it('keeps independent conversion offers, format copy, presets and generated coverage aligned',()=>{
 const coverage=coverageReport(),full=llmsText(tools,site,payment,[],true);
 for(const tool of tools)for(const action of tool.actions.filter(action=>isIndependentAction(tool.id,action.id))){
  expect(action.maxFiles).toBe(50);expect(tool.content.en.ui[`actionHint.${action.id}`]).toContain('ZIP');
  const preset=tool.presets.find(preset=>preset.id===action.presetId)!;expect(preset.content.en!.answer).toContain('ZIP');expect(resolveContent(tool,'en',preset).faq.length).toBeGreaterThanOrEqual(3);
  expect(full).toContain(`/${preset.slug}/`);expect(coverage).toContain('separate results + ZIP');
 }
});
