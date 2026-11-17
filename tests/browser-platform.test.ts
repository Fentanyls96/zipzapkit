import { afterEach, it, expect, vi } from 'vitest';
import { MessageChannel } from 'node:worker_threads';
import { OpfsFileStore, CachingAssetLoader } from '../packages/core/src/platform/browser/index';
import { exposeFileStore, createRemoteFileStore } from '../packages/core/src/runtime/index';
afterEach(()=>vi.unstubAllGlobals());
it('OPFS fallback shares references across a port in both directions',async()=>{
  vi.stubGlobal('navigator',{});
  const {port1,port2}=new MessageChannel();const main=new OpfsFileStore();const stop=exposeFileStore(main,port1);const remote=createRemoteFileStore(port2);
  try{const ref=await main.write(new Uint8Array([1,7]),{name:'input',type:'test/bytes'});expect(await remote.read(ref)).toEqual(new Uint8Array([1,7]));const output=await remote.write(new Uint8Array([8,3]),{name:'output',type:'test/bytes'});expect(await main.read(output)).toEqual(new Uint8Array([8,3]));}finally{remote.dispose();stop();port1.close();port2.close();}
});
it('verifies SHA-256, caches and copies assets; rejects tampering',async()=>{
  const bytes=new TextEncoder().encode('test');const digest=await crypto.subtle.digest('SHA-256',bytes);const sha256=Buffer.from(digest).toString('hex');
  const fetch=vi.fn(async()=>new Response(bytes));vi.stubGlobal('fetch',fetch);
  const loader=new CachingAssetLoader();const asset={id:'test',url:'https://example.com/test.bin',bytes:4,sha256};
  const first=await loader.load(asset);first[0]=0;expect(await loader.load(asset)).toEqual(bytes);expect(fetch).toHaveBeenCalledTimes(1);
  await expect(loader.load({...asset,sha256:'0'.repeat(64)})).rejects.toEqual({code:'asset-integrity'});
  await expect(loader.load({...asset,bytes:5})).rejects.toEqual({code:'asset-integrity'});
});
