import {expect,it} from 'vitest';
import {toolCatalog,toolRoutes,routesFor} from '../apps/web/src/catalog';
import {resolveContent,matchSelection} from '@repo/core';
import {llmsText,toolGraph} from '../apps/web/src/discovery';
import {renderToolDirectory} from '../apps/web/src/tool-directory';
import {coverageReport} from '../scripts/report-coverage';
const tools=toolCatalog.map(e=>e.manifest),site={name:'Files',url:'https://example.test',operator:'Owner',supportEmail:'owner@example.test'},payment={configured:false,skus:[]};
it.each(['remove-exif','remove-photo-location','sort-csv','filter-csv','compare-csv','merge-csv-by-column','file-checksum','sha256-checksum'])('generates %s route, schema, menu and AI answers from the manifest',slug=>{
 const route=toolRoutes.find(r=>r.slug===slug)!,{manifest,preset}=route,c=resolveContent(manifest,'en',preset);expect(preset).toBeTruthy();for(const field of ['title','h1','tagline','description','answer'] as const)expect(c[field]).not.toBe(manifest.content.en[field]);expect(c.steps).toHaveLength(3);expect(c.faq.filter(f=>!manifest.content.en.faq.some(base=>base.q===f.q)).length).toBeGreaterThanOrEqual(3);expect(JSON.stringify(toolGraph(route,c,site,payment))).toContain(c.answer);for(const full of [false,true])expect(llmsText(tools,site,payment,[],full)).toContain(`/${slug}/`);
 const action=manifest.actions.find(a=>a.operation===String(preset?.params.mode??'hash'))!;expect(manifest.content.en.ui[`actionHint.${action.id}`]).toBeTruthy();expect(renderToolDirectory(tools)).toContain(`href="/${manifest.presets.find(p=>p.id===action.presetId)!.slug}/"`);expect(routesFor(tools).some(r=>r.slug===slug)).toBe(true);
});
it('offers Compare and Join for exactly two mixed table files and ranks checksum after specific actions',()=>{
 const found=matchSelection([{type:'text/csv'},{type:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'}],tools).all.offered;expect(found.map(x=>x.action.id)).toEqual(expect.arrayContaining(['compare','join','checksum']));expect(found.at(-1)!.toolId).toBe('file-hash');for(const count of [1,3])expect(matchSelection(Array.from({length:count},()=>({type:'text/csv'})),tools).all.offered.map(x=>x.action.id)).not.toContain('compare');
 const coverage=coverageReport();for(const name of ['Sort table','Filter table','Compare tables','Join tables','Remove photo details','File checksum'])expect(coverage).toContain(name);
});
