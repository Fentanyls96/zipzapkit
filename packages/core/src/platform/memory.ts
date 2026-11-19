import { writeEnd } from '../runtime/chunks.js';
import type { ArtifactRef, AssetLoader, Entitlements, FileStore, Telemetry, TelemetryEvent, AssetSpec } from '../contract.js';

export class MemoryFileStore implements FileStore {
  constructor(private readonly maxChunkBytes = 8_000_000) {}

  private data = new Map<string, Uint8Array>();
  private chunks = new Map<string, { meta: {type:string;name:string}; parts: Uint8Array[]; bytes: number }>();
  async readRange(ref: ArtifactRef, offset: number, length: number): Promise<Uint8Array> {
    const data = this.data.get(ref.id);
    if (!data) throw { code: 'file-not-found' };
    return data.slice(offset, offset + length);
  }
  async begin(meta: {type:string;name:string}): Promise<ArtifactRef> {
    const id=crypto.randomUUID(); this.chunks.set(id,{meta,parts:[],bytes:0}); return {id,...meta,bytes:0};
  }
  async append(ref: ArtifactRef, data: Uint8Array): Promise<void> {
    const target=this.chunks.get(ref.id); if(!target)throw {code:'file-not-found'};
    // Memory fallback has an explicit ceiling; large jobs need disk storage.
    if(target.bytes+data.length>this.maxChunkBytes)throw {code:'storage-required'};
    target.parts.push(data.slice()); target.bytes+=data.length;
  }
  async writeAt(ref: ArtifactRef, position: number, data: Uint8Array): Promise<void> {
    const target = this.chunks.get(ref.id);
    if (!target) throw { code: 'file-not-found' };
    const end = writeEnd(position, data.length);
    if (end > this.maxChunkBytes) throw { code: 'storage-required' };
    if (!data.length) return;
    let offset = 0;
    for (const part of target.parts) {
      const start = Math.max(offset, position);
      const stop = Math.min(offset + part.length, end);
      if (start < stop) part.set(data.subarray(start - position, stop - position), start - offset);
      offset += part.length;
      if (offset >= end) break;
    }
    if (end > target.bytes) {
      if (position > target.bytes) target.parts.push(new Uint8Array(position - target.bytes));
      target.parts.push(data.slice(Math.max(0, target.bytes - position)));
      target.bytes = end;
    }
  }
  async finish(ref: ArtifactRef): Promise<ArtifactRef> {
    const target=this.chunks.get(ref.id); if(!target)throw {code:'file-not-found'};
    const data=new Uint8Array(target.bytes);let offset=0;
    for(const part of target.parts){data.set(part,offset);offset+=part.length;}
    this.data.set(ref.id,data);this.chunks.delete(ref.id);return {...ref,bytes:data.length};
  }
  async write(data: Uint8Array, meta: { type: string; name: string }): Promise<ArtifactRef> {
    const id = crypto.randomUUID();
    this.data.set(id, data.slice());
    return { id, ...meta, bytes: data.byteLength };
  }
  async read(ref: ArtifactRef): Promise<Uint8Array> {
    const data = this.data.get(ref.id);
    if (!data) throw { code: 'file-not-found' };
    return data.slice();
  }
  async remove(id: string): Promise<void> { this.data.delete(id); this.chunks.delete(id); }
}
export class StaticEntitlements implements Entitlements {
  constructor(private readonly features: readonly string[] = []) {}
  has(featureId: string): boolean { return this.features.includes(featureId); }
}
export class NoopTelemetry implements Telemetry { track(_event: TelemetryEvent, _props?: Record<string, string | number | boolean>): void {} }
export class RejectingAssetLoader implements AssetLoader {
  async load(_asset: AssetSpec, _onProgress?: (loadedBytes: number) => void): Promise<Uint8Array> { throw { code: 'asset-unavailable' }; }
}
