import { bootBrowserToolWorker } from '@repo/core/browser';
import type { AssetLoader } from '@repo/core/contract';
import { engine, prepareReader } from '@repo/qr-code/engine';

const assets: AssetLoader = {
  async load(asset) {
    const response = await fetch(asset.url, { mode: 'same-origin', redirect: 'error' });
    if (!response.ok) throw new Error('qr-reader-unavailable');
    const bytes = await response.arrayBuffer();
    const hash = await crypto.subtle.digest('SHA-256', bytes);
    const hex = [...new Uint8Array(hash)].map(byte => byte.toString(16).padStart(2, '0')).join('');
    if (bytes.byteLength !== asset.bytes || hex !== asset.sha256) throw new Error('qr-reader-integrity');
    return new Uint8Array(bytes);
  },
};
bootBrowserToolWorker(engine, { port: self, assets, ready: prepareReader(assets) });
