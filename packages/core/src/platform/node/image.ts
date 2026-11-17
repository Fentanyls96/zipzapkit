import { unzlibSync, zlibSync } from 'fflate';
import type { ImageCodec, RasterImage } from '../../contract.js';

const signature = new Uint8Array([137,80,78,71,13,10,26,10]);
const u32 = (data: Uint8Array, offset = 0) => new DataView(data.buffer, data.byteOffset, data.byteLength).getUint32(offset);
function number(value: number) { const bytes = new Uint8Array(4); new DataView(bytes.buffer).setUint32(0, value); return bytes; }
function concat(parts: Uint8Array[]): Uint8Array {
  const result = new Uint8Array(parts.reduce((sum, part) => sum + part.length, 0));
  let offset = 0; for (const part of parts) { result.set(part, offset); offset += part.length; } return result;
}
function crc(bytes: Uint8Array): number {
  let value = -1;
  for (const byte of bytes) { value ^= byte; for (let bit = 0; bit < 8; bit++) value = value >>> 1 ^ (value & 1 ? 0xedb88320 : 0); }
  return (value ^ -1) >>> 0;
}
function chunk(type: string, data: Uint8Array): Uint8Array {
  const body = concat([new TextEncoder().encode(type), data]);
  return concat([number(data.length), body, number(crc(body))]);
}
function validSize(width: number, height: number) {
  if (!Number.isSafeInteger(width) || !Number.isSafeInteger(height) || width < 1 || height < 1 || width * height > 40_000_000) throw { code: 'image-too-large' };
}
const paeth = (a: number, b: number, c: number) => {
  const p = a + b - c, pa = Math.abs(p-a), pb = Math.abs(p-b), pc = Math.abs(p-c);
  return pa <= pb && pa <= pc ? a : pb <= pc ? b : c;
};
/** Deliberately small test port: noninterlaced, 8 bit RGB/RGBA PNG, all five row filters. */
export function createNodeImageCodec(): ImageCodec {
  return {
    decodes: ['image/png'], encodes: ['image/png'],
    async decode(bytes, type) {
      if (type !== 'image/png') throw { code: 'decode-unsupported' };
      if (!signature.every((byte, i) => byte === bytes[i])) throw { code: 'image-invalid' };
      let width = 0, height = 0, channels = 0, ended = false;
      const parts: Uint8Array[] = [];
      for (let offset = 8; offset + 12 <= bytes.length;) {
        const length = u32(bytes, offset), end = offset + length + 12;
        if (end > bytes.length) throw { code: 'image-invalid' };
        const name = new TextDecoder().decode(bytes.subarray(offset + 4, offset + 8));
        const data = bytes.subarray(offset + 8, end - 4);
        if (crc(bytes.subarray(offset + 4, end - 4)) !== u32(bytes, end - 4)) throw { code: 'image-invalid' };
        if (name === 'IHDR') {
          if (length !== 13 || data[8] !== 8 || ![2,6].includes(data[9]!) || data[10] !== 0 || data[11] !== 0 || data[12] !== 0) throw { code: 'image-invalid' };
          width = u32(data); height = u32(data,4); channels = data[9] === 6 ? 4 : 3; validSize(width,height);
        } else if (name === 'IDAT') parts.push(data);
        else if (name === 'IEND') { ended = true; break; }
        offset = end;
      }
      if (!width || !ended || !parts.length) throw { code: 'image-invalid' };
      const stride = width * channels;
      const raw = unzlibSync(concat(parts), { out: new Uint8Array((stride + 1) * height) });
      if (raw.length !== (stride+1)*height) throw { code: 'image-invalid' };
      const decoded = new Uint8Array(stride * height), data = new Uint8Array(width * height * 4);
      for (let y = 0; y < height; y++) {
        const filter = raw[y * (stride+1)]!;
        if (filter > 4) throw { code: 'image-invalid' };
        for (let x = 0; x < stride; x++) {
          const i = y*stride+x, a = x >= channels ? decoded[i-channels]! : 0, b = y ? decoded[i-stride]! : 0, c = y && x >= channels ? decoded[i-stride-channels]! : 0;
          decoded[i] = raw[y*(stride+1)+x+1]! + [0,a,b,Math.floor((a+b)/2),paeth(a,b,c)][filter]!;
        }
      }
      for (let i = 0; i < width*height; i++) { data.set(decoded.subarray(i*channels, i*channels+3), i*4); data[i*4+3] = channels === 4 ? decoded[i*channels+3]! : 255; }
      return {width,height,data};
    },
    async encode(image, options) {
      if (options.type !== 'image/png') throw { code: 'encode-unsupported' };
      validSize(image.width,image.height);
      if (image.data.length !== image.width*image.height*4) throw { code: 'image-invalid' };
      const raw = new Uint8Array((image.width*4+1)*image.height);
      for (let y=0;y<image.height;y++) raw.set(image.data.subarray(y*image.width*4,(y+1)*image.width*4), y*(image.width*4+1)+1);
      const header = concat([number(image.width),number(image.height),new Uint8Array([8,6,0,0,0])]);
      return concat([signature,chunk('IHDR',header),chunk('IDAT',zlibSync(raw)),chunk('IEND',new Uint8Array())]);
    },
    async resize(image, size) {
      validSize(size.width,size.height);
      const data = new Uint8Array(size.width*size.height*4);
      for (let y=0;y<size.height;y++) for(let x=0;x<size.width;x++) {
        const source = (Math.floor(y*image.height/size.height)*image.width+Math.floor(x*image.width/size.width))*4;
        data.set(image.data.subarray(source,source+4),(y*size.width+x)*4);
      }
      return {...size,data};
    },
  };
}
