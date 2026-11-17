import {expect,it} from 'vitest';
import {toolCatalog,routesFor} from '../apps/web/src/catalog';
import {resolveContent} from '@repo/core';
import {llmsText,toolGraph} from '../apps/web/src/discovery';
import {renderToolDirectory} from '../apps/web/src/tool-directory';
import {coverageReport} from '../scripts/report-coverage';
import {upgradeModes} from '../packages/tools/pdf-kit/src/upgrade';
import {manifest} from '../packages/tools/pdf-kit/src/manifest';
const tools=toolCatalog.map(entry=>entry.manifest),site={name:'Files',url:'https://example.test',operator:'Owner',supportEmail:'owner@example.test'},payment={configured:false,skus:[]};
it.each(upgradeModes)('derives %s landing content, menus, AI answers, schema and coverage from the manifest',id=>{
 const action=manifest.actions.find(action=>action.id===id)!,preset=manifest.presets.find(preset=>preset.id===action.presetId)!,route=routesFor(tools).find(route=>route.slug===preset.slug)!,content=resolveContent(manifest,'en',preset);
 expect(route.manifest.id).toBe(manifest.id);for(const field of ['title','h1','tagline','description','answer'] as const)expect(content[field]).not.toBe(manifest.content.en[field]);
 expect(content.steps).toHaveLength(3);expect(content.faq.filter(faq=>!manifest.content.en.faq.some(base=>base.q===faq.q)).length).toBeGreaterThanOrEqual(3);
 expect(JSON.stringify(toolGraph(route,content,site,payment))).toContain(content.answer);
 for(const full of [true,false])expect(llmsText(tools,site,payment,[],full)).toContain(`/${preset.slug}/`);
 const menu=renderToolDirectory(tools);expect(menu).toContain(`href="/${preset.slug}/"`);expect(menu).toContain(manifest.content.en.ui[`actionHint.${id}`]);expect(coverageReport()).toContain(`${content.title} (pdf-kit; 1–50 files)`);
});
it('does not put compression savings promises or stale unlock exclusions in generated copy',()=>{
 const preset=manifest.presets.find(preset=>preset.slug==='compress-pdf')!;expect(JSON.stringify(preset.content)).not.toMatch(/\d\s*%/);expect(coverageReport()).not.toContain('encrypted PDFs are rejected');
});
