import { readFile } from 'node:fs/promises';
import { createCanvas } from '@napi-rs/canvas';
import { getDocument } from 'pdfjs-dist/legacy/build/pdf.mjs';
import type { PageRasterizer } from '@repo/core/contract';
const text=(s:string)=>new TextEncoder().encode(s);
/** A minimal independent PDF producer: explicit objects, lengths, offsets and classic xref. */
export function rawPdf(objects:(string|Uint8Array)[],trailer='') {
  const chunks:Uint8Array[]=[text('%PDF-1.7\n')],offsets=[0];let offset=chunks[0]!.length;
  for(let i=0;i<objects.length;i++){
    offsets.push(offset);const head=text(`${i+1} 0 obj\n`),body=typeof objects[i]==='string'?text(objects[i] as string):objects[i] as Uint8Array,tail=text('\nendobj\n');chunks.push(head,body,tail);offset+=head.length+body.length+tail.length;
  }
  chunks.push(text(`xref\n0 ${objects.length+1}\n0000000000 65535 f \n${offsets.slice(1).map(n=>`${String(n).padStart(10,'0')} 00000 n \n`).join('')}trailer\n<< /Size ${objects.length+1} /Root 1 0 R ${trailer} >>\nstartxref\n${offset}\n%%EOF\n`));
  const result=new Uint8Array(chunks.reduce((sum,c)=>sum+c.length,0));let start=0;for(const chunk of chunks){result.set(chunk,start);start+=chunk.length;}return result;
}
export function stream(body:string|Uint8Array,dict='') {
  const bytes=typeof body==='string'?text(body):body,head=text(`<< /Length ${bytes.length} ${dict} >>\nstream\n`),tail=text('\nendstream'),out=new Uint8Array(head.length+bytes.length+tail.length);out.set(head);out.set(bytes,head.length);out.set(tail,head.length+bytes.length);return out;
}
export function independentPages(rotations=[0,90,180,270],size=300) {
  const objects:(string|Uint8Array)[]=['<< /Type /Catalog /Pages 2 0 R >>',`<< /Type /Pages /Count ${rotations.length} /Kids [${rotations.map((_,i)=>`${4+i*2} 0 R`).join(' ')}] >>`,'<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>'];
  for(let i=0;i<rotations.length;i++){objects.push(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${size+i*20} ${size+100+i*10}] /CropBox [10 20 ${size+i*20-10} ${size+100+i*10-20}] /Rotate ${rotations[i]} /Resources << /Font << /F 3 0 R >> >> /Contents ${5+i*2} 0 R >>`,stream(`BT /F 12 Tf 30 50 Td (Independent page ${i+1}) Tj ET\n0 0 1 rg 50 70 20 30 re f`));}
  return rawPdf(objects);
}
export const nodePages:PageRasterizer={async open(bytes,signal){
  const task=getDocument({data:bytes.slice(),verbosity:0,disableFontFace:true,useSystemFonts:false,standardFontDataUrl:new URL('../../node_modules/pdfjs-dist/standard_fonts/',import.meta.url).pathname});
  const doc=await task.promise;
  return {async render(number,scale){
    if(signal.aborted)throw {code:'cancelled'};const page=await doc.getPage(number),viewport=page.getViewport({scale});
    const canvas=createCanvas(Math.ceil(viewport.width),Math.ceil(viewport.height)),context=canvas.getContext('2d');
    try{await page.render({canvas:null,canvasContext:context as unknown as CanvasRenderingContext2D,viewport,background:'#ffffff'}).promise;return {width:canvas.width,height:canvas.height,data:new Uint8Array(context.getImageData(0,0,canvas.width,canvas.height).data)};}finally{page.cleanup();}
  },close:()=>task.destroy()};
}};
export const pdfAssets={async load(asset:{id:string}){return new Uint8Array(await readFile(`packages/tools/pdf-kit/assets/${asset.id}`));}};
export async function parsedPdf(bytes:Uint8Array,password?:string){return getDocument({data:bytes.slice(),...(password===undefined?{}:{password}),verbosity:0,disableFontFace:true,useSystemFonts:false});}

/** Real test codec, independent from the PDF writer and the browser adapter. */
export async function fullImageCodec():Promise<import('@repo/core/contract').ImageCodec>{
  const {default:sharp}=await import('sharp');
  return {
    decodes:['image/jpeg','image/png'],encodes:['image/jpeg','image/png'],
    async decode(bytes){const {data,info}=await sharp(bytes,{limitInputPixels:40000000}).toColourspace('srgb').ensureAlpha().raw().toBuffer({resolveWithObject:true});return {width:info.width,height:info.height,data:new Uint8Array(data)};},
    async encode(image,options){const source=sharp(image.data,{raw:{width:image.width,height:image.height,channels:4}});return new Uint8Array(await (options.type==='image/jpeg'?source.jpeg({quality:Math.round((options.quality??0.9)*100),chromaSubsampling:'4:4:4'}):source.png()).toBuffer());},
    async resize(image,size){const data=await sharp(image.data,{raw:{width:image.width,height:image.height,channels:4}}).resize(size.width,size.height).raw().toBuffer();return {...size,data:new Uint8Array(data)};},
  };
}
