import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { runInNewContext } from 'node:vm';
import { build } from 'esbuild';
import { describe, expect, it, vi } from 'vitest';
import { toolRoutes } from '../apps/web/src/catalog.ts';
import { locales, localePath, translations } from '../apps/web/src/i18n.ts';
import { acceptsRequest, cacheName, canonicalPath, groupBudget, installPlan, lruEvictions, oldCaches } from '../apps/web/src/offline/cache.mjs';
import { assertRouteAssets, buildOffline } from '../scripts/build-offline.mjs';

const version = 'a'.repeat(64);
const previous = cacheName('b'.repeat(64));
const waiting = cacheName('c'.repeat(64));
const origin = 'https://tools.example';
const buildData = {
  version, shell: ['/', '/offline/', '/es/offline/', '/_astro/layout-aBcD0001.js'],
  pages: { '/': null, '/offline/': null, '/es/offline/': null, '/bank/': 'bank', '/bank-preset/': 'bank', '/pdf/': 'pdf' },
  fallbacks: { en: '/offline/', es: '/es/offline/' },
  pageFiles: {},
  groups: { bank: { '/_astro/bank-aBcD0002.js': 20, '/sample.pdf': 5 }, pdf: { '/_astro/pdf-aBcD0003.js': 30 } },
};

describe('offline cache rules', () => {
  it('uses build-specific cache names and only deletes app-owned older caches', () => {
    expect(cacheName(version)).toBe('zipzap-offline-' + version);
    expect(oldCaches(['other-app', cacheName(version), previous, 'zipzap-offline-other'], version)).toEqual([previous]);
  });

  it('normalizes paths and excludes telemetry, Range requests and other origins', () => {
    expect(canonicalPath(origin + '/bank?next=2#section')).toBe('/bank/');
    expect(acceptsRequest(new Request(origin + '/bank'), origin)).toBe(true);
    for (const request of [
      new Request(origin + '/t?source=home'),
      new Request(origin + '/', { method: 'POST' }),
      new Request(origin + '/sample.pdf', { headers: { Range: 'bytes=0-8' } }),
      new Request('https://other.example/'),
    ]) expect(acceptsRequest(request, origin)).toBe(false);
  });

  it('restores only complete groups and already visited HTML, copying unchanged hashed files', () => {
    const plan = installPlan(buildData, {
      complete: ['bank', 'removed'], pages: ['/bank/', '/pdf/', '/removed/'],
      hashed: new Set(['/_astro/layout-aBcD0001.js', '/_astro/bank-aBcD0002.js', '/_astro/pdf-aBcD0003.js', '/sample.pdf']),
    });
    expect(plan.groups).toEqual(['bank']);
    expect(plan.paths.filter(item => item.copy).map(item => item.path)).toEqual(['/_astro/layout-aBcD0001.js', '/_astro/bank-aBcD0002.js']);
    expect(plan.paths.filter(item => !item.copy).map(item => item.path)).toEqual(['/', '/offline/', '/es/offline/', '/sample.pdf', '/bank/']);
  });

  it('evicts the oldest groups until their unique bytes are within the budget', () => {
    const groups = {
      oldest: { '/old': 90_000_000, '/shared': 10_000_000 },
      newer: { '/newer': 40_000_000, '/shared': 10_000_000 },
      incoming: { '/incoming': 130_000_000, '/shared': 10_000_000 },
    };
    expect(groupBudget).toBe(200_000_000);
    expect(lruEvictions(groups, new Map([['newer', 5], ['oldest', 3]]), 'incoming')).toEqual(['oldest']);
  });
});

