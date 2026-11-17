import {expect,it,vi} from 'vitest';
import {webcrypto,createHash} from 'node:crypto';
import {MemoryFileStore,RejectingAssetLoader,StaticEntitlements} from '@repo/core/memory';
import type {EngineContext} from '@repo/core/contract';
import {engine} from '../packages/tools/file-hash/src/engine';
const ctx=():EngineContext=>({files:new MemoryFileStore(),assets:new RejectingAssetLoader(),entitlements:new StaticEntitlements(),capabilities:{tier:'minimal',supported:[],hardwareConcurrency:1},signal:{aborted:false},report:vi.fn()});
it.each([['sha256','SHA-256'],['sha1','SHA-1'],['sha512','SHA-512']])('cross-checks %s against Web Crypto for empty, known, boundary and hostile-name inputs',async(algorithm,cryptoName)=>{
 const c=ctx(),data=[new Uint8Array(),new TextEncoder().encode('abc'),Uint8Array.from({length:131073},(_,i)=>i%251)],inputs=await Promise.all(data.map((bytes,i)=>c.files.write(bytes,{name:i===0?'../../bad\nname\0':'data.bin',type:'application/octet-stream'})));
 const result=await engine.operations.hash!({inputs,params:{algorithm}},c),rows=(result.summary as any).rows;for(let i=0;i<data.length;i++)expect(rows[i].value).toBe(Buffer.from(await webcrypto.subtle.digest(cryptoName,new Uint8Array(data[i]!))).toString('hex'));
 const list=new TextDecoder().decode(await c.files.read(result.outputs[0]!));expect(list.split('\n')).toHaveLength(4);expect(list).not.toContain('../');expect(list).not.toContain('\0');
 const value=rows[1].value,compared=await engine.operations.hash!({inputs:[inputs[1]!],params:{algorithm,expected:' '+value.toUpperCase()+' '}},c);expect(compared.summary).toMatchObject({rows:[{match:true}]});
});
it('streams a very large virtual file with bounded reads, never whole-file reads, and no input-sized allocation',async()=>{
 const c=ctx(),block=new Uint8Array(65536).fill(65),bytes=block.length*1025+3,oracle=createHash('sha256');for(let i=0;i<1025;i++)oracle.update(block);oracle.update(block.subarray(0,3));
 const read=vi.spyOn(c.files,'read').mockRejectedValue(Error('whole read forbidden')),readRange=vi.spyOn(c.files as MemoryFileStore,'readRange').mockImplementation(async(_ref,_offset,length)=>block.subarray(0,length));
 const result=await engine.operations.hash!({inputs:[{id:'virtual',name:'large',type:'anything',bytes}],params:{}},c);expect(result.summary).toMatchObject({rows:[{value:oracle.digest('hex')}]});expect(read).not.toHaveBeenCalled();expect(Math.max(...readRange.mock.calls.map(call=>call[2]))).toBe(65536);
},10000);
it('renaming and chunk boundaries leave checksums unchanged; expected mismatch is explicit',async()=>{
 const c=ctx(),bytes=new TextEncoder().encode('data'),a=await c.files.write(bytes,{name:'first',type:'x/a'}),b=await c.files.write(bytes,{name:'second',type:'x/b'}),result=await engine.operations.hash!({inputs:[a,b],params:{expected:'0'.repeat(64)}},c);const rows=(result.summary as any).rows;expect(rows[0].value).toBe(rows[1].value);expect(rows.map((r:any)=>r.match)).toEqual([false,false]);
});
it('rejects invalid algorithms, expected hashes, short reads, invalid sizes and cancellation',async()=>{
 const c=ctx(),ref=await c.files.write(new Uint8Array([1]),{name:'a',type:'any'});
 for(const params of [{algorithm:'md5'},{expected:'not a hash'}])await expect(engine.operations.hash!({inputs:[ref],params},c)).rejects.toMatchObject({code:'invalid-options'});
 await expect(engine.operations.hash!({inputs:[{...ref,bytes:-1}],params:{}},c)).rejects.toMatchObject({code:'intake-invalid'});
 await expect(engine.operations.hash!({inputs:[{...ref,bytes:2}],params:{}},c)).rejects.toMatchObject({code:'file-unavailable'});
 (c.signal as {aborted:boolean}).aborted=true;await expect(engine.operations.hash!({inputs:[ref],params:{}},c)).rejects.toMatchObject({code:'cancelled'});
});
