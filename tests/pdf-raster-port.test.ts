// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { createPageRasterizer, CanvasFactory } from '../packages/tools/pdf-kit/src/platform/browser';
const h=vi.hoisted(()=>({open:vi.fn(),render:vi.fn(),cleanup:vi.fn(),destroy:vi.fn(),cancel:vi.fn(),scale:0}));
vi.mock('../packages/tools/pdf-kit/src/engine/reader',()=>({openPdf:(bytes:Uint8Array)=>h.open(bytes)}));
let surfaces:{width:number;height:number}[]=[];
beforeEach(()=>{
  vi.clearAllMocks();surfaces=[];
  vi.stubGlobal('OffscreenCanvas',class {width:number;height:number;constructor(width:number,height:number){this.width=width;this.height=height;surfaces.push(this);}getContext(){return {getImageData:()=>({data:new Uint8ClampedArray(this.width*this.height*4)})};}});
  h.render.mockReturnValue({promise:Promise.resolve(),cancel:h.cancel});
  h.open.mockReturnValue({promise:Promise.resolve({getPage:async()=>({getViewport:({scale}:{scale:number})=>{h.scale=scale;return {width:10*scale,height:20*scale};},render:h.render,cleanup:h.cleanup})}),destroy:h.destroy.mockResolvedValue(undefined)});
});
afterEach(()=>vi.unstubAllGlobals());
it('uses a worker canvas, returns RGBA and releases both the surface and PDF',async()=>{
  const session=await createPageRasterizer().open(new Uint8Array([1]),{aborted:false}),image=await session.render(1,2);expect(image.width).toBe(20);expect(image.height).toBe(40);expect(image.data).toHaveLength(3200);expect(h.render).toHaveBeenCalledWith(expect.objectContaining({canvas:null,background:'#ffffff'}));expect(surfaces[0]).toMatchObject({width:0,height:0});expect(h.cleanup).toHaveBeenCalledOnce();await session.close();expect(h.destroy).toHaveBeenCalledOnce();
});
it('rejects oversized canvases before allocation',()=>{expect(()=>new CanvasFactory().create(10000,10000)).toThrow();expect(surfaces).toHaveLength(0);});
it('cancels a long page render and releases its canvas',async()=>{
  const signal={aborted:false};let reject!:(value:unknown)=>void;h.render.mockReturnValue({promise:new Promise((_resolve,no)=>{reject=no;}),cancel:()=>{h.cancel();reject({code:'cancelled'});}});
  const session=await createPageRasterizer().open(new Uint8Array([1]),signal),task=session.render(1,1);const result=expect(task).rejects.toEqual({code:'cancelled'});signal.aborted=true;await result;expect(h.cancel).toHaveBeenCalledOnce();expect(surfaces[0]).toMatchObject({width:0,height:0});expect(h.cleanup).toHaveBeenCalledOnce();await session.close();
});
