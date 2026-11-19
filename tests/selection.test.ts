import {expect,it} from 'vitest';
import {addSelection,groupSelection,matchSelection,matchingActions} from '@repo/core';
import {toolCatalog} from '../apps/web/src/catalog';
const manifests=toolCatalog.map(entry=>entry.manifest);
const file=(type:string,bytes=10)=>({type,bytes});
it('groups detected kinds in stable order; each input appears once',()=>{
 const files=['application/pdf','image/png','text/csv','text/markdown','application/zip','application/x-other','image/jpeg'].map(type=>file(type));
 const groups=groupSelection(files);expect(groups.map(group=>group.id)).toEqual(['pdf','images','tables','text','archives','other']);expect(groups[1]!.files).toEqual([files[1],files[6]]);
 expect(groups.flatMap(group=>group.files).length).toBe(files.length);expect(groupSelection([])).toEqual([]);
});
it('offers mixed merge and zip to all, with PDF and image actions to their groups',()=>{
 const files=[file('application/pdf'),file('image/png'),file('application/pdf'),file('image/jpeg'),file('image/png')];
 const match=matchSelection(files,manifests);expect(match.all.files).toEqual(files);expect(match.all.offered.map(item=>item.action.id)).toEqual(['merge','zip','checksum']);
 expect(match.groups[0]!.offered.map(item=>item.action.id)).toEqual(['merge','images','text','markdown','zip','protect','unlock','numbers','watermark','sign','clean','compress','checksum']);
 expect(match.groups[1]!.offered.map(item=>item.action.id)).toEqual(['convert','merge','remove-details','watermark','grayscale','pad','border','stitch','from-images','zip','read-qr','read-barcode','checksum']);
 expect(match.groups[1]!.unavailable.some(item=>item.action.id==='generate')).toBe(false);
 expect(match.all.unavailable.find(item=>item.action.id==='split')!.reasons).toContainEqual({code:'type'});
});
it('offers checksums for opaque formats while retaining skip behaviour without that tool',()=>{
 const heic=file('image/heic'),unknown=file('application/octet-stream'),pdf=file('application/pdf');
 const match=matchSelection([heic,pdf,unknown],manifests);expect(match.skipped).toEqual([]);expect(match.all.files).toEqual([heic,pdf,unknown]);expect(match.all.offered.map(item=>item.action.id)).toEqual(['zip','checksum']);
 expect(matchSelection([heic],manifests.filter(m=>m.id!=='file-hash')).skipped).toEqual([heic]);
});
it('explains exact file and per-file byte excess while retaining actions that fit',()=>{
 const pdfs=Array.from({length:51},()=>file('application/pdf'));
 const match=matchSelection(pdfs,manifests);expect(match.all.offered.map(item=>item.action.id)).toEqual(['zip','checksum']);expect(match.all.unavailable.find(item=>item.action.id==='merge')!.reasons).toContainEqual({code:'maxFiles',limit:50,actual:51,excess:1});
 const large=matchSelection([file('application/pdf',200000001),file('application/pdf')],manifests);
 expect(large.all.offered.map(item=>item.action.id)).toEqual(['zip','checksum']);expect(large.all.unavailable.find(item=>item.action.id==='merge')!.reasons).toEqual([{code:'maxBytes',limit:200000000,actual:200000001,excess:1}]);
 expect(matchingActions([file('image/png',41943041)],manifests).some(item=>item.toolId==='image-convert')).toBe(false);
});
it('deduplicates only the full identity and is idempotent under repeated additions',()=>{
 const a={name:'a',size:1,lastModified:1},b={...a,lastModified:2},c={...a,size:2};
 expect(addSelection([a],[a,b,c])).toEqual([a,b,c]);expect(addSelection(addSelection([],[a,b]),[b,a])).toEqual([a,b]);
});
it('handles hostile names and very large selections without content reads or recursion',()=>{
 const a={name:'__proto__',size:0,lastModified:0},files=Array.from({length:150000},()=>file('image/png'));
 expect(addSelection([],[a,a])).toEqual([a]);const groups=groupSelection(files);expect(groups[0]!.files).toHaveLength(files.length);
 expect(matchSelection(files,manifests).all.offered).toEqual([]);
});
it('permuting inputs preserves available action identities but preserves file order',()=>{
 const files=[file('application/pdf'),file('image/jpeg'),file('image/png')],a=matchSelection(files,manifests),b=matchSelection([...files].reverse(),manifests);
 expect(a.all.offered.map(item=>item.action.id)).toEqual(b.all.offered.map(item=>item.action.id));expect(b.all.files).toEqual([...files].reverse());
});
