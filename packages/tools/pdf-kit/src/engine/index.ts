import { check, step, limit, read, load, integer, save } from './common.js';
import { pagesToMarkdown, type TextPage } from './markdown.js';
import { upgrades } from './upgrades.js';
import { PDFDocument, degrees } from '@cantoo/pdf-lib';
import { openPdf } from './reader.js';
import { Zip, ZipPassThrough } from 'fflate';
import type { ArtifactRef, EngineContext, JsonValue, OperationHandler, ToolEngine } from '@repo/core/contract';
import { manifest } from '../manifest.js';
import { parseRanges } from './ranges.js';
export { parseRanges } from './ranges.js';
export interface PageChoice { page: number; rotation: number }
const PDF = 'application/pdf';
function validate(inputs: ArtifactRef[], type: 'pdf' | 'images', min = 1, max = 1) {
  if (inputs.length < min || inputs.length > max) throw { code: 'too-many-files' };
  if (inputs.some(input => type === 'pdf' ? input.type !== PDF : !manifest.actions.find(action=>action.id==='from-images')!.accepts.includes(input.type))) throw { code: type === 'pdf' ? 'invalid-pdf' : 'image-invalid' };
}
function scaleParam(value: JsonValue | undefined) {
  const n = value ?? 1.5;
  if (typeof n !== 'number' || !Number.isFinite(n) || n < 0.25 || n > 4) throw { code: 'invalid-options' };
  return n;
}
/** Only encoded ZIP chunks accumulate. Raw page pixels are never retained here. */
function archive() {
  const chunks: Uint8Array[] = [];
  let failure: Error | null = null;
  const zip = new Zip((error, chunk) => { if (error) failure = error; else chunks.push(chunk); });
  return {
    add(name: string, bytes: Uint8Array) { const entry = new ZipPassThrough(name); zip.add(entry); entry.push(bytes, true); if (failure) throw failure; },
    finish() {
      zip.end(); if (failure) throw failure;
      const result = new Uint8Array(chunks.reduce((sum,chunk)=>sum+chunk.length,0));
      let offset=0; for(const chunk of chunks) {result.set(chunk,offset);offset+=chunk.length;} chunks.length=0; return result;
    },
  };
}
function imageOptions(params: Record<string,JsonValue>) {
  const paper=params.pageSize ?? 'fit';if(!['fit','a4','letter'].includes(String(paper)))throw {code:'invalid-options'};
  return {paper,margin:integer(params.margin,0,0,144)};
}
async function imagePage(doc:PDFDocument,ref:ArtifactRef,params:Record<string,JsonValue>,ctx:EngineContext) {
  const {paper,margin}=imageOptions(params);
      check(ctx);let bytes=await read(ref,ctx),image;
      try {
        if(ref.type==='image/jpeg')image=await doc.embedJpg(bytes);
        else if(ref.type==='image/png') {
          if(bytes.length>=24 && [137,80,78,71,13,10,26,10].every((value,index)=>bytes[index]===value)) {
            const header=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength),width=header.getUint32(16),height=header.getUint32(20);
            if(!width||!height||width*height>manifest.freeLimits.maxRenderedPixels!)throw {code:'render-too-large'};
          }
          image=await doc.embedPng(bytes);
        }
        else {
          if(!ctx.image)throw {code:'codec-unavailable'};
          const pixels=await ctx.image.decode(bytes,ref.type);check(ctx);
          bytes=await ctx.image.encode(pixels,{type:'image/png'});check(ctx);image=await doc.embedPng(bytes);
        }
      } catch(error) {if(error && typeof error==='object' && 'code' in error)throw error;throw {code:'image-invalid'};}
      if(!Number.isFinite(image.width)||!Number.isFinite(image.height)||image.width<1||image.height<1||image.width*image.height>manifest.freeLimits.maxRenderedPixels!)throw {code:'render-too-large'};
      const size: [number,number]=paper==='a4' ? [595.28,841.89] : paper==='letter' ? [612,792] : [image.width+margin*2,image.height+margin*2];
      const ratio=Math.min((size[0]-margin*2)/image.width,(size[1]-margin*2)/image.height);
      const page=doc.addPage(size);page.drawImage(image,{x:(size[0]-image.width*ratio)/2,y:(size[1]-image.height*ratio)/2,width:image.width*ratio,height:image.height*ratio});
 }

