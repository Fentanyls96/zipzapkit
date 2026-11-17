import { writeFile } from 'node:fs/promises';
import { zipSync } from 'fflate';
const save=(name,data)=>writeFile(new URL(name,import.meta.url),data);
await save('files.zip',zipSync({'notes/hello.txt':new TextEncoder().encode('Hello from the box.\n'),'image.bin':new Uint8Array([1,2,3,4]),'empty/':new Uint8Array()},{level:6}));
await save('zip-slip.zip',zipSync({'../outside.txt':new Uint8Array([1]),'safe.txt':new TextEncoder().encode('Safe file from the archive.\n')}));
await save('zip-bomb.zip',zipSync({'large.txt':new Uint8Array(1_000_000)},{level:9}));
const locked=zipSync({'locked.txt':new Uint8Array([1,2])});
const v=new DataView(locked.buffer);v.setUint16(6,v.getUint16(6,true)|1,true);for(let i=0;i<locked.length-4;i++)if(v.getUint32(i,true)===0x02014b50)v.setUint16(i+8,v.getUint16(i+8,true)|1,true);
await save('locked.zip',locked);
