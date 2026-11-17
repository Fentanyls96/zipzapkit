import { PDFDocument, PDFName, decodeFromBase64, PDFRawStream, decodePDFRawStream, degrees, rgb, pushGraphicsState, popGraphicsState, concatTransformationMatrix, type PDFPage } from '@cantoo/pdf-lib';
import type { EngineContext, JsonValue, OperationHandler } from '@repo/core/contract';
import { read, load, check, step, save, integer, decimal } from './common.js';
import { parseRanges } from './ranges.js';
import { arimo, signature, signatureSummary, supportedText } from './signature.js';
import { cleanDetails, prune } from './clean.js';
import { imageSize } from './image-size.js';
import { compressImages, levels } from './compress.js';
/** A visible crop-space coordinate system, bottom-left origin, with page rotation undone. */
export function visiblePage(page:PDFPage) {
  const box=page.getCropBox(),r=((page.getRotation().angle%360)+360)%360;
  if(![0,90,180,270].includes(r)||![box.x,box.y,box.width,box.height].every(Number.isFinite)||box.width<1||box.height<1)throw {code:'invalid-pdf'};
  const matrix: [number,number,number,number,number,number]=r===90?[0,1,-1,0,box.x+box.width,box.y]:r===180?[-1,0,0,-1,box.x+box.width,box.y+box.height]:r===270?[0,-1,1,0,box.x,box.y+box.height]:[1,0,0,1,box.x,box.y];
  const width=r%180?box.height:box.width,height=r%180?box.width:box.height;
  return {width,height,matrix};
}
function selected(params:Record<string,JsonValue>,count:number) {
  if(params.ranges===undefined||params.ranges==='')return Array.from({length:count},(_,i)=>i);
  if(typeof params.ranges!=='string')throw {code:'invalid-ranges'};return parseRanges(params.ranges,count).flat();
}
async function edit(doc:PDFDocument,mode:string,params:Record<string,JsonValue>,ctx:EngineContext,onlyPreview=false) {
  const count=doc.getPageCount();let pages:number[],font;
  if(mode==='numbers'){const first=integer(params.firstPage,1,1,count);pages=Array.from({length:count-first+1},(_,i)=>first-1+i);}
  else pages=selected(params,count);
  const firstAffected=pages[0]!;
  if(mode==='numbers'||mode==='watermark')font=await arimo(doc,ctx);
  const sign=mode==='sign'?await signature(params,ctx):undefined;
  const image=sign?await doc.embedPng(sign.png):undefined;
  // Text the bundled font cannot draw arrives as a transparent PNG rendered by the page with a system font.
  let textImage,textImageRatio=0;
  if(mode==='watermark'&&params.watermarkImage!==undefined){
    const value=params.watermarkImage;if(typeof value!=='string'||!value||value.length>4000000||!/^[A-Za-z0-9+/]*={0,2}$/.test(value))throw {code:'image-invalid'};
    const png=decodeFromBase64(value),dimensions=imageSize(png,'image/png');if(dimensions.width>4096||dimensions.height>512)throw {code:'render-too-large'};
    textImage=await doc.embedPng(png);textImageRatio=dimensions.width/dimensions.height;check(ctx);
  }
  if(onlyPreview)pages=[firstAffected];
  for(let i=0;i<pages.length;i++){
    const index=pages[i]!,page=doc.getPage(index),{width,height,matrix}=visiblePage(page);
    page.pushOperators(pushGraphicsState(),concatTransformationMatrix(...matrix));
    if(mode==='numbers'){
      const first=integer(params.firstPage,1,1,count),start=integer(params.startNumber,1,0,999999),size=integer(params.fontSize,12,6,144);
      const number=start+index-first+1,final=start+count-first,format=params.numberFormat??'number',position=String(params.position??'bottom-centre');
      if(!['number','fraction','page-label'].includes(String(format))||!['top-left','top-centre','top-right','bottom-left','bottom-centre','bottom-right'].includes(position))throw {code:'invalid-options'};
      const text=format==='fraction'?`${number} / ${final}`:format==='page-label'?`Page ${number}`:String(number),textWidth=font!.widthOfTextAtSize(text,size),margin=Math.min(24,width/12,height/12);
      if(textWidth>width-2*margin||size>height-2*margin)throw {code:'invalid-options'};
      const x=position.endsWith('left')?margin:position.endsWith('right')?width-margin-textWidth:(width-textWidth)/2;
      const y=position.startsWith('top')?height-margin-size:margin;
      page.drawText(text,{font:font!,size,x,y,color:rgb(0,0,0)});
    }else if(mode==='watermark'){
      const text=supportedText(String(params.watermarkText??'DRAFT'),200),size=integer(params.watermarkSize,48,6,144),opacity=decimal(params.opacity,0.25,0.05,1),style=params.watermarkStyle??'diagonal';
      if(style!=='diagonal'&&style!=='centred')throw {code:'invalid-options'};
      const angle=style==='diagonal'?Math.atan2(height,width):0,cos=Math.cos(angle),sin=Math.sin(angle);
      if(textImage){
        const h=size*1.4,w=h*textImageRatio;if(w>Math.hypot(width,height)*1.5)throw {code:'invalid-options'};
        page.drawImage(textImage,{x:width/2-(w*cos-h*sin)/2,y:height/2-(w*sin+h*cos)/2,width:w,height:h,rotate:degrees(angle*180/Math.PI),opacity});
        page.pushOperators(popGraphicsState());await step(ctx,i+1,pages.length);continue;
      }
      if([...text].some(char=>!font!.getCharacterSet().includes(char.codePointAt(0)!)))throw {code:'unsupported-text'};
      const textWidth=font!.widthOfTextAtSize(text,size),textHeight=font!.heightAtSize(size,{descender:false});
      if(textWidth>Math.hypot(width,height)*1.5)throw {code:'invalid-options'};
      page.drawText(text,{font:font!,size,x:width/2-textWidth*cos/2+textHeight*sin/2,y:height/2-textWidth*sin/2-textHeight*cos/2,rotate:degrees(angle*180/Math.PI),opacity,color:rgb(0.4,0.4,0.4)});
    }else if(image&&sign){
      const x=decimal(params.signatureX,0.1,0,1),y=decimal(params.signatureY,0.75,0,1),fraction=decimal(params.signatureWidth,0.3,0.05,0.8);
      const w=Math.min(width*fraction,height*0.8*sign.width/sign.height),h=w*sign.height/sign.width;
      page.drawImage(image,{x:Math.min(width-w,x*width),y:height-Math.min(height,y*height+h),width:w,height:h});
    }else throw {code:'invalid-options'};
    page.pushOperators(popGraphicsState());await step(ctx,i+1,pages.length);
  }
  return {pages:pages.length,firstAffected:firstAffected+1};
}
const process:OperationHandler=async({inputs,params},ctx)=>{
  if(inputs.length!==1)throw {code:'too-many-files'};if(inputs[0]!.type!=='application/pdf')throw {code:'invalid-pdf'};
  const mode=String(params.mode),bytes=await read(inputs[0]!,ctx);
  if(mode==='protect'){
    if(typeof params.password!=='string'||!params.password||new TextEncoder().encode(params.password).length>127)throw {code:'password-required'};
    const doc=await load(bytes);
    // Encryption cannot retain a PDF/A claim. Keep ordinary XMP unchanged.
    const metadata=doc.catalog.lookup(PDFName.of('Metadata'));
    if(metadata instanceof PDFRawStream){
      try{const xml=decodePDFRawStream(metadata).getBytes(1000001);if(xml.length>1000000)throw {code:'render-too-large'};
        if(/pdfaid:|www\.aiim\.org\/pdfa\/ns\/id/.test(new TextDecoder().decode(new Uint8Array(xml))))doc.catalog.delete(PDFName.of('Metadata'));
      }catch(error){if((error as {code?:string})?.code)throw error;}
    }
    doc.encrypt({userPassword:params.password,ownerPassword:params.password,algorithm:'AES-256',permissions:{printing:'highResolution',modifying:true,copying:true,annotating:true,fillingForms:true,contentAccessibility:true,documentAssembly:true}});
    await step(ctx,doc.getPageCount(),doc.getPageCount());
    return {outputs:[await save(doc,'protected.pdf',ctx)],summary:{pages:doc.getPageCount()}};
  }
  const doc=await load(bytes,mode==='unlock'?String(params.password??''):undefined);
  if(mode==='unlock'){prune(doc,ctx);await step(ctx,doc.getPageCount(),doc.getPageCount());return {outputs:[await save(doc,'unlocked.pdf',ctx)],summary:{pages:doc.getPageCount()}};}
  if(mode==='clean'){
    if(params.removeComments!==undefined&&typeof params.removeComments!=='boolean')throw {code:'invalid-options'};
    const removed=await cleanDetails(doc,params.removeComments===true,ctx);return {outputs:[await save(doc,'cleaned.pdf',ctx)],summary:{pages:doc.getPageCount(),removed:{...removed}}};
  }
  if(mode==='compress'){
    const level=String(params.compression??'balanced');if(!Object.hasOwn(levels,level))throw {code:'invalid-options'};
    const counts=await compressImages(doc,level as keyof typeof levels,ctx);
    const saved=await doc.save({useObjectStreams:true,rewrite:true,addDefaultPage:false,updateFieldAppearances:false});check(ctx);
    const smaller=saved.length<bytes.length,data=smaller?saved:bytes;
    return {outputs:[await ctx.files.write(data,{type:'application/pdf',name:smaller?'compressed.pdf':'original.pdf'})],summary:{pages:doc.getPageCount(),before:bytes.length,after:data.length,smaller,...counts}};
  }
  const result=await edit(doc,mode,params,ctx);
  return {outputs:[await save(doc,`${mode}.pdf`,ctx)],summary:result};
};
export const upgrades:Record<string,OperationHandler>={
  ...Object.fromEntries(['protect','unlock','numbers','watermark','sign','clean','compress'].map(mode=>[mode,((request,ctx)=>process({...request,params:{...request.params,mode}},ctx)) satisfies OperationHandler])),
  async signature({params},ctx){return {outputs:[],summary:signatureSummary(await signature(params,ctx))};},
  async preview({inputs,params},ctx){
    if(inputs.length!==1||inputs[0]!.type!=='application/pdf')throw {code:'invalid-pdf'};
    if(!ctx.pages||!ctx.image)throw {code:'raster-unavailable'};
    const doc=await load(await read(inputs[0]!,ctx));
    const mode=String(params.mode);if(!['numbers','watermark','sign'].includes(mode))throw {code:'invalid-options'};
    let affected:number;
    if(mode==='sign'&&!params.signatureData)affected=selected(params,doc.getPageCount())[0]!+1;
    else affected=(await edit(doc,mode,params,ctx,true)).firstAffected;
    const page=doc.getPage(affected-1),{width,height}=visiblePage(page),scale=Math.min(1,640/Math.max(width,height));
    const bytes=await doc.save({useObjectStreams:true,updateFieldAppearances:false}),session=await ctx.pages.open(bytes,ctx.signal);
    try{const image=await session.render(affected,scale);check(ctx);const png=await ctx.image.encode(image,{type:'image/png'});return {outputs:[await ctx.files.write(png,{type:'image/png',name:'preview.png'})],summary:{page:affected,width,height}};}finally{await session.close();}
  },
};
