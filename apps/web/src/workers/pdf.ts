import { manifest } from '@repo/pdf-kit/manifest';
import { engine } from '@repo/pdf-kit/engine';
import { bootBrowserToolWorker } from '@repo/core/browser';
import { GlobalWorkerOptions } from 'pdfjs-dist/legacy/build/pdf.mjs';
import PdfWorker from 'pdfjs-dist/legacy/build/pdf.worker.mjs?worker';
import { createPageRasterizer, CanvasFactory } from '../../../../packages/tools/pdf-kit/src/platform/browser';
import { setPdfResources } from '../../../../packages/tools/pdf-kit/src/engine/reader';
const worker=new PdfWorker();
GlobalWorkerOptions.workerPort=worker;
const ready=new Promise<void>((resolve,reject)=>{
  worker.addEventListener('message',function onReady(event:MessageEvent){if(event.data?.action==='ready'){worker.removeEventListener('message',onReady);resolve();}});
  worker.addEventListener('error',()=>reject(new Error('pdf-worker-failed')),{once:true});
});
// These PDF.js resources are fetched before the host enables the box.
const urls=import.meta.glob(['../../../../node_modules/pdfjs-dist/standard_fonts/*.pfb','../../../../node_modules/pdfjs-dist/cmaps/*.bcmap'],{eager:true,exhaustive:true,query:'?url',import:'default'}) as Record<string,string>;
const resources=new Map<string,Uint8Array>();
const warmed=Promise.all([...Object.entries(urls),...manifest.assets.map(asset=>[asset.id,asset.url] as const)].map(async([path,url])=>{
  if(!/\.(?:pfb|ttf|bcmap)$/.test(path))return;
  const response=await fetch(url);if(!response.ok)throw new Error('pdf-resource-unavailable');
  const bytes=new Uint8Array(await response.arrayBuffer()),asset=manifest.assets.find(asset=>asset.url===url);
  if(asset){
    const hash=await crypto.subtle.digest('SHA-256',bytes),hex=[...new Uint8Array(hash)].map(byte=>byte.toString(16).padStart(2,'0')).join('');
    if(bytes.length!==asset.bytes||hex!==asset.sha256)throw new Error('pdf-resource-integrity');
  }
  resources.set(path.split('/').at(-1)!,bytes);
}));
class StandardFonts {
  async fetch({filename}:{filename:string}) {const bytes=resources.get(filename.replace('LiberationSans-','Arimo-'));if(!bytes)throw new Error('font-unavailable');return bytes.slice();}
}
class CMaps {
  async fetch({name}:{name:string}) {const bytes=resources.get(`${name}.bcmap`);if(!bytes)throw new Error('cmap-unavailable');return {cMapData:bytes.slice(),compressionType:1};}
}
setPdfResources({CanvasFactory,StandardFontDataFactory:StandardFonts,CMapReaderFactory:CMaps});
bootBrowserToolWorker(engine,{port:self,pages:createPageRasterizer(),assets:{async load(asset){const bytes=resources.get(asset.id);if(!bytes)throw {code:'font-unavailable'};return bytes.slice();}},ready:Promise.all([ready,warmed])});
