import { readFile, readdir, mkdir, writeFile } from 'node:fs/promises';
import { relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
import { gzipSync } from 'node:zlib';
import { registry } from '../apps/web/src/registry.js';
import { toolRoutes } from '../apps/web/src/catalog.js';

// Reuse the installed dev-only HTML parser without another type dependency.
const { JSDOM } = createRequire(import.meta.url)('jsdom') as {
  JSDOM: new (html: string) => { window: { document: Document; close(): void } };
};

export interface AssetNode {
  file: string;
  imports: string[];
  dynamicImports: string[];
  css: string[];
  assets: string[];
  modules: string[];
}
type Bytes = { raw: number; gzip: number };

/** Static edges only. Dynamic imports run only when an explicit startup root
 * (an Astro hydration island or the selected tool workspace) asks for them. */
export function staticAssets(roots: Iterable<string>, graph: ReadonlyMap<string, AssetNode>, warmWorkerAssets = false, deferredAssets: ReadonlySet<string> = new Set()): Set<string> {
  const files = new Set<string>();
  function visit(file: string) {
    if (files.has(file) || deferredAssets.has(file)) return;
    files.add(file);
    const node = graph.get(file);
    if (!node) return; // Raw ?url assets, such as ExcelJS, have no module graph.
    for (const dependency of [...node.imports, ...node.css, ...(warmWorkerAssets ? node.assets : [])]) visit(dependency);
  }
  for (const root of roots) visit(root);
  return files;
}

/** No script execution or resource loading: inspect only the emitted HTML. */
export function htmlAssets(html: string, route: string): Set<string> {
  const dom = new JSDOM(html), files = new Set<string>();
  const add = (url: string | null) => {
    if (!url) return;
    const parsed = new URL(url, `https://size.invalid${route}`);
    if (parsed.origin !== 'https://size.invalid') throw new Error(`External startup asset requires separate measurement: ${url}`);
    files.add(decodeURIComponent(parsed.pathname.slice(1)));
  };
  const document = dom.window.document;
  for (const element of document.querySelectorAll('script[src]')) add(element.getAttribute('src'));
  for (const element of document.querySelectorAll('link[href]')) {
    const rel = element.getAttribute('rel'), as = element.getAttribute('as');
    if (rel === 'stylesheet' || rel === 'modulepreload' || rel === 'preload' && (as === 'script' || as === 'style')) add(element.getAttribute('href'));
  }
  for (const island of document.querySelectorAll('astro-island[component-url]')) {
    // All current islands use client:load. Refuse to guess for new directives.
    if (island.getAttribute('client') !== 'load') throw new Error(`Unmodelled hydration timing on ${route}`);
    add(island.getAttribute('component-url')); add(island.getAttribute('renderer-url'));
  }
  dom.window.close();
  return files;
}

/** Model the server-rendered first screen without fetching or running scripts.
 * Pictures use density descriptors with phone/desktop art direction. Refuse
 * to guess for width descriptors or unsupported media conditions. */
export function htmlMediaAssets(html: string, route: string, density: 1 | 2, format: 'avif' | 'webp' | 'png', viewport = 1280): Set<string> {
  const dom = new JSDOM(html), files = new Set<string>();
  const add = (url: string | null) => {
    if (!url) return;
    const parsed = new URL(url, `https://size.invalid${route}`);
    if (parsed.origin !== 'https://size.invalid') throw new Error(`External first-screen media requires separate measurement: ${url}`);
    files.add(decodeURIComponent(parsed.pathname.slice(1)));
  };
  const select = (srcset: string | null, fallback: string | null) => {
    if (!srcset) return fallback;
    const candidates = srcset.split(',').map(candidate => {
      const match = candidate.trim().match(/^(\S+)\s+([12])x$/);
      if (!match) throw new Error(`Unmodelled responsive media: ${candidate}`);
      return { url: match[1]!, density: Number(match[2]) };
    }).sort((a, b) => a.density - b.density);
    return (candidates.find(candidate => candidate.density >= density) ?? candidates.at(-1))!.url;
  };
  try {
    const document = dom.window.document;
    for (const link of document.querySelectorAll('link[rel=preload][as=font]')) add(link.getAttribute('href'));
    const matches = (media: string | null) => {
      if (!media) return true;
      const condition = media.replace(/\s/g, '');
      if (condition === '(max-width:640px)') return viewport <= 640;
      if (condition === '(min-width:641px)') return viewport >= 641;
      throw new Error(`Unmodelled media condition: ${media}`);
    };
    const supported = format === 'avif' ? ['image/avif','image/webp','image/png'] : format === 'webp' ? ['image/webp','image/png'] : ['image/png'];
    for (const link of document.querySelectorAll('link[rel=preload][as=image]')) {
      if (!matches(link.getAttribute('media')) || !supported.includes(link.getAttribute('type') ?? '')) continue;
      add(select(link.getAttribute('imagesrcset'), link.getAttribute('href')));
    }
    for (const img of document.querySelectorAll('img:not([loading=lazy])')) {
      if (!img.closest('.first-screen, .about-page')) continue;
      const picture = img.closest('picture');
      const sources = [...picture?.querySelectorAll('source') ?? []];
      const source = sources.find(source => matches(source.getAttribute('media')) && supported.includes(source.getAttribute('type') ?? ''));
      add(select(source?.getAttribute('srcset') ?? img.getAttribute('srcset'), img.getAttribute('src')));
    }
    for (const image of document.querySelectorAll('.first-screen svg image[href]')) add(image.getAttribute('href'));
    return files;
  } finally { dom.window.close(); }
}

export async function walk(directory: string): Promise<string[]> {
  const entries = await readdir(directory, { withFileTypes: true });
  return (await Promise.all(entries.map(entry => entry.isDirectory() ? walk(resolve(directory, entry.name)) : [resolve(directory, entry.name)]))).flat();
}

export async function readAssetGraph(built: string[]): Promise<Map<string, AssetNode>> {
  const graphFiles = built.filter(file => /asset-graph-.*\.json$/.test(file));
  if (!graphFiles.length) throw new Error('Missing asset graph; run npm run build before npm run report:size.');
  const graph = new Map<string, AssetNode>();
  for (const file of graphFiles) for (const node of JSON.parse(await readFile(file, 'utf8')) as AssetNode[]) graph.set(node.file, node);
  return graph;
}

export async function reportSize(dist = resolve('dist')): Promise<string> {
  const built = await walk(dist);
  const graph = await readAssetGraph(built);
  // Older builds deferred the bank worker's ExcelJS asset until after parsing.
  const bankWorkers = [...graph.values()].filter(node => node.modules.includes('apps/web/src/workers/bank.ts'));
  const deferredAssets = new Set([...staticAssets(bankWorkers.map(node => node.file), graph, true)]
    .filter(file => /(?:^|\/)exceljs[.-]/i.test(file)));
  const sizes = new Map<string, Bytes>();
  async function measure(file: string): Promise<Bytes> {
    if (!sizes.has(file)) {
      const path = resolve(dist, file);
      if (relative(dist, path).startsWith('..')) throw new Error(`Asset outside build: ${file}`);
      const bytes = await readFile(path);
      sizes.set(file, { raw: bytes.length, gzip: gzipSync(bytes, { level: 9 }).length });
    }
    return sizes.get(file)!;
  }
  async function total(files: Iterable<string>): Promise<Bytes> {
    const sum = { raw: 0, gzip: 0 };
    for (const file of new Set(files)) { const size = await measure(file); sum.raw += size.raw; sum.gzip += size.gzip; }
    return sum;
  }
  const findChunk = (module: string) => {
    const found = [...graph.values()].filter(node => node.modules.includes(module));
    if (found.length !== 1) throw new Error(`Expected one built entry for ${module}, found ${found.length}`);
    return found[0]!.file;
  };
  const tools = registry.map(({ manifest }) => {
    const workspace = findChunk(`packages/tools/${manifest.id}/src/ui/Workspace.tsx`);
    const worker = [...graph.values()].filter(node => node.modules.includes(`packages/tools/${manifest.id}/src/engine/index.ts`) && node.modules.some(module => module.startsWith('apps/web/src/workers/')));
    if (worker.length !== 1) throw new Error(`Expected one startup worker for ${manifest.id}`);
    const files = staticAssets([workspace], graph);
    for (const file of staticAssets([worker[0]!.file], graph, true, manifest.id === 'sheet-kit' ? new Set() : deferredAssets)) files.add(file);
    for(const asset of manifest.assets)files.add(asset.url.replace(/^\//,''));
    const flacEncoder = manifest.id === 'media-kit'
      ? worker[0]!.dynamicImports.find(file => /mediabunny-flac-encoder/.test(file))
      : undefined;
    return { id: manifest.id, workspace, worker: worker[0]!.file, files, flacEncoder };
  });
  const lines = [
    '# Size report', '',
    'Generated by `npm run report:size` from the current `dist/` build. Rebuild first with `npm run build`.', '',
    'Bytes are a cold-cache, successful startup inventory through hydration and workspace readiness, before any click, drop or file processing. Static imports, Astro client:load islands, the selected workspace, its workers and warmed JavaScript assets are included. Unselected tools and interaction-only dynamic imports are excluded. Each URL is counted once per route.', '',
    'HTML includes inline CSS, inline JavaScript and serialized island props. CSS and JavaScript columns count external resources, including worker JavaScript. Gzip is the sum of independently compressed responses using Node zlib level 9; it is not an observed hosting transfer size. The per-route table excludes fonts and images; the separate home first-screen table includes them. Sample PDFs, source maps, metadata reports, HTTP headers and third-party checkout traffic are excluded. No browser was run.', '',
    '## Before interaction, per route', '',
    '| Route | HTML raw | HTML gzip | CSS raw | CSS gzip | JS raw | JS gzip | Total raw | Total gzip |',
    '| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |',
  ];
  const inventories: { route: string; files: Set<string>; code: Bytes; html: string }[] = [];
  for (const path of built.filter(file => file.endsWith('.html')).sort()) {
    const file = relative(dist, path).replaceAll('\\', '/');
    const route = file === 'index.html' ? '/' : file.endsWith('/index.html') ? `/${file.slice(0, -10)}` : `/${file}`;
    const html = await readFile(path, 'utf8');
    const files = staticAssets(htmlAssets(html, route), graph);
    const entry = toolRoutes.find(entry => `/${entry.slug}/` === route);
    const tool = tools.find(tool => tool.id === entry?.manifest.id);
    if (tool) for (const asset of tool.files) files.add(asset);
    if (entry?.preset?.params.audioFormat === 'flac' && tool?.flacEncoder) {
      for (const asset of staticAssets([tool.flacEncoder], graph)) files.add(asset);
    }
    const htmlSize = await measure(file), css = await total([...files].filter(file => file.endsWith('.css'))), js = await total([...files].filter(file => /\.m?js$/.test(file)));
    inventories.push({ route, files, html, code: { raw: htmlSize.raw + css.raw + js.raw, gzip: htmlSize.gzip + css.gzip + js.gzip } });
    lines.push(`| ${route} | ${htmlSize.raw} | ${htmlSize.gzip} | ${css.raw} | ${css.gzip} | ${js.raw} | ${js.gzip} | ${htmlSize.raw + css.raw + js.raw} | ${htmlSize.gzip + css.gzip + js.gzip} |`);
  }
  const warmed = tools.map(tool=>({id:tool.id,files:[...tool.files].filter(file=>/\.(?:ttf|pfb|bcmap)$/.test(file))})).filter(tool=>tool.files.length);
  if(warmed.length) {
    lines.push('', '## PDF resources before interaction', '',
      'Selected PDF tools warm these local font and character-map files before enabling the box. They are additional to the HTML/CSS/JS table above, absent from home startup, and reused without requests during processing.', '',
      '| Tool | Files | Raw bytes | Gzip bytes |', '| --- | ---: | ---: | ---: |');
    for(const tool of warmed) {const size=await total(tool.files);lines.push(`| ${tool.id} | ${tool.files.length} | ${size.raw} | ${size.gzip} |`);}
  }
  const home = inventories.find(entry => entry.route === '/')!;
  lines.push('', '## Home first screen, including media', '',
    'Cold-cache HTML, CSS and JavaScript above, plus the preloaded heading font, one selected kitten head and both paws. The flat SVG box adds no image requests. Phone and desktop source sets match their displayed head size. Each file selects AVIF only when smaller, then the smaller WebP/palette PNG candidate. Preload and picture URLs are deduplicated. The home variable font contains its initial heading and bubble glyphs; other glyphs use the full Latin font after interaction. The About composition, unused fallback formats and the social image are not fetched. Favicons and app icons are excluded because selection and timing vary by browser.', '',
    'Estimated transfer adds the original binary media sizes (already compressed WOFF2, WebP or PNG) to gzip HTML/CSS/JS. These are build measurements, not a network trace.', '',
    '| Viewport | Image support | Density | Font bytes | Image bytes | Total raw | Estimated transfer |',
    '| ---: | --- | ---: | ---: | ---: | ---: | ---: |');
  const mediaInventories: string[] = [];
  for (const viewport of [375, 1280]) for (const format of ['avif', 'webp', 'png'] as const) for (const density of [1, 2] as const) {
    const files = htmlMediaAssets(home.html, '/', density, format, viewport);
    const font = await total([...files].filter(file => /\.woff2?$/.test(file)));
    const images = await total([...files].filter(file => !/\.woff2?$/.test(file)));
    lines.push(`| ${viewport} | ${format === 'avif' ? 'AVIF' : format === 'webp' ? 'WebP' : 'PNG fallback'} | ${density}× | ${font.raw} | ${images.raw} | ${home.code.raw + font.raw + images.raw} | ${home.code.gzip + font.raw + images.raw} |`);
    mediaInventories.push(`- **${viewport}px, ${format}, ${density}×**: ${[...files].sort().map(file => `\`${file}\``).join(', ')}`);
  }
  lines.push('', ...mediaInventories);
  const island = findChunk('apps/web/src/components/ToolIsland.tsx');
  const sheetFiles = tools.find(tool => tool.id === 'sheet-kit')?.files ?? [];
  const sheetWarmsExcel = [...sheetFiles].some(file => /(?:^|\/)exceljs[.-]/i.test(file));
  lines.push('', '## Lazy chunks per tool', '',
    'These files are deferred on the home page until a tool is selected. On a dedicated tool or preset route they load before interaction and are already counted above. Shared dependencies already present on home are omitted; the shared ToolIsland loader is included for each tool because either selection needs it.', '',
    sheetWarmsExcel
      ? 'The data kit warms its ExcelJS reader before enabling intake. Its startup inventory includes that asset.'
      : 'The data kit includes its XLSX reader in its startup worker.',
    deferredAssets.size ? 'This build loads ExcelJS after the first successful bank statement parse.' : 'The bank worker includes its XLSX writer in its startup bundle.', '');
  for (const tool of tools) {
    const files = new Set([...tool.files, ...staticAssets([island], graph)]);
    for (const file of home.files) files.delete(file);
    lines.push(`### ${tool.id}`, '', '| Chunk | Loaded when | Raw bytes | Gzip bytes |', '| --- | --- | ---: | ---: |');
    for (const file of [...files].sort()) {
      const size = await measure(file);
      const kind = file === tool.workspace ? 'Workspace hydration' : file === tool.worker ? 'Tool worker startup' : file === island ? 'Tool selection' : graph.has(file) && /pdf\.worker/.test(file) ? 'PDF worker startup' : 'Static dependency';
      lines.push(`| ${file} | ${kind} | ${size.raw} | ${size.gzip} |`);
    }
    const sum = await total(files);
    lines.push(`| **Total additional to home** | | **${sum.raw}** | **${sum.gzip}** |`, '');
  }
  const flacEncoder = tools.find(tool => tool.id === 'media-kit')?.flacEncoder;
  if (flacEncoder) {
    const size = await measure(flacEncoder);
    lines.push('## FLAC encoder', '',
      'WAV to FLAC preselects FLAC and warms the encoder at startup. Other media pages load the encoder when FLAC is selected.', '',
      '| Chunk | Raw bytes | Gzip bytes |', '| --- | ---: | ---: |',
      `| ${flacEncoder} | ${size.raw} | ${size.gzip} |`, '');
  }
  lines.push('## After the first successful bank statement parse', '', '| Chunk | Loaded when | Raw bytes | Gzip bytes |', '| --- | --- | ---: | ---: |');
  if (!deferredAssets.size) lines.push('| None | | 0 | 0 |');
  for (const file of [...deferredAssets].sort()) {
    const size = await measure(file);
    lines.push(`| ${file} | After successful parse; before ready preview | ${size.raw} | ${size.gzip} |`);
  }
  lines.push('', '## Route asset inventory', '', 'Lists the exact external CSS and JavaScript URLs behind the totals so changes can be audited.', '');
  for (const { route, files } of inventories) lines.push(`- **${route}**: ${[...files].sort().map(file => `\`${file}\``).join(', ')}`);
  return lines.join('\n') + '\n';
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const report = await reportSize();
  await mkdir('docs', { recursive: true });
  await writeFile('docs/size-report.md', report);
  process.stdout.write(report);
}
