import { PDFDocument, decodeFromBase64, encodeToBase64, rgb, LineCapStyle } from '@cantoo/pdf-lib';
import fontkit from '@cantoo/fontkit';
import type { EngineContext, JsonValue, RasterImage } from '@repo/core/contract';
import { manifest } from '../manifest.js';
import { imageSize } from './image-size.js';
import { check, step } from './common.js';
type Point={x:number;y:number};
export async function arimo(doc:PDFDocument,ctx:EngineContext,italic=false) {
  doc.registerFontkit(fontkit);
  const asset=manifest.assets.find(asset=>asset.id===(italic?'Arimo-Italic.ttf':'Arimo-Regular.ttf'))!;
  return doc.embedFont(await ctx.assets.load(asset),{subset:true});
}
/** The same midpoint quadratic construction is used for pointer feedback and worker rendering. */
export function strokePath(points:Point[]) {
  const first=points[0]!;let path=`M ${first.x} ${first.y}`;
  for(let i=1;i<points.length;i++){const previous=points[i-1]!,point=points[i]!;path+=` Q ${previous.x} ${previous.y} ${(previous.x+point.x)/2} ${(previous.y+point.y)/2}`;}
  const last=points.at(-1)!;return path+` L ${last.x} ${last.y}`;
}
export function supportedText(value:string,max:number) {
  if(!value.trim()||value.length>max||/[\x00-\x1f\x7f]/.test(value))throw {code:'invalid-options'};
  return value;
}
function unmatte(image:RasterImage) {
  // White matte removal preserves antialiasing and existing PNG transparency.
  for(let i=0;i<image.data.length;i+=4){
    const white=Math.min(image.data[i]!,image.data[i+1]!,image.data[i+2]!);
    const alpha=255-white;
    image.data[i+3]=Math.round(image.data[i+3]!*alpha/255);
    if(alpha){for(let c=0;c<3;c++)image.data[i+c]=Math.min(255,Math.round((image.data[i+c]!-white)*255/alpha));}
  }
  return image;
}
export async function signature(params:Record<string,JsonValue>,ctx:EngineContext):Promise<{png:Uint8Array;width:number;height:number}> {
  if(!ctx.image)throw {code:'codec-unavailable'};
  let pixels:RasterImage;
  if(params.signatureData){
    if(typeof params.signatureData!=='string'||params.signatureData.length>14000000||!/^[A-Za-z0-9+/]*={0,2}$/.test(params.signatureData))throw {code:'image-invalid'};
    const png=decodeFromBase64(params.signatureData),dimensions=imageSize(png,'image/png');if(Math.max(dimensions.width,dimensions.height)>1200)throw {code:'render-too-large'};pixels=await ctx.image.decode(png,'image/png');check(ctx);
    if(pixels.width*pixels.height>40000000)throw {code:'render-too-large'};
    return {png,width:pixels.width,height:pixels.height};
  }
  const kind=params.signatureKind??'draw';
  if(kind==='upload'){
    const value=params.signatureUpload;
    if(typeof value!=='string'||!value||value.length>14000000||!/^[A-Za-z0-9+/]*={0,2}$/.test(value))throw {code:'signature-required'};
    const bytes=decodeFromBase64(value);if(bytes.length>manifest.freeLimits.signatureBytes!)throw {code:'file-too-large'};
    const isPNG=bytes.length>=24&&[137,80,78,71,13,10,26,10].every((n,i)=>n===bytes[i]);
    const isJPG=bytes[0]===255&&bytes[1]===216&&bytes[2]===255;
    if(!isPNG&&!isJPG)throw {code:'image-invalid'};
    imageSize(bytes,isPNG?'image/png':'image/jpeg');
    pixels=await ctx.image.decode(bytes,isPNG?'image/png':'image/jpeg');check(ctx);
    if(Math.max(pixels.width,pixels.height)>1200){const ratio=1200/Math.max(pixels.width,pixels.height);pixels=await ctx.image.resize(pixels,{width:Math.max(1,Math.round(pixels.width*ratio)),height:Math.max(1,Math.round(pixels.height*ratio))});}
    pixels=unmatte(pixels);
  }else if(kind==='draw'||kind==='type'){
    if(!ctx.pages)throw {code:'raster-unavailable'};
    const doc=await PDFDocument.create({updateMetadata:false}),page=doc.addPage([600,200]);
    if(kind==='type'){
      const text=supportedText(String(params.signatureText??''),100),font=await arimo(doc,ctx,true);
      if([...text].some(char=>!font.getCharacterSet().includes(char.codePointAt(0)!)))throw {code:'unsupported-text'};
      const size=Math.min(80,560/font.widthOfTextAtSize(text,1));page.drawText(text,{font,size,x:20,y:70,color:rgb(0,0,0)});
    }else{
      let strokes:Point[][];try{strokes=JSON.parse(String(params.signatureStrokes??''));}catch{throw {code:'signature-required'};}
      if(!Array.isArray(strokes)||!strokes.length||strokes.length>1000||JSON.stringify(strokes).length>200000)throw {code:'signature-required'};
      let count=0;
      for(const stroke of strokes){
        if(!Array.isArray(stroke)||!stroke.length||(count+=stroke.length)>10000||stroke.some(p=>!p||!Number.isFinite(p.x)||!Number.isFinite(p.y)||p.x<0||p.x>600||p.y<0||p.y>200))throw {code:'invalid-options'};
        if(stroke.length===1)page.drawCircle({x:stroke[0]!.x,y:200-stroke[0]!.y,size:1.5,color:rgb(0,0,0)});
        else page.drawSvgPath(strokePath(stroke),{x:0,y:200,borderColor:rgb(0,0,0),borderWidth:3,borderLineCap:LineCapStyle.Round});
        await step(ctx,count,10000);
      }
    }
    const bytes=await doc.save({updateFieldAppearances:false});check(ctx);const session=await ctx.pages.open(bytes,ctx.signal);
    try{pixels=unmatte(await session.render(1,2));}finally{await session.close();}
  }else throw {code:'invalid-options'};
  check(ctx);
  if(!pixels.width||!pixels.height||pixels.width*pixels.height>40000000)throw {code:'render-too-large'};
  // Crop transparent space so the resize control describes the visible signature.
  let left=pixels.width,top=pixels.height,right=-1,bottom=-1;
  for(let y=0;y<pixels.height;y++)for(let x=0;x<pixels.width;x++)if(pixels.data[(y*pixels.width+x)*4+3]!>8){left=Math.min(left,x);right=Math.max(right,x);top=Math.min(top,y);bottom=Math.max(bottom,y);}
  if(right<left)throw {code:'signature-required'};
  const width=right-left+1,height=bottom-top+1,data=new Uint8Array(width*height*4);
  for(let y=0;y<height;y++)data.set(pixels.data.subarray(((top+y)*pixels.width+left)*4,((top+y)*pixels.width+right+1)*4),y*width*4);
  const png=await ctx.image.encode({width,height,data},{type:'image/png'});check(ctx);return {png,width,height};
}
export const signatureSummary=(value:{png:Uint8Array;width:number;height:number})=>({png:encodeToBase64(value.png),width:value.width,height:value.height});
