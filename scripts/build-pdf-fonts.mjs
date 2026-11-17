// Arimo 5.3.0 (OFL-1.1) replaces PDF.js's GPL-licensed Liberation Sans assets.
// WOFF is a compressed table container; Node's built-in zlib restores SFNT tables.
import { createHash } from 'node:crypto';
import { inflateSync } from 'node:zlib';
import { mkdir, copyFile, writeFile, readFile } from 'node:fs/promises';
export function unpackWoff(source) {
  const src=Buffer.from(source);
  if(src.toString('ascii',0,4)!=='wOFF')throw new Error('Expected WOFF');
  const count=src.readUInt16BE(12),out=Buffer.alloc(src.readUInt32BE(16));
  out.writeUInt32BE(src.readUInt32BE(4),0);out.writeUInt16BE(count,4);
  const power=2**Math.floor(Math.log2(count));out.writeUInt16BE(power*16,6);out.writeUInt16BE(Math.log2(power),8);out.writeUInt16BE(count*16-power*16,10);
  let offset=12+16*count,head;
  for(let i=0;i<count;i++){
    const record=44+i*20,entry=12+i*16,tag=src.toString('ascii',record,record+4),at=src.readUInt32BE(record+4),compressed=src.readUInt32BE(record+8),length=src.readUInt32BE(record+12);
    const bytes=src.subarray(at,at+compressed),table=compressed<length?inflateSync(bytes):bytes;
    if(table.length!==length)throw new Error('Invalid WOFF table');
    out.write(tag,entry,4,'ascii');out.writeUInt32BE(src.readUInt32BE(record+16),entry+4);out.writeUInt32BE(offset,entry+8);out.writeUInt32BE(length,entry+12);table.copy(out,offset);
    if(tag==='head')head=offset;
    offset+=(length+3)&~3;
  }
  if(head===undefined)throw new Error('Missing font header');
  out.writeUInt32BE(0,head+8);let sum=0;for(let at=0;at<out.length;at+=4)sum=(sum+out.readUInt32BE(at))>>>0;
  out.writeUInt32BE((0xb1b0afba-sum)>>>0,head+8);return out;
}
const output='packages/tools/pdf-kit/assets';
await mkdir(output,{recursive:true});
await mkdir('apps/web/public/assets/pdf',{recursive:true});
const assets=[];
for(const [style,weight,slant] of [['Regular',400,'normal'],['Bold',700,'normal'],['Italic',400,'italic'],['BoldItalic',700,'italic']]) {
  const source=`node_modules/@fontsource/arimo/files/arimo-latin-${weight}-${slant}.woff`;
  const bytes=unpackWoff(await readFile(source)),id=`Arimo-${style}.ttf`;
  await writeFile(`${output}/${id}`,bytes);await writeFile(`apps/web/public/assets/pdf/${id}`,bytes);
  assets.push({id,url:`/assets/pdf/${id}`,bytes:bytes.length,sha256:createHash('sha256').update(bytes).digest('hex')});
}
assets.sort((a,b)=>a.id.localeCompare(b.id));
await writeFile('packages/tools/pdf-kit/src/fonts.ts','// Existing OFL Arimo fonts, warmed before the worker accepts files.\nexport const fonts = '+JSON.stringify(assets,null,2)+';\n');
await writeFile(`${output}/THIRD-PARTY.txt`,await readFile('node_modules/@fontsource/arimo/LICENSE','utf8'));
await copyFile('node_modules/pdfjs-dist/standard_fonts/LICENSE_FOXIT',`${output}/Foxit-notice.txt`);
await copyFile('node_modules/pdfjs-dist/cmaps/LICENSE',`${output}/CMap-notice.txt`);
await mkdir('apps/web/public/notices',{recursive:true});
await writeFile('apps/web/public/notices/pdf-kit.txt',(await Promise.all(['THIRD-PARTY.txt','Foxit-notice.txt','CMap-notice.txt'].map(name=>readFile(`${output}/${name}`,'utf8')))).join('\n\n'));
console.log('Generated OFL Arimo PDF fallback fonts and binary resource notices');
