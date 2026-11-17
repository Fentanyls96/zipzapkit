import { PDFDocument, StandardFonts, degrees, PDFHexString, PDFName } from '@cantoo/pdf-lib';
import sharp from 'sharp';
import { writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';
const directory=new URL('./',import.meta.url);
export async function fixtures() {
  const doc=await PDFDocument.create(),font=await doc.embedFont(StandardFonts.Helvetica);
  for(const [i,size] of [[0,[300,400]],[1,[595.28,841.89]],[2,[612,792]],[3,[400,300]]]) {
    const page=doc.addPage(size);page.drawText(`Fixture page ${i+1}`,{x:24,y:100,size:16,font});if(i===1)page.setRotation(degrees(90));
  }
  const png=new Uint8Array(await sharp({create:{width:1,height:1,channels:4,background:'#ff0000'}}).png().toBuffer());
  const picture=await doc.embedPng(png);doc.getPage(2).drawImage(picture,{x:30,y:30,width:40,height:40});
  const blank=await PDFDocument.create();blank.addPage([200,300]);
  // A real Standard Security revision 2 dictionary, with the known fixture password.
  // The blank document has no streams or strings to encrypt. This never enters product code.
  const locked=await PDFDocument.create({updateMetadata:false});locked.addPage([200,300]);
  const padding=Uint8Array.from([0x28,0xbf,0x4e,0x5e,0x4e,0x75,0x8a,0x41,0x64,0,0x4e,0x56,0xff,0xfa,1,8,0x2e,0x2e,0,0xb6,0xd0,0x68,0x3e,0x80,0x2f,0x0c,0xa9,0xfe,0x64,0x53,0x69,0x7a]);
  const hash=bytes=>new Uint8Array(createHash('md5').update(bytes).digest());
  const pad=value=>{const result=new Uint8Array(32),text=new TextEncoder().encode(value).subarray(0,32);result.set(text);result.set(padding.subarray(0,32-text.length),text.length);return result;};
  function rc4(key,bytes){const s=Array.from({length:256},(_,i)=>i);let j=0;for(let i=0;i<256;i++){j=(j+s[i]+key[i%key.length])%256;[s[i],s[j]]=[s[j],s[i]];}let i=0;j=0;return bytes.map(byte=>{i=(i+1)%256;j=(j+s[i])%256;[s[i],s[j]]=[s[j],s[i]];return byte^s[(s[i]+s[j])%256];});}
  const id=hash(new TextEncoder().encode('pdf-kit-fixture')),owner=rc4(hash(pad('owner')).subarray(0,5),pad('fixture'));
  const permission=new Uint8Array([0xfc,0xff,0xff,0xff]);
  const key=hash(Buffer.concat([pad('fixture'),owner,permission,id])).subarray(0,5),user=rc4(key,padding);
  const hex=bytes=>PDFHexString.of(Buffer.from(bytes).toString('hex'));
  locked.context.trailerInfo.ID=locked.context.obj([hex(id),hex(id)]);
  locked.context.trailerInfo.Encrypt=locked.context.register(locked.context.obj({Filter:PDFName.of('Standard'),V:1,R:2,Length:40,O:hex(owner),U:hex(user),P:-4}));
  return {'pixel.jpg':new Uint8Array(await sharp(png).flatten({background:'#ffffff'}).jpeg().toBuffer()),'mixed.pdf':await doc.save(),'blank.pdf':await blank.save(),'locked.pdf':await locked.save({useObjectStreams:false}),'pixel.png':png};
}
if(process.argv[1]===fileURLToPath(import.meta.url))for(const [name,bytes] of Object.entries(await fixtures()))await writeFile(new URL(name,directory),bytes);
