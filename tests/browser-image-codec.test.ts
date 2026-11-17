import { afterEach, expect, it, vi } from 'vitest';
import { createBrowserImageCodec } from '@repo/core/browser';

afterEach(()=>vi.unstubAllGlobals());
it('reports no formats when worker image APIs are absent',async()=>{
  vi.stubGlobal('createImageBitmap',undefined);vi.stubGlobal('OffscreenCanvas',undefined);
  const codec=createBrowserImageCodec();await codec.ready;expect(codec.decodes).toEqual([]);expect(codec.encodes).toEqual([]);
  await expect(codec.decode(new Uint8Array(),'image/png')).rejects.toMatchObject({code:'decode-unsupported'});
});
it('uses actual probes, closes bitmaps and excludes encoder MIME fallback',async()=>{
  const close=vi.fn(),draw=vi.fn();
  vi.stubGlobal('createImageBitmap',async(blob:Blob)=>{if(blob.type==='image/avif')throw new Error('unsupported');return {width:2,height:2,close};});
  vi.stubGlobal('ImageData',class {constructor(public data:Uint8ClampedArray,public width:number,public height:number){}});
  vi.stubGlobal('OffscreenCanvas',class {
    constructor(public width:number,public height:number){}
    getContext(){return {drawImage:draw,putImageData(){},getImageData:()=>({data:new Uint8ClampedArray(this.width*this.height*4)})};}
    async convertToBlob({type}:{type:string}){return new Blob([new Uint8Array([1])],{type:type==='image/webp'?'image/png':type});}
  });
  const codec=createBrowserImageCodec();await codec.ready;
  expect(codec.decodes).toEqual(['image/png','image/jpeg','image/webp','image/gif','image/svg+xml']);expect(codec.encodes).toEqual(['image/png','image/jpeg']);expect(close).toHaveBeenCalledTimes(5);
  await expect(codec.encode({width:1,height:1,data:new Uint8Array(4)},{type:'image/webp'})).rejects.toEqual({code:'encode-unsupported'});
  expect(await codec.resize({width:2,height:2,data:new Uint8Array(16)},{width:1,height:1})).toMatchObject({width:1,height:1,data:new Uint8Array(4)});
});
