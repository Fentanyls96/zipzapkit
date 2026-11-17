import type { PageRasterizer } from '@repo/core/contract';
import { openPdf } from '../engine/reader';
function size(width: number, height: number) {
  if (!Number.isFinite(width) || !Number.isFinite(height) || width < 1 || height < 1 || width*height > 40_000_000) throw {code:'render-too-large'};
}
class CanvasFactory {
  create(width: number, height: number) {
    size(width,height);
    const canvas=new OffscreenCanvas(width,height),context=canvas.getContext('2d');
    if(!context)throw {code:'raster-unavailable'};
    return {canvas,context};
  }
  reset(target: {canvas: OffscreenCanvas},width: number,height: number) {size(width,height);target.canvas.width=width;target.canvas.height=height;}
  destroy(target: {canvas: OffscreenCanvas}) {target.canvas.width=0;target.canvas.height=0;}
}
export function createPageRasterizer(): PageRasterizer {
  return {async open(bytes,signal) {
    if(typeof OffscreenCanvas==='undefined')throw {code:'raster-unavailable'};
    const loading=openPdf(bytes);
    let doc;
    try {doc=await loading.promise;} catch(error) {await loading.destroy();throw error;}
    return {
      async render(number,scale) {
        if(signal.aborted)throw {code:'cancelled'};
        const page=await doc.getPage(number),viewport=page.getViewport({scale});
        size(Math.ceil(viewport.width),Math.ceil(viewport.height));
        const factory=new CanvasFactory(),target=factory.create(Math.ceil(viewport.width),Math.ceil(viewport.height));
        try {
          const task=page.render({canvas:null,canvasContext:target.context as unknown as CanvasRenderingContext2D,viewport,background:'#ffffff'});
          // Page renders yield internally. Polling also cancels a long single-page render.
          const timer=setInterval(()=>{if(signal.aborted)task.cancel();},32);
          try {await task.promise;} finally {clearInterval(timer);}
          if(signal.aborted)throw {code:'cancelled'};
          return {width:target.canvas.width,height:target.canvas.height,data:new Uint8Array(target.context.getImageData(0,0,target.canvas.width,target.canvas.height).data)};
        } finally {page.cleanup();factory.destroy(target);}
      },
      close:()=>loading.destroy(),
    };
  }};
}
export { CanvasFactory };
