import { PDFDocument, PDFArray, PDFDict, PDFName, type PDFObject } from '@cantoo/pdf-lib';
import type { ArtifactRef, EngineContext, JsonValue } from '@repo/core/contract';
import { manifest } from '../manifest.js';
export function check(ctx: EngineContext) { if (ctx.signal.aborted) throw { code: 'cancelled' }; }
export async function step(ctx: EngineContext, done: number, total: number) {
  ctx.report({stage:'pages',done,total});
  await new Promise<void>(resolve=>setTimeout(resolve,0)); check(ctx);
}
export function limit(count: number) { if(count>manifest.freeLimits.totalPages!)throw {code:'page-limit'};if(count<1)throw {code:'empty-pages'}; }
export async function read(ref:ArtifactRef,ctx:EngineContext) {
  check(ctx);if(ref.bytes>manifest.accepts.maxBytes)throw {code:'file-too-large'};
  const bytes=await ctx.files.read(ref);check(ctx);if(bytes.length>manifest.accepts.maxBytes)throw {code:'file-too-large'};return bytes;
}
export async function load(bytes:Uint8Array,password?:string) {
  try {
    const doc=await PDFDocument.load(bytes,{updateMetadata:false,...(password===undefined?{}:{password})});
    if(doc.isEncrypted)throw {code:'locked-pdf'};
    // Validate the page tree before the library recursively traverses it.
    const pending:{object:PDFObject|undefined;depth:number}[]=[{object:doc.catalog.get(PDFName.of('Pages')),depth:0}],seen=new Set<PDFObject>();let pages=0,nodes=0;
    while(pending.length){
      const item=pending.pop()!,node=doc.context.lookup(item.object);
      if(!(node instanceof PDFDict)||seen.has(node)||item.depth>128||++nodes>100000)throw {code:'invalid-pdf'};
      seen.add(node);
      if(node.lookup(PDFName.of('Type'))===PDFName.of('Page')){limit(++pages);continue;}
      const kids=node.lookup(PDFName.of('Kids'));if(!(kids instanceof PDFArray))throw {code:'invalid-pdf'};
      for(const child of kids.asArray())pending.push({object:child,depth:item.depth+1});
    }
    limit(pages);limit(doc.getPageCount());return doc;
  } catch(error) {
    if(error&&typeof error==='object'&&'code'in error&&typeof error.code==='string')throw error;
    if(error instanceof Error&&/encrypt|password/i.test(error.message))throw {code:password===undefined?'locked-pdf':'wrong-password'};
    throw {code:'invalid-pdf'};
  }
}
export function integer(value:JsonValue|undefined,fallback:number,min:number,max:number) {
  const n=value===undefined?fallback:value;
  if(typeof n!=='number'||!Number.isInteger(n)||n<min||n>max)throw {code:'invalid-options'};return n;
}
export function decimal(value:JsonValue|undefined,fallback:number,min:number,max:number) {
  const n=value===undefined?fallback:value;
  if(typeof n!=='number'||!Number.isFinite(n)||n<min||n>max)throw {code:'invalid-options'};return n;
}
export async function save(doc:PDFDocument,name:string,ctx:EngineContext) {
  check(ctx);const bytes=await doc.save({useObjectStreams:true,rewrite:true,addDefaultPage:false,updateFieldAppearances:false});check(ctx);
  return ctx.files.write(bytes,{name,type:'application/pdf'});
}
