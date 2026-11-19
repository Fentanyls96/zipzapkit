import { expect, it } from 'vitest';
import { mkdtemp, mkdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { gzipSync } from 'node:zlib';
import { htmlAssets, htmlMediaAssets, reportSize, staticAssets, type AssetNode } from '../scripts/report-size.js';

const node = (file: string, extra: Partial<AssetNode> = {}): AssetNode => ({ file, imports: [], dynamicImports: [], css: [], assets: [], modules: [], ...extra });

it('counts static cycles once and keeps dynamic imports and unselected workers deferred', () => {
  const graph = new Map([
    ['shell.js', node('shell.js', { imports: ['shared.js'], dynamicImports: ['workspace.js'], assets: ['other-worker.js'] })],
    ['shared.js', node('shared.js', { imports: ['shell.js'], css: ['shared.css'] })],
    ['worker.js', node('worker.js', { assets: ['pdf-worker.js', 'spreadsheet.js'] })],
  ]);
  expect([...staticAssets(['shell.js', 'shared.js'], graph)].sort()).toEqual(['shared.css', 'shared.js', 'shell.js']);
  expect([...staticAssets(['worker.js'], graph, true)].sort()).toEqual(['pdf-worker.js', 'spreadsheet.js', 'worker.js']);
});

it('finds modulepreloads, relative resources and hydration entries without executing inline scripts', () => {
  const html = `<script>throw new Error('must not execute')</script><script type="application/ld+json">{}</script>
    <script src="../startup.js"></script><link rel="stylesheet" href="style.css">
    <link rel="modulepreload" href="/_astro/shared.js"><link rel="preload" as="font" href="font.woff2">
    <astro-island client="load" component-url="/_astro/island.js" renderer-url="/_astro/renderer.js"></astro-island>`;
  expect([...htmlAssets(html, '/tool/')].sort()).toEqual(['_astro/island.js', '_astro/renderer.js', '_astro/shared.js', 'startup.js', 'tool/style.css']);
  expect(() => htmlAssets('<script src="https://external.test/x.js"></script>', '/')).toThrow('External startup asset');
  expect(() => htmlAssets('<astro-island client="visible" component-url="/x.js"></astro-island>', '/')).toThrow('Unmodelled hydration timing');
});

it('measures startup PDF assets, defers ExcelJS until parse, and excludes the other tool', async () => {
  const dist = await mkdtemp(join(tmpdir(), 'size-report-'));
  const graph = [
    node('_astro/shell.js', { imports: ['_astro/shared.js'], dynamicImports: ['_astro/island.js'] }),
    node('_astro/shared.js'),
    node('_astro/island.js', { modules: ['apps/web/src/components/ToolIsland.tsx'], imports: ['_astro/shared.js'], dynamicImports: ['_astro/bank-ui.js', '_astro/image-ui.js'], assets: ['_astro/bank.js', '_astro/images.js'] }),
    node('_astro/bank-ui.js', { modules: ['packages/tools/bank-pdf-to-excel/src/ui/Workspace.tsx'], imports: ['_astro/shared.js'], css: ['_astro/bank.css'] }),
    node('_astro/image-ui.js', { modules: ['packages/tools/image-convert/src/ui/Workspace.tsx'], imports: ['_astro/shared.js'] }),
    node('_astro/bank.js', { modules: ['packages/tools/bank-pdf-to-excel/src/engine/index.ts', 'apps/web/src/workers/bank.ts'], assets: ['_astro/pdf-worker.js', '_astro/exceljs.js'] }),
    node('_astro/images.js', { modules: ['packages/tools/image-convert/src/engine/index.ts', 'apps/web/src/workers/images.ts'] }),
    node('_astro/pdf-worker.js'),
    ...['zip-kit','doc-text','file-hash','text-kit','qr-code'].flatMap(id=>[node(`_astro/${id}-ui.js`,{modules:[`packages/tools/${id}/src/ui/Workspace.tsx`]}),node(`_astro/${id}-worker.js`,{modules:[`packages/tools/${id}/src/engine/index.ts`,`apps/web/src/workers/${id}.ts`]})]),
    node('_astro/sheet-ui.js', { modules: ['packages/tools/sheet-kit/src/ui/Workspace.tsx'] }),
    node('_astro/sheets.js', { modules: ['packages/tools/sheet-kit/src/engine/index.ts', 'apps/web/src/workers/sheets.ts'], assets: ['_astro/exceljs.js'] }),
    node('_astro/media-ui.js', { modules: ['packages/tools/media-kit/src/ui/Workspace.tsx'] }),
    node('_astro/media.js', { modules: ['packages/tools/media-kit/src/engine/index.ts', 'apps/web/src/workers/media.ts'], dynamicImports: ['_astro/mediabunny-flac-encoder.js'] }),
    node('_astro/mediabunny-flac-encoder.js'),
    node('_astro/pdf-kit-ui.js', { modules: ['packages/tools/pdf-kit/src/ui/Workspace.tsx'] }),
    node('_astro/pdf-kit.js', { modules: ['packages/tools/pdf-kit/src/engine/index.ts', 'apps/web/src/workers/pdf.ts'] }),
  ];
  const home = '<script src="/_astro/shell.js"></script><style>inline style</style>', tool = '<script src="/_astro/shell.js"></script><astro-island client="load" component-url="/_astro/island.js"></astro-island>';
  const {manifest:pdfManifest}=await import('../packages/tools/pdf-kit/src/manifest');
  const {manifest:codeManifest}=await import('../packages/tools/qr-code/src/manifest');
  const qrWasm=codeManifest.assets[0]!.url.slice(1);
  const files = new Map<string, string>([
    [qrWasm, 'reader wasm fixture'], ['qr-code-reader/index.html', tool],
    ...pdfManifest.assets.map(asset=>[asset.url.slice(1),'font fixture'] as [string,string]),
    ['es/bank-pdf-to-excel/index.html', tool], ['ja/png-to-jpg/index.html', tool],
    ['index.html', home], ['sheet-kit/index.html', tool], ['media-kit/index.html', tool], ['wav-to-flac/index.html', tool], ['bank-pdf-to-excel/index.html', tool], ['image-convert/index.html', tool], ['png-to-jpg/index.html', tool],
    ['_astro/asset-graph-client.json', JSON.stringify(graph)], ['_astro/exceljs.js', 'ExcelJS bytes cached after parsing'], ['_astro/bank.css', '.bank {}'],
    ...graph.map(entry => [entry.file, `/* ${entry.file} */`] as [string, string]),
  ]);
  try {
    for (const [file, bytes] of files) { await mkdir(dirname(join(dist, file)), { recursive: true }); await writeFile(join(dist, file), bytes); }
    const report = await reportSize(dist);
    const row = (route: string) => report.split('\n').find(line => line.startsWith(`| ${route} |`))!.split('|').slice(2, -1).map(Number);
    const sums = (names: string[]) => names.reduce((sum, file) => [sum[0]! + Buffer.byteLength(files.get(file)!), sum[1]! + gzipSync(files.get(file)!, { level: 9 }).length], [0, 0]);
    const startup = ['_astro/shell.js', '_astro/shared.js'], selected = ['_astro/island.js', '_astro/bank-ui.js', '_astro/bank.js', '_astro/pdf-worker.js'];
    const html = sums(['bank-pdf-to-excel/index.html']), css = sums(['_astro/bank.css']), js = sums([...startup, ...selected]);
    expect(row('/bank-pdf-to-excel/')).toEqual([...html, ...css, ...js, html[0]! + css[0]! + js[0]!, html[1]! + css[1]! + js[1]!]);
    expect(row('/').slice(4, 6)).toEqual(sums(startup));
    expect(row('/es/bank-pdf-to-excel/').slice(2)).toEqual(row('/bank-pdf-to-excel/').slice(2));
    expect(row('/ja/png-to-jpg/').slice(2)).toEqual(row('/png-to-jpg/').slice(2));
    expect(row('/image-convert/').slice(2)).toEqual(row('/png-to-jpg/').slice(2));
    const bankInventory = report.split('\n').find(line => line.startsWith('- **/bank-pdf-to-excel/**'))!;
    expect(bankInventory).not.toContain('_astro/exceljs.js'); expect(bankInventory).not.toContain('_astro/images.js'); expect(bankInventory).not.toContain('_astro/image-ui.js');
    expect(report.split('\n').find(line=>line.startsWith('- **/sheet-kit/**'))).toContain('_astro/exceljs.js');
    const mediaInventory = report.split('\n').find(line => line.startsWith('- **/media-kit/**'))!;
    expect(mediaInventory).toContain('_astro/media.js');
    expect(mediaInventory).not.toContain('_astro/mediabunny-flac-encoder.js');
    expect(bankInventory).not.toContain('_astro/media.js');
    expect(report.split('\n').find(line => line.startsWith('- **/wav-to-flac/**'))).toContain('_astro/mediabunny-flac-encoder.js');
    const imageInventory = report.split('\n').find(line => line.startsWith('- **/image-convert/**'))!;
    const qrInventory = report.split('\n').find(line => line.startsWith('- **/qr-code-reader/**'))!;
    expect(qrInventory).toContain(qrWasm);
    expect(qrInventory).toContain('_astro/qr-code-worker.js');
    expect(imageInventory).not.toContain(qrWasm);
    expect(imageInventory).not.toContain('_astro/qr-code-worker.js');
    expect(report).toContain('### bank-pdf-to-excel'); expect(report).toContain('### image-convert');
    expect(report).toContain('After successful parse; before ready preview');
    expect(report).toContain('_astro/exceljs.js');
  } finally { await rm(dist, { recursive: true, force: true }); }
});

it('counts one responsive image and font, including the PNG fallback without double-counting preloads', () => {
  const html = `<link rel="preload" as="font" href="/heading.woff2">
    <link rel="preload" as="image" type="image/webp" href="/small.webp" imagesrcset="/small.webp 1x, /large.webp 2x">
    <meta property="og:image" content="/social.jpg">
    <section class="first-screen"><picture><source type="image/webp" srcset="/small.webp 1x, /large.webp 2x">
    <img src="/small.png" srcset="/small.png 1x, /large.png 2x"></picture></section>
    <img loading="lazy" src="/later.png">`;
  expect([...htmlMediaAssets(html, '/', 1, 'webp')].sort()).toEqual(['heading.woff2', 'small.webp']);
  expect([...htmlMediaAssets(html, '/', 2, 'webp')].sort()).toEqual(['heading.woff2', 'large.webp']);
  expect([...htmlMediaAssets(html, '/', 1, 'png')].sort()).toEqual(['heading.woff2', 'small.png']);
  expect([...htmlMediaAssets(html, '/', 2, 'png')].sort()).toEqual(['heading.woff2', 'large.png']);
  expect(() => htmlMediaAssets(html.replace('/small.webp 1x', '/small.webp 256w'), '/', 1, 'webp')).toThrow('Unmodelled responsive');
});

it('includes an SVG image once even when repeated by scene layers and breakpoints', () => {
  const html = '<section class="first-screen"><svg><image href="/assets/part.png"/><image href="/assets/part.png"/></svg></section>';
  expect([...htmlMediaAssets(html, '/', 1, 'webp')]).toEqual(['assets/part.png']);
});

it('selects matching phone and desktop codecs and deduplicates the responsive preload', () => {
  const html = `<link rel="preload" as="image" type="image/avif" media="(max-width: 640px)" href="/phone.avif" imagesrcset="/phone.avif 1x, /phone-2.avif 2x">
    <link rel="preload" as="image" type="image/avif" media="(min-width: 641px)" href="/desktop.avif" imagesrcset="/desktop.avif 1x, /desktop-2.avif 2x">
    <section class="first-screen"><picture>
    <source type="image/avif" media="(max-width: 640px)" srcset="/phone.avif 1x, /phone-2.avif 2x">
    <source type="image/webp" media="(max-width: 640px)" srcset="/phone.webp 1x, /phone-2.webp 2x">
    <source type="image/png" media="(max-width: 640px)" srcset="/phone.png 1x, /phone-2.png 2x">
    <source type="image/avif" srcset="/desktop.avif 1x, /desktop-2.avif 2x">
    <source type="image/webp" srcset="/desktop.webp 1x, /desktop-2.webp 2x">
    <img src="/desktop.png" srcset="/desktop.png 1x, /desktop-2.png 2x"></picture></section>`;
  for (const width of [360,375,414,1280]) for (const format of ['avif','webp','png'] as const) for (const density of [1,2] as const) {
    expect([...htmlMediaAssets(html,'/',density,format,width)]).toEqual([`${width < 641 ? 'phone' : 'desktop'}${density === 2 ? '-2' : ''}.${format}`]);
  }
  expect(()=>htmlMediaAssets(html.replace('(max-width: 640px)', '(orientation: portrait)'),'/',1,'avif')).toThrow('Unmodelled media condition');
});
