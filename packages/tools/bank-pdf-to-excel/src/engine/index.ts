import type { EngineContext, ToolEngine } from '@repo/core/contract';
import { getDocument, PasswordResponses } from 'pdfjs-dist/legacy/build/pdf.mjs';
import { parseStatement } from './statement/pipeline.js';
import { detectColumns } from './statement/columns.js';
import { groupLines } from './statement/lines.js';
import { withoutWatermarks } from './statement/watermarks.js';
import { detectAccountKind } from './statement/account.js';
import { readManualColumns } from './statement/manual.js';
import { COLUMNS_TYPE, PAGES_TYPE, TABLE_TYPE, type DateOrder, type TextItem, type TextPage } from './statement/types.js';
import { exportTable } from './export.js';
export { recompute } from './statement/check.js';
export type * from './statement/types.js';
function checkCancelled(ctx: EngineContext) {if(ctx.signal.aborted)throw {code:'cancelled'};}
/** Shared by the operation and local diagnostic CLI; owns PDF.js cleanup. */
export async function readTextPages(bytes: Uint8Array, ctx: EngineContext, password = ''): Promise<TextPage[]> {
  checkCancelled(ctx);
  // PDF.js may transfer its input buffer. Keep a copy for the password retry.
  const open=(secret?:string)=>getDocument({verbosity:0,data:bytes.slice(),...(secret ? {password:secret} : {}),useSystemFonts:false,disableFontFace:true,useWasm:false,useWorkerFetch:false,stopAtErrors:true});
  let loading=open();
  const pages:TextPage[]=[];
  try {
    let doc;
    try {doc=await loading.promise;} catch(error) {
      if((error as {name?:string;code?:number})?.name!=='PasswordException' || (error as {code?:number}).code!==PasswordResponses.NEED_PASSWORD)throw error;
      checkCancelled(ctx);
      if(!password)throw {code:'password-required'};
      await loading.destroy();
      checkCancelled(ctx);
      loading=open(password);
      try {doc=await loading.promise;} catch(retryError) {
        if((retryError as {name?:string})?.name==='PasswordException')throw {code:'wrong-password'};
        throw retryError;
      }
    }
    ctx.report({stage:'parse',done:0,total:doc.numPages});
    for(let number=1;number<=doc.numPages;number++) {
      checkCancelled(ctx);
      const page=await doc.getPage(number),viewport=page.getViewport({scale:1}),text=await page.getTextContent();
      const items:TextItem[]=[];
      for(const item of text.items)if('str' in item && item.str.trim())items.push({str:item.str,x:item.transform[4] ?? 0,y:item.transform[5] ?? 0,w:item.width,h:item.height,
        rotation:Math.atan2(item.transform[1] ?? 0,item.transform[0] ?? 1),fontSize:Math.hypot(item.transform[2] ?? 0,item.transform[3] ?? item.height)});
      pages.push({width:viewport.width,height:viewport.height,items});
      page.cleanup();ctx.report({stage:'parse',done:number,total:doc.numPages});
    }
    checkCancelled(ctx);
    return pages;
  } catch(error) {
    if(ctx.signal.aborted)throw {code:'cancelled'};
    // Never forward PDF.js messages or details, which may contain input data.
    const code=(error as {code?:unknown})?.code;
    if(code==='password-required' || code==='wrong-password')throw {code};
    throw {code:'invalid-pdf'};
  } finally {await loading.destroy();}
}
export const engine:ToolEngine={operations:{
  async parse(request,ctx) {
    const input=request.inputs[0];
    if(!input || request.inputs.length>2 || input.type!=='application/pdf' || request.inputs[1] && request.inputs[1].type!==COLUMNS_TYPE)throw {code:'invalid-pdf'};
    checkCancelled(ctx);
    const pages=await readTextPages(await ctx.files.read(input),ctx,typeof request.params.password==='string' ? request.params.password : '');
    const requested=request.params.dateOrder;
    const dateOrder:DateOrder=requested==='mdy' || requested==='dmy' || requested==='ymd' ? requested : 'auto';
    let manual;
    if (request.inputs[1]) {
      try { manual = readManualColumns(JSON.parse(new TextDecoder().decode(await ctx.files.read(request.inputs[1])))); } catch { throw {code:'invalid-columns'}; }
    }
    const table=parseStatement(pages,dateOrder,undefined,manual);
    const output=await ctx.files.write(new TextEncoder().encode(JSON.stringify(table)),{type:TABLE_TYPE,name:'statement-table.json'});
    if(ctx.signal.aborted) {await ctx.files.remove(output.id);throw {code:'cancelled'};}
    const {aggregateChecks:_,...counts}=table.checkSummary;
    return {outputs:[output],summary:{pages:pages.length,items:pages.reduce((n,p)=>n+p.items.length,0),rowCount:table.rows.length,checkStatus:table.checkSummary.status,checkCounts:counts}};
  },
  async inspect(request,ctx) {
    const input=request.inputs[0];
    if (!input || request.inputs.length!==1 || input.type!=='application/pdf') throw {code:'invalid-pdf'};
    const textPages=withoutWatermarks(await readTextPages(await ctx.files.read(input),ctx,typeof request.params.password==='string' ? request.params.password : ''));
    const {accountKind}=detectAccountKind(textPages.flatMap(page=>groupLines(page.items)));
    const pages=textPages.map((page,i)=>({...page,page:i+1,columns:detectColumns(groupLines(page.items),page.width,accountKind).columns}));
    if (!pages.some(page=>page.items.length)) throw {code:'no-text-layer'};
    const output=await ctx.files.write(new TextEncoder().encode(JSON.stringify(pages)),{type:PAGES_TYPE,name:'statement-pages.json'});
    if(ctx.signal.aborted) {await ctx.files.remove(output.id);throw {code:'cancelled'};}
    return {outputs:[output]};
  },
  export:exportTable,
}};
