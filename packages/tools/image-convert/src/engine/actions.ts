import type { ArtifactRef, EngineContext, OperationRequest, RasterImage } from '@repo/core/contract';
import { zipSync } from 'fflate';
import { sanitizeSvg } from './svg.js';
import { manifest } from '../manifest.js';
export interface EditParams {mode:string;aspect:string;cropX:number;cropY:number;cropWidth:number;cropHeight:number;ratioWidth:number;ratioHeight:number;angle:number;flipX:boolean;flipY:boolean;svgWidth:number;svgHeight:number}
export const editDefaults:EditParams={mode:'crop',aspect:'free',cropX:0,cropY:0,cropWidth:100,cropHeight:100,ratioWidth:1,ratioHeight:1,angle:0,flipX:false,flipY:false,svgWidth:512,svgHeight:512};
function check(ctx:EngineContext){if(ctx.signal.aborted)throw {code:'cancelled'};}
export function transformImage(image:RasterImage,params:EditParams):RasterImage {
  if(!['free','1:1','4:3','16:9','custom'].includes(params.aspect)||[params.cropX,params.cropY,params.cropWidth,params.cropHeight].some(n=>!Number.isFinite(n)||n<0||n>100)||params.cropWidth<=0||params.cropHeight<=0||params.cropX+params.cropWidth>100.00001||params.cropY+params.cropHeight>100.00001||[params.ratioWidth,params.ratioHeight].some(n=>!Number.isFinite(n)||n<=0||n>20000)||![0,90,180,270].includes(params.angle)||typeof params.flipX!=='boolean'||typeof params.flipY!=='boolean')throw {code:'invalid-options'};
  let x=0,y=0,w=image.width,h=image.height;
  if(params.mode==='crop') {
    x=Math.min(image.width-1,Math.floor(image.width*params.cropX/100));y=Math.min(image.height-1,Math.floor(image.height*params.cropY/100));
    w=Math.max(1,Math.min(image.width-x,Math.floor(image.width*params.cropWidth/100)));h=Math.max(1,Math.min(image.height-y,Math.floor(image.height*params.cropHeight/100)));
    if(params.aspect!=='free'){const ratio=params.aspect==='custom'?params.ratioWidth/params.ratioHeight:Number(params.aspect.split(':')[0])/Number(params.aspect.split(':')[1]);if(w/h>ratio)w=Math.max(1,Math.round(h*ratio));else h=Math.max(1,Math.round(w/ratio));}
  }
  const rotated=params.angle===90||params.angle===270,width=rotated?h:w,height=rotated?w:h,data=new Uint8Array(width*height*4);
  for(let yy=0;yy<h;yy++)for(let xx=0;xx<w;xx++) {
    const fx=params.flipX?w-1-xx:xx,fy=params.flipY?h-1-yy:yy;
    const dx=params.angle===90?h-1-fy:params.angle===180?w-1-fx:params.angle===270?fy:fx;
    const dy=params.angle===90?fx:params.angle===180?h-1-fy:params.angle===270?w-1-fx:fy;
    data.set(image.data.subarray(((y+yy)*image.width+x+xx)*4,((y+yy)*image.width+x+xx)*4+4),(dy*width+dx)*4);
  }
  return {width,height,data};
}
export function icoContainer(images:{size:number;data:Uint8Array}[]) {
  const header=6+images.length*16,bytes=new Uint8Array(header+images.reduce((n,image)=>n+image.data.length,0)),v=new DataView(bytes.buffer);
  v.setUint16(2,1,true);v.setUint16(4,images.length,true);let offset=header;
  images.forEach((image,index)=>{const at=6+index*16;bytes[at]=image.size===256?0:image.size;bytes[at+1]=bytes[at];v.setUint16(at+4,1,true);v.setUint16(at+6,32,true);v.setUint32(at+8,image.data.length,true);v.setUint32(at+12,offset,true);bytes.set(image.data,offset);offset+=image.data.length;});return bytes;
}
async function load(request:OperationRequest,ctx:EngineContext,params:EditParams) {
  const ref=request.inputs[0];if(request.inputs.length!==1||!ref||ref.bytes>manifest.accepts.maxBytes||!manifest.accepts.types.includes(ref.type))throw {code:'intake-invalid'};
  if(!ctx.image)throw {code:'codec-unavailable'};let bytes=await ctx.files.read(ref);check(ctx);
  if(ref.type==='image/svg+xml'){
    if(bytes.length>2_000_000)throw {code:'svg-invalid'};
    let source;try{source=new TextDecoder('utf-8',{fatal:true}).decode(bytes);}catch{throw {code:'svg-invalid'};}
    bytes=new TextEncoder().encode(sanitizeSvg(source,params.svgWidth,params.svgHeight));
  }
  const image=await ctx.image.decode(bytes,ref.type);check(ctx);
  if(image.width*image.height>40_000_000||image.data.length!==image.width*image.height*4)throw {code:'image-too-large'};
  return {ref,image};
}
export async function imageAction(request:OperationRequest,ctx:EngineContext,operation:string) {
  check(ctx);const params={...editDefaults,...request.params,angle:Number(request.params.angle??0)} as EditParams;
  if(!['crop','rotate','svg','favicon'].includes(params.mode))throw {code:'invalid-options'};
  if(operation==='svg'&&request.inputs[0]?.type!=='image/svg+xml')throw {code:'intake-invalid'};
  const {ref,image:original}=await load(request,ctx,params);const imageCodec=ctx.image!;let image=original;
  if(operation==='preview'&&image.width*image.height>1_000_000){const scale=Math.min(1000/image.width,1000/image.height);image=await imageCodec.resize(image,{width:Math.max(1,Math.round(image.width*scale)),height:Math.max(1,Math.round(image.height*scale))});}
  if(params.mode==='crop'||params.mode==='rotate')image=transformImage(image,params);
  const owned:ArtifactRef[]=[];
  try {
    let output;
    if(operation==='favicon') {
      const entries:Record<string,Uint8Array>=Object.create(null),icons:{size:number;data:Uint8Array}[]=[];
      for(const size of [16,32,48,180,192,512]) {
        await new Promise<void>(resolve=>setTimeout(resolve,0));check(ctx);
        const scale=Math.min(size/image.width,size/image.height),w=Math.max(1,Math.round(image.width*scale)),h=Math.max(1,Math.round(image.height*scale));
        const scaled=await imageCodec.resize(image,{width:w,height:h}),square:RasterImage={width:size,height:size,data:new Uint8Array(size*size*4)};
        const x=Math.floor((size-w)/2),y=Math.floor((size-h)/2);
        for(let row=0;row<h;row++)square.data.set(scaled.data.subarray(row*w*4,(row+1)*w*4),((y+row)*size+x)*4);
        const data=await imageCodec.encode(square,{type:'image/png'});entries[`icon-${size}.png`]=data;if(size<=48)icons.push({size,data});
      }
      entries['favicon.ico']=icoContainer(icons);entries['favicon.html']=new TextEncoder().encode(manifest.content.en.ui.faviconSnippet!);
      check(ctx);output=await ctx.files.write(zipSync(entries,{level:0}),{name:'favicon.zip',type:'application/zip'});
    } else {const data=await imageCodec.encode(image,{type:'image/png'});check(ctx);output=await ctx.files.write(data,{name:`${ref.name.replace(/\.[^.]*$/,'')||'image'}.png`,type:'image/png'});}
    owned.push(output);check(ctx);return {outputs:[output],summary:{width:image.width,height:image.height}};
  } catch(error) {for(const ref of owned)await ctx.files.remove(ref.id);throw error;}
}