async function worker({ kill = false } = {}) {
  const { outputFiles } = await build({
    entryPoints: ['apps/web/src/offline/sw.mjs'], bundle: true, write: false, format: 'iife',
    define: { OFFLINE_BUILD: JSON.stringify(buildData), OFFLINE_KILL: JSON.stringify(kill) },
  });
  const stored = new Map();
  const handlers = new Map();
  const faults = new Set();
  const caches = {
    keys: async () => [...stored.keys()],
    open: async name => {
      if (!stored.has(name)) stored.set(name, new Map());
      const entries = stored.get(name);
      return {
        keys: async () => [...entries.keys()].map(url => new Request(url)),
        match: async url => entries.get(url)?.clone(),
        put: async (url, value) => {
          if (faults.has(url)) throw new DOMException('Storage limit', 'QuotaExceededError');
          entries.set(url, value);
        },
        delete: async url => entries.delete(url),
      };
    },
    match: async (url, { cacheName }) => stored.get(cacheName)?.get(url)?.clone(),
    delete: async key => stored.delete(key),
  };
  const response = (body, stamp = version) => new Response(body, { headers: { 'X-Zipzap-Build': stamp } });
  const fetch = vi.fn(async request => response(new URL(request.url ?? request).pathname));
  const claim = vi.fn(async () => {});
  const enable = vi.fn(async () => {});
  const unregister = vi.fn(async () => true);
  const estimate = vi.fn(async () => ({ usage: 0, quota: 10 ** 9 }));
  const clients = [];
  runInNewContext(outputFiles[0].text, {
    Request, Response, Headers, URL, caches, fetch,
    self: {
      location: new URL(origin + '/sw.js'), navigator: { storage: { estimate } },
      registration: { navigationPreload: { enable }, unregister },
      clients: { matchAll: async () => clients, claim },
      addEventListener: (type, handler) => handlers.set(type, handler),
    },
  });
  async function dispatch(type, props = {}) {
    const waits = [];
    let found;
    handlers.get(type)({ ...props, waitUntil: promise => waits.push(promise), respondWith: result => { found = result; } });
    await Promise.all(waits);
    return await found;
  }
  async function navigate(path, preloadResponse) {
    return dispatch('fetch', { request: { url: origin + path, mode: 'navigate', method: 'GET', headers: new Headers() },
      preloadResponse: Promise.resolve(preloadResponse) });
  }
  return { caches, stored, faults, dispatch, navigate, response, fetch, claim, clients, enable, estimate, unregister };
}

describe('offline worker lifecycle', () => {
  it('returns a different build unmodified and keeps the cached version isolated', async () => {
    const sw = await worker();
    await sw.dispatch('install');
    const online = sw.response('new deploy', 'b'.repeat(64));
    expect(await sw.navigate('/bank/?format=csv', online)).toBe(online);
    expect(sw.stored.get(cacheName(version)).has(origin + '/bank/')).toBe(false);
  });

  it('stores a redirected page as a plain 200 and ignores navigation queries offline', async () => {
    const sw = await worker();
    await sw.dispatch('install');
    const online = sw.response('bank page');
    Object.defineProperties(online, {
      url: { value: origin + '/bank/?a=1' },
      redirected: { value: true },
    });
    expect(await sw.navigate('/bank?a=1', online)).toBe(online);
    sw.fetch.mockRejectedValue(new TypeError('Offline'));
    const stored = sw.stored.get(cacheName(version)).get(origin + '/bank/');
    expect(stored.status).toBe(200);
    expect(stored.redirected).toBe(false);
    expect(stored.url).toBe('');
    expect(sw.stored.get(cacheName(version)).has(origin + '/bank?a=1')).toBe(false);
    expect(await (await sw.navigate('/bank/?a=2')).text()).toBe('bank page');
    expect(await (await sw.navigate('/es/never-opened/')).text()).toBe('/es/offline/');
  });

  it('copies the installed assets from older caches and only removes those caches on activate', async () => {
    const sw = await worker();
    const old = await sw.caches.open(previous);
    for (const path of ['/.offline/active', '/.offline/groups/bank', '/bank/', '/pdf/', '/_astro/layout-aBcD0001.js', '/_astro/bank-aBcD0002.js']) {
      await old.put(origin + path, sw.response(path, 'b'.repeat(64)));
    }
    await sw.caches.open(waiting);
    await sw.caches.open('unrelated');
    await sw.dispatch('install');
    expect(await sw.caches.keys()).toContain(previous);
    const downloaded = sw.fetch.mock.calls.map(([url]) => new URL(url).pathname);
    expect(downloaded).toContain('/bank/');
    expect(downloaded).not.toContain('/pdf/');
    expect(downloaded).not.toContain('/_astro/layout-aBcD0001.js');
    expect(downloaded).not.toContain('/_astro/bank-aBcD0002.js');
    await sw.dispatch('activate');
    expect(await sw.caches.keys()).toEqual(['unrelated', cacheName(version)]);
    expect(sw.enable).toHaveBeenCalledOnce();
    expect(sw.claim).toHaveBeenCalledOnce();
  });

  it('rejects installation on failure and leaves the prior cache usable', async () => {
    const sw = await worker();
    const old = await sw.caches.open(previous);
    await old.put(origin + '/.offline/active', sw.response(''));
    sw.faults.add(origin + '/offline/');
    await expect(sw.dispatch('install')).rejects.toHaveProperty('name', 'QuotaExceededError');
    expect(await sw.caches.keys()).toEqual([previous]);
    expect(await old.match(origin + '/.offline/active')).toBeDefined();
  });

  it('keeps a tool page online and clears partial files when a group write exceeds quota', async () => {
    const sw = await worker();
    await sw.dispatch('install');
    sw.faults.add(origin + '/sample.pdf');
    sw.clients.push({ url: origin + '/bank/' });
    await sw.dispatch('activate');
    expect(sw.estimate).toHaveBeenCalled();
    const persisted = sw.stored.get(cacheName(version));
    expect(persisted.has(origin + '/.offline/groups/bank')).toBe(false);
    expect(persisted.has(origin + '/bank/')).toBe(false);
    expect(persisted.has(origin + '/_astro/bank-aBcD0002.js')).toBe(false);
    expect(await (await sw.navigate('/bank/')).text()).toBe('/bank/');
    sw.faults.clear();
    const postMessage = vi.fn();
    await sw.dispatch('message', { source: { url: origin + '/bank/', postMessage }, data: { type: 'offline:prepare', path: '/bank/' } });
    expect(postMessage).toHaveBeenCalledWith({ type: 'offline:ready', path: '/bank/' });
    expect([...persisted.keys()].at(-1)).toBe(origin + '/.offline/groups/bank');
  });

  it('deletes only offline caches and unregisters via the kill worker', async () => {
    const sw = await worker({ kill: true });
    await sw.caches.open(previous);
    await sw.caches.open(cacheName(version));
    await sw.caches.open('unrelated');
    await sw.dispatch('activate');
    expect(await sw.caches.keys()).toEqual(['unrelated']);
    expect(sw.unregister).toHaveBeenCalledOnce();
  });
});

