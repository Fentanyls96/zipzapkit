import { PDFArray, PDFDict, PDFName, PDFNumber, PDFRawStream, decodePDFRawStream, type PDFDocument, type PDFObject } from '@cantoo/pdf-lib';
import { manifest } from '../manifest.js';
import type { EngineContext } from '@repo/core/contract';
import { contentOperations } from './content.js';
import { imageSize } from './image-size.js';
import { check, step } from './common.js';
export const levels=Object.fromEntries(['light','balanced','strong'].map(level=>[level,{ppi:manifest.freeLimits[`${level}PixelsPerInch`]!,quality:manifest.freeLimits[`${level}Quality`]!}])) as Record<'light'|'balanced'|'strong',{ppi:number;quality:number}>;
type Matrix=[number,number,number,number,number,number];
const identity:Matrix=[1,0,0,1,0,0],N=PDFName.of,MAX_CONTENT=8_000_000;
function multiply(a:Matrix,b:Matrix):Matrix{return [a[0]*b[0]+a[2]*b[1],a[1]*b[0]+a[3]*b[1],a[0]*b[2]+a[2]*b[3],a[1]*b[2]+a[3]*b[3],a[0]*b[4]+a[2]*b[5]+a[4],a[1]*b[4]+a[3]*b[5]+a[5]];}
interface Usage {stream:PDFRawStream;width:number;height:number}
/** Decode bounded content, never image streams. Inline images stay opaque to this action. */
function content(stream:PDFRawStream){const bytes=decodePDFRawStream(stream).getBytes(MAX_CONTENT+1);if(bytes.length>MAX_CONTENT)throw {code:'render-too-large'};return new Uint8Array(bytes);}
export async function compressImages(doc:PDFDocument,level:keyof typeof levels,ctx:EngineContext) {
  const usages=new Map<PDFRawStream,Usage>(),unsafe=new Set<PDFRawStream>();let operations=0,inlinePages=0;
  function markUnsafe(resources:PDFDict|undefined){
    const pending=resources?[resources]:[],seen=new Set<PDFObject>();
    while(pending.length){
      const current=pending.pop()!;if(seen.has(current))continue;if(seen.size>10000)throw {code:'invalid-pdf'};seen.add(current);
      const objects=current.lookup(N('XObject'));if(!(objects instanceof PDFDict))continue;
      for(const value of objects.values()){
        const stream=doc.context.lookup(value);if(!(stream instanceof PDFRawStream))continue;
        if(stream.dict.lookup(N('Subtype'))===N('Image')){unsafe.add(stream);if(!usages.has(stream))usages.set(stream,{stream,width:0,height:0});}
        const nested=stream.dict.lookup(N('Resources'));if(nested instanceof PDFDict)pending.push(nested);
      }
    }
  }
  async function scan(streams:PDFRawStream[],resources:PDFDict|undefined,initial:Matrix,unit:number,path:Set<PDFRawStream>){
    if(path.size>16)throw {code:'invalid-pdf'};
    let matrix=initial;const stack:Matrix[]=[];
    for(const stream of streams){
      if(path.has(stream))throw {code:'invalid-pdf'};
      const nextPath=new Set(path).add(stream);
      for(const operation of contentOperations(content(stream))){
        if(++operations>500000)throw {code:'render-too-large'};
        if(operations%500===0)await step(ctx,operations,500000);
        const {name,args}=operation;
        if(name==='q'){if(stack.length>=128)throw {code:'invalid-pdf'};stack.push(matrix);}
        else if(name==='Q'){if(!stack.length)throw {code:'invalid-pdf'};matrix=stack.pop()!;}
        else if(name==='cm'){
          if(args.length!==6||args.some(n=>typeof n!=='number'||!Number.isFinite(n)))throw {code:'invalid-pdf'};
          matrix=multiply(matrix,args as Matrix);
        }else if(name==='Do'){
          const arg=args[0];if(!arg||typeof arg!=='object'||!('type'in arg)||arg.type!=='name'||!('value'in arg))continue;
          const xobjects=resources?.lookup(N('XObject'));if(!(xobjects instanceof PDFDict))continue;
          const object=xobjects.lookup(N(String(arg.value)));if(!(object instanceof PDFRawStream))continue;
          if(object.dict.lookup(N('Subtype'))===N('Form')){
            const formMatrix=object.dict.lookup(N('Matrix'));let local=identity;
            if(formMatrix instanceof PDFArray){if(formMatrix.size()!==6)throw {code:'invalid-pdf'};local=formMatrix.asArray().map(v=>(v as PDFNumber).asNumber()) as Matrix;}
            const formResources=object.dict.lookup(N('Resources'));
            await scan([object],formResources instanceof PDFDict?formResources:resources,multiply(matrix,local),unit,nextPath);
          }else if(object.dict.lookup(N('Subtype'))===N('Image')){
            const width=Math.hypot(matrix[0],matrix[1])*unit,height=Math.hypot(matrix[2],matrix[3])*unit;
            if(!Number.isFinite(width)||!Number.isFinite(height))throw {code:'invalid-pdf'};
            const current=usages.get(object)??{stream:object,width:0,height:0};
            current.width=Math.max(current.width,width);current.height=Math.max(current.height,height);usages.set(object,current);
          }
        }
      }
    }
  }
  for(let i=0;i<doc.getPageCount();i++){
    const page=doc.getPage(i),value=page.node.Contents(),resources=page.node.Resources(),unit=page.node.lookup(N('UserUnit'));
    const streams=(value instanceof PDFArray?value.asArray():value?[value]:[]).map(object=>doc.context.lookup(object)).filter((v):v is PDFRawStream=>v instanceof PDFRawStream);
    const unitSize=unit instanceof PDFNumber?unit.asNumber():1;if(!Number.isFinite(unitSize)||unitSize<=0||unitSize>75000)throw {code:'invalid-pdf'};
    try{await scan(streams,resources,identity,unitSize,new Set());}catch(error){if((error as {code?:string})?.code!=='inline-image')throw error;inlinePages++;markUnsafe(resources);}
    await step(ctx,i+1,doc.getPageCount());
  }
  let changed=0,skipped=0;const {ppi,quality}=levels[level];
  for(const {stream,width,height} of usages.values()){
    check(ctx);const dict=stream.dict;
    const filters=dict.lookup(N('Filter')),filter=filters instanceof PDFArray&&filters.size()===1?filters.lookup(0):filters,color=dict.lookup(N('ColorSpace')),bits=dict.lookup(N('BitsPerComponent'));
    const w=dict.lookup(N('Width')),h=dict.lookup(N('Height'));
    const has=(key:string)=>dict.has(N(key));
    if(unsafe.has(stream)||filter!==N('DCTDecode')||(color!==N('DeviceRGB')&&color!==N('DeviceGray'))||!(bits instanceof PDFNumber)||bits.asNumber()!==8||['Mask','SMask','ImageMask','Decode','DecodeParms','SMaskInData','Alternates','OPI'].some(has)||!(w instanceof PDFNumber)||!(h instanceof PDFNumber)||!width||!height){skipped++;continue;}
    const originalWidth=w.asNumber(),originalHeight=h.asNumber();
    if(!Number.isSafeInteger(originalWidth)||!Number.isSafeInteger(originalHeight)||originalWidth<1||originalHeight<1||originalWidth*originalHeight>40000000){skipped++;continue;}
    const ratio=Math.min(1,Math.max(width*ppi/72/originalWidth,height*ppi/72/originalHeight));
    if(!ctx.image)throw {code:'codec-unavailable'};
    try {
      const header=imageSize(stream.contents,'image/jpeg');if(header.width!==originalWidth||header.height!==originalHeight){skipped++;continue;}
      const pixels=await ctx.image.decode(stream.contents,'image/jpeg');check(ctx);
      if(pixels.width!==originalWidth||pixels.height!==originalHeight){skipped++;continue;}
      // At or below the target resolution: keep the pixels and only lower the JPEG quality.
      const resized=ratio<1?await ctx.image.resize(pixels,{width:Math.max(1,Math.ceil(originalWidth*ratio)),height:Math.max(1,Math.ceil(originalHeight*ratio))}):pixels;check(ctx);
      const encoded=await ctx.image.encode(resized,{type:'image/jpeg',quality});check(ctx);
      // A same-size re-encode must save a tenth or the original stream stays.
      if(encoded.length<stream.contents.length*(ratio<1?1:0.9)){
        stream.updateContents(encoded);dict.set(N('Width'),PDFNumber.of(resized.width));dict.set(N('Height'),PDFNumber.of(resized.height));dict.set(N('ColorSpace'),N('DeviceRGB'));changed++;
      }else skipped++;
    }catch(error){check(ctx);if((error as {code?:string})?.code==='codec-unavailable')throw error;skipped++;}
    await step(ctx,changed+skipped,usages.size);
  }
  return {imagesChanged:changed,imagesSkipped:skipped,inlinePages};
}