const handlers: Record<string, OperationHandler> = {
  ...upgrades,
  async inspect({inputs},ctx) {
    if(inputs.length<1||inputs.length>100)throw {code:'too-many-files'};
    if(inputs.some(ref=>!manifest.accepts.types.includes(ref.type)))throw {code:'invalid-pdf'};let total=0;
    const documents: JsonValue[]=[];
    for(const ref of inputs) {
      if(ref.type!==PDF){await read(ref,ctx);total++;limit(total);documents.push({id:ref.id,pages:[{page:1,width:0,height:0,rotation:0}]});continue;}
      const doc=await load(await read(ref,ctx)); total+=doc.getPageCount();limit(total);
      const pages: JsonValue[]=[];
      for(let i=0;i<doc.getPageCount();i++) {const page=doc.getPage(i);pages.push({page:i+1,...page.getSize(),rotation:page.getRotation().angle});await step(ctx,pages.length,doc.getPageCount());}
      documents.push({id:ref.id,pages});
    }
    return {outputs:[],summary:{documents,total}};
  },
  async merge({inputs,params},ctx) {
    const accepts=manifest.actions.find(action=>action.id==='merge')!.accepts;
    if(inputs.length<2||inputs.length>50)throw {code:'too-many-files'};
    if(inputs.some(ref=>!accepts.includes(ref.type)))throw {code:'image-invalid'};
    imageOptions(params);
    let total=0;
    for(const ref of inputs) {total+=ref.type===PDF?(await load(await read(ref,ctx))).getPageCount():1;limit(total);check(ctx);}
    const result=await PDFDocument.create();let done=0;
    for(const ref of inputs) {
      if(ref.type!==PDF){await imagePage(result,ref,params,ctx);await step(ctx,++done,total);continue;}
      const source=await load(await read(ref,ctx));
      for(let i=0;i<source.getPageCount();i++) {
        check(ctx);const [page]=await result.copyPages(source,[i]);result.addPage(page!);await step(ctx,++done,total);
      }
    }
    return {outputs:[await save(result,'merged.pdf',ctx)],summary:{files:inputs.length,pages:total}};
  },
  async split({inputs,params},ctx) {
    validate(inputs,'pdf');const source=await load(await read(inputs[0]!,ctx)),count=source.getPageCount();
    const mode=params.intent==='extract' ? 'ranges' : params.splitMode ?? 'ranges';
    if(!['ranges','every'].includes(String(mode)))throw {code:'invalid-options'};
    const every=integer(params.every,1,1,2000);
    let groups=mode==='every' ? Array.from({length:Math.ceil(count/every)},(_,i)=>Array.from({length:Math.min(every,count-i*every)},(_,j)=>i*every+j)) : parseRanges(String(params.ranges ?? ''),count);
    if(params.intent==='extract')groups=[groups.flat()];
    const zip=groups.length>1 ? archive() : undefined;let output:ArtifactRef|undefined,done=0;
    const total=groups.reduce((sum,group)=>sum+group.length,0);
    for(let i=0;i<groups.length;i++) {
      const doc=await PDFDocument.create();
      for(const index of groups[i]!) {check(ctx);const [page]=await doc.copyPages(source,[index]);doc.addPage(page!);await step(ctx,++done,total);}
      const name=params.intent==='extract' ? 'extracted.pdf' : groups[i]!.length===1?`page-${groups[i]![0]!+1}.pdf`:`pages-${groups[i]![0]!+1}-${groups[i]!.at(-1)!+1}.pdf`;
      if(zip) {const bytes=await doc.save();check(ctx);zip.add(name,bytes);}
      else output=await save(doc,name,ctx);
    }
    check(ctx);
    return {outputs:[zip ? await ctx.files.write(zip.finish(),{type:'application/zip',name:'split-pages.zip'}) : output!],summary:{files:groups.length,pages:total}};
  },
  async organise({inputs,params},ctx) {
    validate(inputs,'pdf');const source=await load(await read(inputs[0]!,ctx)),count=source.getPageCount();
    let choices:PageChoice[];
    try {choices=params.pages ? JSON.parse(String(params.pages)) : Array.from({length:count},(_,i)=>({page:i+1,rotation:0}));} catch {throw {code:'invalid-options'};}
    if(!Array.isArray(choices))throw {code:'invalid-options'};
    if(!choices.length)throw {code:'empty-pages'};limit(choices.length);
    if(choices.some(choice=>!choice || !Number.isInteger(choice.page) || choice.page<1 || choice.page>count || !Number.isInteger(choice.rotation) || choice.rotation%90!==0 || Math.abs(choice.rotation)>360))throw {code:'invalid-options'};
    const result=await PDFDocument.create();let done=0;
    for(const choice of choices) {
      check(ctx);const [page]=await result.copyPages(source,[choice.page-1]);
      if(choice.rotation)page!.setRotation(degrees(((page!.getRotation().angle+choice.rotation)%360+360)%360)); result.addPage(page!);await step(ctx,++done,choices.length);
    }
    return {outputs:[await save(result,'arranged.pdf',ctx)],summary:{pages:choices.length,removed:count-new Set(choices.map(choice=>choice.page)).size}};
  },
  async images({inputs,params},ctx) {
    validate(inputs,'pdf',1,10);if(!ctx.pages)throw {code:'raster-unavailable'};if(!ctx.image)throw {code:'codec-unavailable'};
    const format=params.format ?? 'image/png';if(format!=='image/png' && format!=='image/jpeg')throw {code:'invalid-options'};
    const scale=scaleParam(params.scale);let total=0;
    const counts:number[]=[];
    for(const ref of inputs) {const count=(await load(await read(ref,ctx))).getPageCount();counts.push(count);total+=count;limit(total);}
    const zip=archive();let done=0;
    for(let i=0;i<inputs.length;i++) {
      const session=await ctx.pages.open(await read(inputs[i]!,ctx),ctx.signal);
      try {
        for(let page=1;page<=counts[i]!;page++) {
          check(ctx);const image=await session.render(page,scale);check(ctx);
          if(image.width*image.height>manifest.freeLimits.maxRenderedPixels!)throw {code:'render-too-large'};
          const bytes=await ctx.image.encode(image,{type:format,quality:0.9});check(ctx);
          zip.add(`pdf-${i+1}-page-${page}.${format==='image/png'?'png':'jpg'}`,bytes);await step(ctx,++done,total);
        }
      } finally {await session.close();}
    }
    check(ctx);return {outputs:[await ctx.files.write(zip.finish(),{type:'application/zip',name:'pdf-images.zip'})],summary:{pages:total}};
  },
  async thumbnail({inputs,params},ctx) {
    validate(inputs,'pdf');if(!ctx.pages || !ctx.image)throw {code:'raster-unavailable'};
    const bytes=await read(inputs[0]!,ctx),doc=await load(bytes),page=integer(params.page,1,1,doc.getPageCount());
    const {width,height}=doc.getPage(page-1).getSize();
    const session=await ctx.pages.open(bytes,ctx.signal);
    try {
      check(ctx);const image=await session.render(page,Math.min(0.5,160/Math.max(width,height)));check(ctx);
      const data=await ctx.image.encode(image,{type:'image/png'});check(ctx);
      return {outputs:[await ctx.files.write(data,{type:'image/png',name:`page-${page}.png`})]};
    } finally {await session.close();}
  },
  async 'from-images'({inputs,params},ctx) {
    validate(inputs,'images',1,100);imageOptions(params);
    const doc=await PDFDocument.create();let done=0;
    for(const ref of inputs) {await imagePage(doc,ref,params,ctx);await step(ctx,++done,inputs.length);}
    return {outputs:[await save(doc,'images.pdf',ctx)],summary:{files:inputs.length,pages:inputs.length}};
  },
  async text({inputs,params},ctx) {
    const markdown=params.textFormat==='md';if(params.textFormat!==undefined&&params.textFormat!=='plain'&&!markdown)throw {code:'invalid-options'};const layout:TextPage[]=[];
    validate(inputs,'pdf');const bytes=await read(inputs[0]!,ctx);await load(bytes);check(ctx);
    const loading=openPdf(bytes);
    try {
      const doc=await loading.promise;limit(doc.numPages);const pages:string[]=[];let hasText=false;
      for(let i=1;i<=doc.numPages;i++) {
        check(ctx);const page=await doc.getPage(i);
        try {
          const text=await page.getTextContent();let value='';
          if(markdown){const view=page.getViewport({scale:1});layout.push({width:view.width,height:view.height,runs:text.items.flatMap(item=>'str' in item?[{str:item.str,x:item.transform[4] as number,y:item.transform[5] as number,width:item.width,size:Math.hypot(item.transform[1] as number,item.transform[3] as number)||item.height}]:[])});}
          for(const item of text.items)if('str' in item) {value+=item.str+(item.hasEOL?'\n':' ');if(item.str.trim())hasText=true;}
          pages.push(`${manifest.content.en.ui.pageMarker!.replace('{n}',String(i))}\n${value.trim()}`);
        } finally {page.cleanup();}
        await step(ctx,i,doc.numPages);
      }
      if(!hasText)throw {code:'no-text-layer'};
      if(markdown){check(ctx);const base=(inputs[0]!.name.split(/[\\/]/).at(-1)??'').replace(/\.[^.]*$/,'').replace(/[\x00-\x1f\x7f]/g,'_').replace(/^\.+/,'').slice(0,120)||'document';return {outputs:[await ctx.files.write(new TextEncoder().encode(pagesToMarkdown(layout)),{type:'text/markdown',name:`${base}.md`})],summary:{pages:doc.numPages}};}
      check(ctx);return {outputs:[await ctx.files.write(new TextEncoder().encode(pages.join('\n\f\n')),{type:'text/plain',name:'pdf-text.txt'})],summary:{pages:doc.numPages}};
    } catch(error) {
      check(ctx);if(error && typeof error==='object' && 'code' in error)throw error;
      throw {code:'invalid-pdf'};
    } finally {await loading.destroy();}
  },
};
/** Any error/cancel removes the operation's partial artifacts. */
export const engine:ToolEngine={operations:Object.fromEntries(Object.entries(handlers).map(([id,handler])=>[id,(async(request,ctx)=>{
  const written:ArtifactRef[]=[];
  const scoped:EngineContext={...ctx,files:{...ctx.files,read:ref=>ctx.files.read(ref),remove:id=>ctx.files.remove(id),async write(bytes,meta){const ref=await ctx.files.write(bytes,meta);written.push(ref);return ref;}}};
  try {check(ctx);const result=await handler(request,scoped);check(ctx);return result;}
  catch(error){for(const ref of written)await ctx.files.remove(ref.id);throw error;}
}) satisfies OperationHandler]))};
