import { createHash } from 'node:crypto';
import { readFile, rm, writeFile } from 'node:fs/promises';
import { relative, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { build } from 'esbuild';
import { JSDOM } from 'jsdom';
import { toolRoutes } from '../apps/web/src/catalog.ts';
import { guideTool } from '../apps/web/src/guides/discovery.ts';
import { locales, localePath, translations } from '../apps/web/src/i18n.ts';
import { site } from '../apps/web/src/site.config.ts';
import { readAssetGraph, walk } from './report-size.ts';

const origin = 'https://offline-build.invalid';
const siteOrigin = new URL(site.url).origin;
// Modules that pick one tool's workspace and worker by id (dynamic imports of other tools are not this route's files).
const registryModules = ['apps/web/src/registry.ts', 'apps/web/src/tool-runtimes.ts'];
const homeModule = 'apps/web/src/components/HomeDropzone.tsx';
const homeWorkspace = 'apps/web/src/components/HomeWorkspace.tsx';
const engineModule = /\/src\/(?:engine|workers)\//;
const workspaceModule = /^packages\/tools\/([^/]+)\/src\/ui\/Workspace\.tsx$/;
const workerModule = /^packages\/tools\/([^/]+)\/src\/engine\/index\.ts$/;

function localPath(url, base) {
  if (!url || url.startsWith('#')) return null;
  const parsed = new URL(url, origin + base);
  return parsed.origin === origin || parsed.origin === siteOrigin ? decodeURIComponent(parsed.pathname.slice(1)) : null;
}

function cssAssets(css, base) {
  return [...css.matchAll(/url\(\s*["']?([^"')]+)["']?\s*\)|@import\s*["']([^"']+)["']/gi)]
    .map(match => localPath((match[1] ?? match[2]).trim(), base)).filter(Boolean);
}

function pageAssets(html, route) {
  const { window } = new JSDOM(html);
  try {
    const files = new Set();
    const add = url => {
      const file = localPath(url, route);
      if (file) files.add(file);
    };
    const srcset = attr => {
      for (const match of (attr ?? '').matchAll(/(?:^|,\s*)(\S+?)(?:\s+[\d.]+[wx])?(?=\s*(?:,|$))/g)) add(match[1]);
    };
    for (const element of window.document.querySelectorAll('script[src], img[src], source[src], audio[src], video[src], track[src], iframe[src], input[type=image][src]'))
      add(element.getAttribute('src'));
    for (const script of window.document.querySelectorAll('script[type=module]:not([src])'))
      for (const match of script.textContent.matchAll(/\b(?:from\s*|import\s*\(?\s*)["']([^"']+)["']/g)) add(match[1]);
    for (const element of window.document.querySelectorAll('img[srcset], source[srcset]')) srcset(element.getAttribute('srcset'));
    for (const element of window.document.querySelectorAll('link[href]')) {
      const rel = element.getAttribute('rel');
      if (!['stylesheet', 'modulepreload', 'preload', 'prefetch', 'icon', 'apple-touch-icon', 'manifest'].includes(rel)) continue;
      add(element.getAttribute('href'));
      srcset(element.getAttribute('imagesrcset'));
    }
    for (const island of window.document.querySelectorAll('astro-island[component-url]')) {
      add(island.getAttribute('component-url'));
      add(island.getAttribute('renderer-url'));
    }
    for (const element of window.document.querySelectorAll('svg image, svg use, video[poster], object[data], embed[src]'))
      add(element.getAttribute('href') ?? element.getAttribute('xlink:href') ?? element.getAttribute('poster') ?? element.getAttribute('data') ?? element.getAttribute('src'));
    for (const element of window.document.querySelectorAll('style, [style]'))
      for (const file of cssAssets(element.getAttribute('style') ?? element.textContent, route)) files.add(file);
    return files;
  } finally {
    window.close();
  }
}

// Registry edges include every tool, even though runtime dispatch loads only the
// currently selected workspace and worker. Locale copy is also loaded by tool id.
function dispatchOwners(graph, ids) {
  const owners = new Map();
  for (const node of graph.values()) {
    const workspace = node.modules.map(module => workspaceModule.exec(module)?.[1]).find(Boolean);
    const worker = node.modules.some(module => module.startsWith('apps/web/src/workers/'))
      && node.modules.map(module => workerModule.exec(module)?.[1]).find(Boolean);
    const localeCopy = [...ids].find(id => node.file.startsWith(`_astro/${id}.`) && node.modules.length === 0);
    const id = workspace || worker || localeCopy;
    if (id) owners.set(node.file, id);
  }
  return owners;
}

function dependencyWalker(graph, owners) {
  return function visit(roots, id, route, allowed) {
    const seen = new Set();
    const follow = (file, from) => {
      if (seen.has(file)) return;
      const owner = owners.get(file);
      if (owner && owner !== id || allowed && !allowed.has(file)) {
        throw new Error(`Offline build: ${route} reaches ${file} from ${from}, outside the shell and its own group`);
      }
      seen.add(file);
      const node = graph.get(file);
      if (!node) return;
      const dispatch = node.modules.some(module => registryModules.includes(module));
      for (const edge of [...node.imports, ...node.css]) follow(edge, file);
      for (const edge of [...node.dynamicImports, ...node.assets]) {
        if (dispatch && owners.has(edge) && owners.get(edge) !== id) continue; // Explicit selection of a different tool.
        if (!id && node.modules.includes(homeModule) && graph.get(edge)?.modules.includes(homeWorkspace)) continue;
        follow(edge, file);
      }
    };
    for (const root of roots) follow(root, route);
    return seen;
  };
}

export function assertRouteAssets({ route, id, roots, graph, owners, shell, group }) {
  dependencyWalker(graph, owners)(roots, id, route, new Set([...shell, ...group]));
}

function htmlRoute(file) {
  return file === 'index.html' ? '/' : file.endsWith('/index.html') ? `/${file.slice(0, -10)}` : null;
}

export async function buildOffline({ dist = resolve('dist'), kill = process.env.OFFLINE_KILL === '1' } = {}) {
  dist = resolve(dist);
  await Promise.all(['sw.js', 'build-version.txt'].map(file => rm(resolve(dist, file), { force: true })));
  const built = await walk(dist);
  const files = new Set(built.map(file => relative(dist, file)));
  const graph = await readAssetGraph(built);
  const ids = new Set(toolRoutes.map(({ manifest }) => manifest.id));
  const owners = dispatchOwners(graph, ids);
  const visit = dependencyWalker(graph, owners);
  const htmlFiles = [...files].filter(file => file.endsWith('.html')).sort();
  const html = new Map();
  const toolPages = new Map(toolRoutes.map(({ slug, manifest }) => [`/${slug}/`, manifest]));
  for (const locale of locales) {
    for (const guide of translations(locale).guides) {
      toolPages.set(localePath(locale, `/guides/${guide.slug}/`), guideTool(guide.tool, toolRoutes, locale).manifest);
    }
  }

  async function read(file) {
    if (!files.has(file)) throw new Error(`Offline build: listed file missing from dist: /${file}`);
    return readFile(resolve(dist, file));
  }

  // The Rollup report tracks module edges and known raw URLs. Include other
  // emitted Vite URL assets and URLs referenced by CSS as well.
  for (const node of graph.values()) {
    // Astro can inline an entry after Rollup reports it. Reachable paths are
    // still validated below against the files Astro actually published.
    if (!files.has(node.file)) continue;
    const source = (await read(node.file)).toString();
    const assets = [...source.matchAll(/["'`](\/_astro\/[^"'\`\s?#]+\.[\w-]+)(?:[?#][^"'\`\s]*)?["'`]/g)]
      .map(match => localPath(match[1], '/'));
    for (const match of source.matchAll(/\bfetch\(\s*["']([^"']+)["']/g)) assets.push(localPath(match[1], `/${node.file}`));
    for (const match of source.matchAll(/\bnew URL\(\s*["']([^"']+)["']\s*,\s*import\.meta\.url\s*\)/g)) assets.push(localPath(match[1], `/${node.file}`));
    node.assets = [...new Set([...node.assets, ...assets.filter(file => file && file !== node.file)])];
  }
  for (const file of files) {
    if (!file.endsWith('.css')) continue;
    const css = (await read(file)).toString();
    graph.set(file, { file, imports: [], dynamicImports: [], css: cssAssets(css, `/${file}`), assets: [], modules: [] });
  }

  const shellPages = new Map(locales.flatMap(locale => [
    [localePath(locale, '/'), locale === 'en' ? 'index.html' : `${locale}/index.html`],
    [localePath(locale, '/offline/'), `${locale === 'en' ? '' : `${locale}/`}offline/index.html`],
  ]));
  const fallbacks = Object.fromEntries(locales.map(locale => [locale, localePath(locale, '/offline/')]));
  const webmanifest = JSON.parse((await read('site.webmanifest')).toString());
  const shell = new Set(['site.webmanifest', ...webmanifest.icons.map(icon => localPath(icon.src, '/site.webmanifest'))]);
  for (const [route, file] of shellPages) {
    const roots = pageAssets((await read(file)).toString(), route);
    for (const asset of visit(roots, null, route)) {
      if (graph.get(asset)?.modules.some(module => engineModule.test(module))) {
        throw new Error(`Offline build: tool engine is reachable from shell page ${route}: ${asset}`);
      }
      shell.add(asset);
    }
  }

  const groupFiles = new Map([...ids].map(id => [id, new Set()]));
  const pageFiles = new Map();
  const routes = [];
  const pages = Object.fromEntries([...shellPages.keys()].map(route => [route, null]));
  for (const file of htmlFiles) {
    const bytes = await read(file);
    html.set(file, bytes);
    const route = htmlRoute(file);
    if (!route || shellPages.has(route)) continue;
    const manifest = toolPages.get(route);
    const roots = pageAssets(bytes.toString(), route);
    if (!manifest) {
      pages[route] = null;
      const assets = [...visit(roots, null, route)].filter(file => !shell.has(file));
      if (assets.length) pageFiles.set(route, assets);
      continue;
    }
    const id = manifest.id;
    pages[route] = id;
    routes.push({ route, id, roots });
    const group = groupFiles.get(id);
    for (const asset of visit(roots, id, route)) if (!shell.has(asset)) group.add(asset);
    for (const url of [...manifest.samples.map(sample => sample.file), ...manifest.assets.map(asset => asset.url)]) {
      const asset = localPath(url, route);
      // Manifest URLs are local, including those used as worker resources.
      if (!asset) throw new Error(`Offline build: tool ${id} has a non-local asset: ${url}`);
      if (!shell.has(asset)) group.add(asset);
    }
  }
  for (const [route] of toolPages) if (!(route in pages)) throw new Error(`Offline build: listed tool page missing from dist: ${route}index.html`);
  for (const route of routes) assertRouteAssets({ ...route, graph, owners, shell, group: groupFiles.get(route.id) });

  const listed = new Set([...shell, ...[...groupFiles.values()].flatMap(group => [...group]), ...[...pageFiles.values()].flat(), ...htmlFiles]);
  const hash = createHash('sha256');
  const sizes = new Map();
  for (const file of [...listed].sort()) {
    const bytes = html.get(file) ?? await read(file);
    sizes.set(file, bytes.length);
    hash.update(JSON.stringify([file, bytes.length])).update(bytes);
  }
  const version = hash.digest('hex');
  const runtime = {
    version, fallbacks, pages, pageFiles: Object.fromEntries([...pageFiles].map(([path, files]) => [path, files.map(file => `/${file}`)])),
    shell: [...shell].map(file => `/${file}`).concat([...shellPages.keys()]).sort(),
    groups: Object.fromEntries([...groupFiles].map(([id, group]) => [id, Object.fromEntries([...group].sort().map(file => [`/${file}`, sizes.get(file)]))])),
  };
  const { outputFiles } = await build({
    entryPoints: [fileURLToPath(new URL('../apps/web/src/offline/sw.mjs', import.meta.url))],
    bundle: true, format: 'iife', platform: 'browser', target: 'es2022', minify: true, write: false,
    define: { OFFLINE_BUILD: JSON.stringify(runtime), OFFLINE_KILL: JSON.stringify(kill) },
  });
  await writeFile(resolve(dist, 'sw.js'), outputFiles[0].contents);
  await writeFile(resolve(dist, 'build-version.txt'), version + '\n');
  console.log(`Offline build ${version.slice(0, 12)}: ${runtime.shell.length} shell files, ${groupFiles.size} tool groups${kill ? ' (kill worker)' : ''}`);
  return runtime;
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) await buildOffline();
