import type { ArtifactRef, EngineContext, OperationHandler } from '@repo/core/contract';
import { Archive, chunks, check, pause, range, Sink } from '@repo/core/archive';
import { manifest } from '../manifest.js';
import {Unzlib} from 'fflate';

const invalid=()=>{throw {code:'photo-invalid'};};
const ascii=(data:Uint8Array)=>new TextDecoder('latin1').decode(data);
const view=(data:Uint8Array)=>new DataView(data.buffer,data.byteOffset,data.byteLength);
interface Span {offset:number;length:number;data?:Uint8Array}
export interface PhotoDetails {camera:string;date:string;location:boolean;software:string;comment:string;orientation:number;removed:number}
const blank=():PhotoDetails=>({camera:'',date:'',location:false,software:'',comment:'',orientation:1,removed:0});
/** All offsets are bounded before reading; never follow MakerNote or thumbnail data. */
function exif(data:Uint8Array,details:PhotoDetails){
  if(ascii(data.subarray(0,6))==='Exif\0\0')data=data.subarray(6);
  if(data.length<8)invalid();const v=view(data),little=ascii(data.subarray(0,2))==='II';
  if(!little&&ascii(data.subarray(0,2))!=='MM'||v.getUint16(2,little)!==42)invalid();
  const visited=new Set<number>();
  function ifd(offset:number,depth:number){
    if(depth>3||visited.has(offset)||offset<8||offset+2>data.length)invalid();visited.add(offset);
    const count=v.getUint16(offset,little);if(count>4096||offset+2+count*12+4>data.length)invalid();
    for(let i=0;i<count;i++){
      const at=offset+2+i*12,tag=v.getUint16(at,little),type=v.getUint16(at+2,little),n=v.getUint32(at+4,little),value=v.getUint32(at+8,little);
      if(tag===0x8825){details.location=true;continue;}
      if(tag===0x8769){ifd(value,depth+1);continue;}
      if(tag===0x112){if(type!==3||n!==1)invalid();const orientation=v.getUint16(at+8,little);if(orientation<1||orientation>8)invalid();details.orientation=orientation;}
      if(tag===0x9286&&type===7){const start=n<=4?at+8:value;if(start+n>data.length)invalid();const raw=data.subarray(start,start+Math.min(n,520));if(ascii(raw.subarray(0,8))==='ASCII\0\0\0')details.comment=ascii(raw.subarray(8)).replace(/\0.*$/s,'');}
      if(type===2&&[0x10f,0x110,0x132,0x9003,0x131,0x10e].includes(tag)){
        const start=n<=4?at+8:value;if(n>data.length||start+n>data.length)invalid();
        const text=ascii(data.subarray(start,start+Math.min(n,512))).replace(/\0.*$/s,'').replace(/[\x00-\x1f\x7f]/g,' ').trim();
        if(tag===0x10f||tag===0x110)details.camera=[details.camera,text].filter(Boolean).join(' ');
        else if(tag===0x9003)details.date=text;
        else if(tag===0x131)details.software=text;else if(tag===0x10e)details.comment=text;
      }
    }
  }
  ifd(v.getUint32(4,little),0);
}
function iptc(data:Uint8Array,d:PhotoDetails){
  // IIM datasets inside Photoshop resources: no executable data or XML parser.
  for(let at=0;at+5<=data.length;at++)if(data[at]===0x1c&&data[at+1]===2){
    const tag=data[at+2]!,length=data[at+3]!*256+data[at+4]!;if(length&0x8000||at+5+length>data.length)continue;
    const value=ascii(data.subarray(at+5,at+5+Math.min(length,512))).trim();
    if([90,92,95,100,101].includes(tag)&&value)d.location=true;
    if(tag===120)d.comment=value;if(tag===55&&!d.date)d.date=value;
    at+=4+length;
  }
}
function pngText(type:string,payload:Uint8Array,d:PhotoDetails){
  const zero=payload.indexOf(0);if(zero<1||zero>79)invalid();const key=ascii(payload.subarray(0,zero)).toLowerCase();let body=payload.subarray(zero+1),compressed=false;
  if(type==='zTXt'){if(body[0]!==0)invalid();body=body.subarray(1);compressed=true;}
  if(type==='iTXt'){if(body.length<4||body[0]!>1||body[1]!==0)invalid();compressed=body[0]===1;body=body.subarray(2);for(let i=0;i<2;i++){const end=body.indexOf(0);if(end<0)invalid();body=body.subarray(end+1);}}
  if(compressed){let text='',size=0;const decoder=new TextDecoder(type==='zTXt'?'latin1':'utf-8'),inflate=new Unzlib(chunk=>{size+=chunk.length;if(size>1_048_576)invalid();text+=decoder.decode(chunk,{stream:true});});try{for(let at=0;at<body.length;at+=1024)inflate.push(body.subarray(at,at+1024),at+1024>=body.length);}catch{invalid();}body=new TextEncoder().encode(text+decoder.decode());}
  const text=new TextDecoder(type==='tEXt'?'latin1':'utf-8').decode(body).slice(0,512);
  if(key==='software')d.software=text;if(key==='comment'||key==='description')d.comment=text;
  textDetails(body,d);
}
function textDetails(data:Uint8Array,d:PhotoDetails){
  const text=new TextDecoder().decode(data).replace(/[\x00-\x08\x0b\x0c\x0e-\x1f]/g,' ');
  const field=(names:string[])=>{for(const name of names){const match=text.match(new RegExp('(?:'+name+'=["\']([^"\']+)["\']|<'+name+'[^>]*>([^<]+)</'+name+'>)','i'));if(match)return (match[1]??match[2]??'').slice(0,512);}return '';};
  d.location ||= /GPS(?:Latitude|Longitude|Position)|Location(?:Created|Shown)|gpslatitude|gpslongitude/i.test(text);
  d.camera ||= [field(['tiff:Make']),field(['tiff:Model'])].filter(Boolean).join(' ');
  d.date ||= field(['exif:DateTimeOriginal','photoshop:DateCreated']);d.software ||= field(['xmp:CreatorTool','tiff:Software']);
  d.comment ||= field(['dc:description','exif:UserComment']);
}
function orientationSegment(n:number){
  return new Uint8Array([255,225,0,34,69,120,105,102,0,0,73,73,42,0,8,0,0,0,1,0,18,1,3,0,1,0,0,0,n,0,0,0,0,0,0,0]);
}
const crcTable=Uint32Array.from({length:256},(_,n)=>{let c=n;for(let i=0;i<8;i++)c=c>>>1^(c&1?0xedb88320:0);return c;});
export async function photoPlan(ctx:EngineContext,ref:ArtifactRef){
  const details=blank(),spans:Span[]=[];let segments=0;
  const read=async(at:number,n:number)=>{if(at<0||n<0||at+n>ref.bytes)invalid();return range(ctx,ref,at,n);};
  const keep=(offset:number,length:number,data?:Uint8Array)=>{spans.push({offset,length,...(data?{data}:{})});};
  const tick=async()=>{if(++segments>100_000)invalid();if(segments%128===0)await pause(ctx);check(ctx);};
  if(ref.type==='image/jpeg'){
    if(ascii(await read(0,2))!=='ÿØ')invalid();keep(0,2);let at=2,scan=false,sawScan=false,ended=false;
    while(at<ref.bytes){await tick();
      if(scan){
        const start=at;let found=false;
        while(at<ref.bytes&&!found){const block=await read(at,Math.min(65536,ref.bytes-at));let i=0;
          for(;i<block.length;i++)if(block[i]===255){let next=at+i+1;const byte=async(pos:number)=>pos-at<block.length?block[pos-at]:(await read(pos,1))[0];while(next<ref.bytes&&(await byte(next))===255)next++;
            if(next>=ref.bytes)invalid();const code=(await byte(next))!;
            if(code===0||code>=0xd0&&code<=0xd7){i=next-at;continue;}
            at+=i;found=true;break;
          }
          if(!found)at+=block.length;await pause(ctx);
        }
        if(!found)invalid();keep(start,at-start);scan=false;
      }
      const start=at;if((await read(at++,1))[0]!==255)invalid();while(at<ref.bytes&&(await read(at,1))[0]===255)at++;
      const marker=(await read(at++,1))[0]!;if(marker===0xd9){keep(start,at-start);ended=true;break;}
      if(marker===0||marker===0xd8||marker>=0xd0&&marker<=0xd7||marker===1)invalid();
      const length=view(await read(at,2)).getUint16(0);if(length<2||at+length>ref.bytes)invalid();
      const payload=await read(at+2,Math.min(length-2,1_048_576));let drop=marker===0xec||marker===0xed||marker===0xfe;
      if(marker===0xe1){const name=ascii(payload);drop=name.startsWith('Exif\0\0')||name.startsWith('http://ns.adobe.com/xap/1.0/\0')||name.startsWith('http://ns.adobe.com/xmp/extension/\0');if(name.startsWith('Exif\0\0'))exif(payload,details);else textDetails(payload,details);}
      if(marker===0xfe)details.comment=ascii(payload.subarray(0,512));
      if(marker===0xed)iptc(payload,details);
      if(drop)details.removed++;else keep(start,at+length-start);at+=length;
      if(marker===0xda){scan=true;sawScan=true;}
    }
    if(!ended||!sawScan)invalid();
    if(details.orientation!==1)spans.splice(1,0,{offset:0,length:0,data:orientationSegment(details.orientation)});
    // Bytes following EOI are not part of the image and can hold private data.
  }else if(ref.type==='image/png'){
    if(Array.from(await read(0,8)).join(',')!=='137,80,78,71,13,10,26,10')invalid();keep(0,8);let at=8,ihdr=false,idat=false,ended=false;
    while(at<ref.bytes){await tick();const header=await read(at,8),n=view(header).getUint32(0),type=ascii(header.subarray(4));if(!/^[A-Za-z]{4}$/.test(type)||at+12+n>ref.bytes)invalid();
      if(!ihdr&&(type!=='IHDR'||n!==13)||type==='IHDR'&&ihdr)invalid();
      let crc=-1;for(let pos=at+4;pos<at+8+n;pos+=65536){const block=await read(pos,Math.min(65536,at+8+n-pos));for(const b of block)crc=crc>>>8^crcTable[(crc^b)&255]!;await pause(ctx);}
      if(((crc^-1)>>>0)!==view(await read(at+8+n,4)).getUint32(0))invalid();
      if(type==='IHDR')ihdr=true;if(type==='IDAT')idat=true;
      const drop=['tEXt','zTXt','iTXt','eXIf','tIME'].includes(type);
      if(drop){details.removed++;if(type==='eXIf'){if(n>1_048_576)invalid();exif(await read(at+8,n),details);}else if(['tEXt','zTXt','iTXt'].includes(type)){if(n>1_048_576)invalid();pngText(type,await read(at+8,n),details);}}
      else keep(at,n+12);at+=n+12;
      if(type==='IEND'){if(n!==0||!idat)invalid();ended=true;break;}
    }
    if(!ended||at!==ref.bytes)invalid();
  }else if(ref.type==='image/webp'){
    const header=await read(0,12);if(ascii(header.subarray(0,4))!=='RIFF'||ascii(header.subarray(8))!=='WEBP'||view(header).getUint32(4,true)+8!==ref.bytes)invalid();
    let at=12,size=4,render=false,vp8x=false;keep(0,12,header);
    while(at<ref.bytes){await tick();const h=await read(at,8),type=ascii(h.subarray(0,4)),n=view(h).getUint32(4,true),length=8+n+(n%2);if(at+length>ref.bytes)invalid();if(n%2&&(await read(at+8+n,1))[0]!==0)invalid();
      if(type==='EXIF'||type==='XMP '){details.removed++;if(type==='EXIF'){if(n>1_048_576)invalid();exif(await read(at+8,n),details);}else textDetails(await read(at+8,Math.min(n,1_048_576)),details);}
      else {if(type==='VP8X'){if(vp8x||at!==12||n!==10)invalid();vp8x=true;const data=await read(at,length);data[8]=data[8]!&~0x0c;keep(at,length,data);}else keep(at,length);size+=length;}
      if(['VP8 ','VP8L','ANMF'].includes(type)){if(!n)invalid();render=true;}at+=length;
    }
    if(!render)invalid();view(header).setUint32(4,size,true);
  }else throw {code:'intake-invalid'};
  return {details,spans};
}
export const photoDetails:OperationHandler=async(request,ctx)=>{
  if(!request.inputs.length||request.inputs.length>50||request.inputs.some(ref=>ref.bytes>manifest.accepts.maxBytes))throw {code:'intake-invalid'};
  const photos=[];for(const ref of request.inputs){await pause(ctx);const {details}=await photoPlan(ctx,ref);photos.push({id:ref.id,...details});}
  return {outputs:[],summary:{photos}};
};
export const removeDetails:OperationHandler=async(request,ctx)=>{
  if(!request.inputs.length||request.inputs.length>50||request.inputs.some(ref=>ref.bytes>manifest.accepts.maxBytes))throw {code:'intake-invalid'};
  const owned=new Set<string>(),outputs:ArtifactRef[]=[];let archive:Archive|undefined;
  try{
    for(const ref of request.inputs){const {spans}=await photoPlan(ctx,ref),name=ref.name.split(/[\\/]/).at(-1)!.replace(/[\x00-\x1f\x7f]/g,'_').replace(/^\.+/,'')||manifest.content.en.ui.photoFallback!;
      const sink=await new Sink(ctx,{name,type:ref.type},owned).open();
      for(const span of spans)if(span.data)await sink.push(span.data);else for(let at=0;at<span.length;at+=65536){await pause(ctx);await sink.push(await range(ctx,ref,span.offset+at,Math.min(65536,span.length-at)));}
      outputs.push(await sink.finish());ctx.report({stage:'photos',done:outputs.length,total:request.inputs.length});
    }
    if(outputs.length>1){archive=await new Archive(ctx,manifest.content.en.ui.photoZip!,owned,0).open();for(let i=0;i<outputs.length;i++)await archive.entry(`${i+1}-${outputs[i]!.name}`,chunks(ctx,outputs[i]!));const zip=await archive.finish();for(const ref of outputs){await ctx.files.remove(ref.id);owned.delete(ref.id);}outputs.splice(0,outputs.length,zip);}
    for(const ref of outputs)owned.delete(ref.id);return {outputs,summary:{files:request.inputs.length}};
  }finally{archive?.stop();for(const id of owned)await ctx.files.remove(id);}
};