function graphNode(file, fields = {}) {
  return { file, imports: [], dynamicImports: [], assets: [], css: [], modules: [], ...fields };
}

it('audits reachability against the declared shell and tool files', () => {
  const graph = new Map([['entry.js', graphNode('entry.js', { imports: ['unlisted.js'] })]]);
  expect(() => assertRouteAssets({ route: '/bank/', id: 'bank', roots: ['entry.js'], graph, owners: new Map(), shell: [], group: ['entry.js'] }))
    .toThrow(/\/bank\/ reaches unlisted\.js .*outside the shell and its own group/);
});

it('rejects doctored emitted graphs with an out-of-group edge or a missing file', { timeout: 30000 }, async () => {
  const tempRoot = resolve('node_modules/.cache');
  await mkdir(tempRoot, { recursive: true });
  const dist = await mkdtemp(join(tempRoot, 'offline-graph-'));
  async function file(path, text) {
    await mkdir(dirname(join(dist, path)), { recursive: true });
    await writeFile(join(dist, path), text);
  }
  try {
    const manifests = new Map(toolRoutes.map(({ manifest }) => [manifest.id, manifest]));
    const entries = [...manifests.keys()].map(id => [id, `_astro/${id}-workspace.js`]);
    const gateway = graphNode('_astro/loader.js', {
      dynamicImports: entries.map(([, path]) => path), modules: ['apps/web/src/registry.ts'],
    });
    const graph = [gateway, ...entries.map(([id, path]) => graphNode(path, { modules: [`packages/tools/${id}/src/ui/Workspace.tsx`] }))];
    const toolPage = '<script src="/_astro/loader.js"></script>';
    await Promise.all([
      file('site.webmanifest', '{"icons":[]}'),
      ...graph.map(node => file(node.file, '// Simulated Vite output')),
      ...toolRoutes.map(({ slug }) => file(`${slug}/index.html`, toolPage)),
      ...locales.flatMap(locale => [
        file(localePath(locale, '/index.html').slice(1), '<h1>Home</h1>'),
        file(localePath(locale, '/offline/index.html').slice(1), '<h1>Offline</h1>'),
        ...translations(locale).guides.map(guide => file(localePath(locale, `/guides/${guide.slug}/index.html`).slice(1), toolPage)),
      ]),
      ...[...manifests.values()].flatMap(manifest => [...manifest.samples.map(sample => sample.file), ...manifest.assets.map(asset => asset.url)]
        .map(url => file(url.slice(1), 'Static file'))),
    ]);
    const graphFile = '_astro/asset-graph-client.json';
    await file(graphFile, JSON.stringify(graph));
    const compiled = await buildOffline({ dist, kill: false });
    expect(compiled.groups[entries[0][0]]).toHaveProperty('/' + entries[0][1]);
    expect((await readFile(join(dist, 'build-version.txt'), 'utf8')).trim()).toBe(compiled.version);
    graph[1].imports = [entries[1][1]];
    await file(graphFile, JSON.stringify(graph));
    await expect(buildOffline({ dist })).rejects.toThrow(/outside the shell and its own group/);
    graph[1].imports = ['_astro/missing.css'];
    await file(graphFile, JSON.stringify(graph));
    await expect(buildOffline({ dist })).rejects.toThrow('listed file missing from dist: /_astro/missing.css');
    await expect(readFile(join(dist, 'sw.js'))).rejects.toHaveProperty('code', 'ENOENT');
  } finally {
    await rm(dist, { recursive: true, force: true });
  }
});
