import { it, expect } from 'vitest';
import { readFile } from 'node:fs/promises';
import { PDFDocument } from '@cantoo/pdf-lib';
import { engine } from '../packages/tools/bank-pdf-to-excel/src/engine/index';
import { MemoryFileStore, RejectingAssetLoader, StaticEntitlements } from '../packages/core/src/platform/memory';
import type { EngineContext } from '../packages/core/src/contract';
function context(): EngineContext {return {files:new MemoryFileStore(),assets:new RejectingAssetLoader(),entitlements:new StaticEntitlements(),capabilities:{supported:[],tier:'minimal',hardwareConcurrency:1},signal:{aborted:false},report(){}};}
it('extracts two fixture pages, expected text and positions in Node',async()=>{
  const ctx=context();const input=await ctx.files.write(new Uint8Array(await readFile(new URL('../packages/tools/bank-pdf-to-excel/fixtures/statement.pdf',import.meta.url))),{type:'application/pdf',name:'synthetic.pdf'});
  const result=await engine.operations.parse!({inputs:[input],params:{dateOrder:'auto'}},ctx);
  expect(result.summary).toMatchObject({pages:2});const data=JSON.parse(new TextDecoder().decode(await ctx.files.read(result.outputs[0]!)));
  expect(data.pages).toHaveLength(2);expect(data.pages[0]).toMatchObject({width:612,height:792});
  const text=data.pages.flatMap((page:{items:{str:string}[]})=>page.items).map((item:{str:string})=>item.str).join(' ');
  for(const expected of ['Willow Vale Bank','Alex Sample','Date','Description','Withdrawals','Deposits','Balance'])expect(text).toContain(expected);
  expect(data.rows).toHaveLength(12);expect(data.checkSummary.status).toBe('passed');
  expect(data.pages[0].items[0]).toEqual(expect.objectContaining({str:expect.any(String),x:expect.any(Number),y:expect.any(Number),w:expect.any(Number),h:expect.any(Number)}));
});
it('reports no-text-layer for blank PDF and requires a table for export',async()=>{
  const pdf=await PDFDocument.create();pdf.addPage();const ctx=context();const ref=await ctx.files.write(await pdf.save(),{type:'application/pdf',name:'blank.pdf'});
  await expect(engine.operations.parse!({inputs:[ref],params:{}},ctx)).rejects.toEqual({code:'no-text-layer'});
  await expect(engine.operations.export!({inputs:[],params:{}},ctx)).rejects.toEqual({code:'invalid-table'});
});
it('rejects invalid PDFs and pre-cancelled requests',async()=>{
  const ctx=context();const ref=await ctx.files.write(new Uint8Array([1,2,3]),{type:'application/pdf',name:'invalid.pdf'});
  await expect(engine.operations.parse!({inputs:[ref],params:{}},ctx)).rejects.toEqual({code:'invalid-pdf'});
  ctx.signal={aborted:true};await expect(engine.operations.parse!({inputs:[ref],params:{}},ctx)).rejects.toEqual({code:'cancelled'});
});
