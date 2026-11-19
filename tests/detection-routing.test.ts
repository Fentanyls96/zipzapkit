import { expect, it } from 'vitest';
import { zipSync } from 'fflate';
import { detectFileType, routeFiles } from '@repo/core';
import { registry } from '../apps/web/src/registry';
import { imageProbes } from '../packages/core/src/platform/browser/image-probes';
import type { ToolManifest } from '@repo/core/contract';

it.each(Object.entries(imageProbes))('detects real %s bytes ahead of a conflicting extension', (type,base64)=>{
  const bytes=new Uint8Array(Buffer.from(base64,'base64'));
  expect(detectFileType(bytes,'misleading.pdf')).toBe(type);
});
it('detects PDF, ZIP, empty ZIP and unknown data and falls back to extensions only',()=>{
  expect(detectFileType(new TextEncoder().encode('%PDF-1.7\n'),'image.png')).toBe('application/pdf');
  expect(detectFileType(zipSync({test:new Uint8Array([1])}))).toBe('application/zip');
  expect(detectFileType(zipSync({}))).toBe('application/zip');
  expect(detectFileType(new Uint8Array([1,2,3]))).toBe('application/octet-stream');
  expect(detectFileType(new Uint8Array(),'photo.JPEG')).toBe('image/jpeg');
  expect(detectFileType(new Uint8Array(),'photo.heic')).toBe('image/heic');
  expect(detectFileType(new TextEncoder().encode('RIFFjunkNOPE'))).toBe('application/octet-stream');
  expect(detectFileType(new Uint8Array([137,80,78]))).toBe('application/octet-stream');
});
it('detects AVIF via a compatible brand, ignoring the minor version bytes',()=>{
  const header=new Uint8Array(24);new DataView(header.buffer).setUint32(0,24);header.set(new TextEncoder().encode('ftypmif1'),4);header.set(new TextEncoder().encode('avif'),16);
  expect(detectFileType(header)).toBe('image/avif');header.set(new TextEncoder().encode('avif'),12);header.fill(0,16);expect(detectFileType(header)).toBe('image/heif');
});
it('routes registered tools, groups mixed drops, and reports unsupported types',()=>{
  const all=registry.map(entry=>entry.manifest);expect(all.map(m=>m.id)).toEqual(['bank-pdf-to-excel','image-convert','media-kit','pdf-kit','sheet-kit','text-kit','zip-kit','doc-text','file-hash','qr-code']);
  const manifests=all.slice(0,2);
  const pdf={file:'pdf',type:'application/pdf'},png={file:'png',type:'image/png'},heic={file:'heic',type:'image/heic'};
  expect(routeFiles([png],manifests)).toMatchObject({groups:[{toolId:'image-convert',files:[png]}],unsupported:[],choice:false});
  expect(routeFiles([pdf,png,heic],manifests)).toEqual({groups:[{toolId:'bank-pdf-to-excel',files:[pdf]},{toolId:'image-convert',files:[png]}],unsupported:[heic],choice:true});
  const extra:ToolManifest={...manifests[1]!,id:'other-image-tool'};
  expect(routeFiles([png],[...manifests,extra]).groups.map(g=>g.toolId)).toEqual(['image-convert','other-image-tool']);
  expect(routeFiles([heic],manifests).groups).toEqual([]);
  const video = { file: 'video', type: 'video/mp4' };
  const audio = { file: 'audio', type: 'audio/wav' };
  expect(routeFiles([video, audio], all.slice(0, 3))).toEqual({
    groups: [{ toolId: 'media-kit', files: [video, audio] }], unsupported: [], choice: false,
  });
});
