import { createHash } from 'node:crypto';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { readerAsset } from '../packages/tools/qr-code/src/manifest.ts';

const root = new URL('../', import.meta.url);
const pkg = JSON.parse(await readFile(new URL('node_modules/zxing-wasm/package.json', root), 'utf8'));
const reader = await readFile(new URL('node_modules/zxing-wasm/dist/reader/zxing_reader.wasm', root));
const hash = createHash('sha256').update(reader).digest('hex');
const assetPath = `/assets/codes/zxing_reader-${pkg.version}.wasm`;
if (readerAsset.url !== assetPath || reader.length !== readerAsset.bytes || hash !== readerAsset.sha256) {
  throw new Error(`ZXing reader differs from the manifest: ${assetPath}, ${reader.length} bytes, sha256 ${hash}`);
}
const assets = new URL('apps/web/public/assets/codes/', root);
await mkdir(assets, { recursive: true });
await writeFile(new URL(`zxing_reader-${pkg.version}.wasm`, assets), reader);
console.log(`ZXing reader ${pkg.version}: ${reader.length} bytes, sha256 ${hash}`);
