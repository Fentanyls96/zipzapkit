import type { AssetLoader, AssetSpec, Capabilities, Capability } from '../../contract.js';
export { OpfsFileStore, getBrowserFileStore } from './files.js';
export type { BrowserFileEnvironment, SessionLocks } from './files.js';
export { createBrowserImageCodec } from './image.js';
export { exposeSvgRasterizer } from './svg.js';
export { bootBrowserToolWorker } from './worker.js';

export class CachingAssetLoader implements AssetLoader {
  private pending = new Map<string, Promise<Uint8Array>>();
  constructor(private cacheName = 'verified-assets-v1') {}
  async load(asset: AssetSpec, onProgress?: (loadedBytes: number) => void): Promise<Uint8Array> {
    const key = `${asset.url}#${asset.sha256}:${asset.bytes}`;
    let promise = this.pending.get(key);
    if (!promise) {
      promise = this.loadVerified(asset);
      this.pending.set(key, promise);
      void promise.catch(() => this.pending.delete(key));
    }
    const data = await promise;
    onProgress?.(data.byteLength);
    return data.slice();
  }
  private async verify(data: Uint8Array, asset: AssetSpec): Promise<void> {
    const hash = await crypto.subtle.digest('SHA-256', new Uint8Array(data));
    const hex = [...new Uint8Array(hash)].map(byte => byte.toString(16).padStart(2, '0')).join('');
    if (data.byteLength !== asset.bytes || hex !== asset.sha256.toLowerCase()) throw { code: 'asset-integrity' };
  }
  private async loadVerified(asset: AssetSpec): Promise<Uint8Array> {
    const cache = typeof caches !== 'undefined' ? await caches.open(this.cacheName).catch(() => undefined) : undefined;
    const cacheKey = new URL(asset.url, globalThis.location?.href ?? 'https://localhost/').href;
    const cached = await cache?.match(cacheKey);
    if (cached) {
      const data = new Uint8Array(await cached.arrayBuffer());
      try { await this.verify(data, asset); return data; } catch { await cache?.delete(cacheKey); }
    }
    const response = await fetch(asset.url);
    if (!response.ok) throw { code: 'asset-unavailable' };
    const data = new Uint8Array(await response.arrayBuffer());
    await this.verify(data, asset);
    await cache?.put(cacheKey, new Response(new Uint8Array(data))).catch(() => {});
    return data;
  }
}
export async function detectCapabilities(): Promise<Capabilities> {
  const supported: Capability[] = [];
  // Actual feature probes, rather than browser or user-agent guesses.
  if (typeof WebAssembly !== 'undefined') {
    const simd = new Uint8Array([0,97,115,109,1,0,0,0,1,5,1,96,0,1,123,3,2,1,0,10,10,1,8,0,65,0,253,15,253,98,11]);
    if (WebAssembly.validate(simd)) supported.push('wasm-simd');
    try { if (globalThis.crossOriginIsolated && typeof SharedArrayBuffer !== 'undefined' && new WebAssembly.Memory({ initial: 1, maximum: 1, shared: true }).buffer instanceof SharedArrayBuffer) supported.push('wasm-threads'); } catch { /* unsupported */ }
  }
  const nav = navigator as Navigator & { gpu?: { requestAdapter(): Promise<{ features: { has(name: string): boolean } } | null> }; deviceMemory?: number };
  try {
    const adapter = await nav.gpu?.requestAdapter();
    if (adapter) { supported.push('webgpu'); if (adapter.features.has('shader-f16')) supported.push('webgpu-f16'); }
  } catch { /* unavailable */ }
  if ('VideoEncoder' in globalThis && 'VideoDecoder' in globalThis) supported.push('webcodecs');
  return { supported, tier: supported.includes('webgpu') ? 'gpu' : supported.includes('wasm-simd') ? 'wasm' : 'minimal', hardwareConcurrency: navigator.hardwareConcurrency || 1, ...(nav.deviceMemory ? { deviceMemoryGB: nav.deviceMemory } : {}) };
}
