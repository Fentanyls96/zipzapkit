import { acceptsRequest, cacheName, canonicalPath, groupBudget, groupBytes, installPlan, isAstroAsset, isHashedAsset, lruEvictions, oldCaches, pageForStorage, versionCaches } from './cache.mjs';

const { version, shell, groups, pages, pageFiles, fallbacks } = OFFLINE_BUILD;
const current = cacheName(version);
const origin = self.location.origin;
const absolute = path => new URL(path, origin).href;
const match = (cache, path) => cache.match(absolute(path), { ignoreVary: true });
const put = (cache, path, response) => cache.put(absolute(path), response);
const remove = (cache, path) => cache.delete(absolute(path), { ignoreVary: true });
const activeMarker = '/.offline/active';
const marker = id => `/.offline/groups/${id}`;
const groupPaths = id => Object.keys(groups[id]);
const pageKeys = async cache => (await cache.keys()).map(key => new URL(key.url).pathname);
const knownPage = path => Object.hasOwn(pages, path);
const matchesBuild = response => response.headers.get('X-Zipzap-Build') === version;
const ignore = () => {};
const shellPaths = new Set(shell);

async function markers(cache) {
  const complete = new Map();
  for (const id of Object.keys(groups)) {
    const response = await match(cache, marker(id));
    if (response) complete.set(id, Number(await response.text()) || 0);
  }
  return complete;
}

async function fromBuild(path) {
  const response = await fetch(absolute(path), { cache: 'reload' });
  if (!response.ok || !matchesBuild(response)) throw new Error(`Offline build ${version} could not fetch ${path}`);
  if (knownPage(path)) {
    const page = pageForStorage(response, version);
    if (!page) throw new Error(`Invalid offline page response for ${path}`);
    return page;
  }
  if (response.redirected) throw new Error(`Unexpected redirect for offline asset ${path}`);
  return response;
}

async function storeFiles(items, store) {
  // Wait for every in-flight write before rolling back a failed batch.
  for (let start = 0; start < items.length; start += 8) {
    const batch = await Promise.allSettled(items.slice(start, start + 8).map(store));
    const failure = batch.find(result => result.status === 'rejected');
    if (failure) throw failure.reason;
  }
}

async function storageAvailable() {
  const estimate = await self.navigator.storage?.estimate?.();
  return estimate?.quota == null || estimate.usage == null ? Infinity : estimate.quota - estimate.usage;
}

async function install() {
  const older = oldCaches(await caches.keys(), version).reverse();
  const cache = await caches.open(current);
  // A change to the worker alone can leave the assets and their version intact.
  if (await match(cache, activeMarker)) return;
  try {
    const sources = new Map();
    let previous;
    let complete = new Map();
    for (const name of older) {
      const source = await caches.open(name);
      const paths = await pageKeys(source);
      for (const path of paths) if (isHashedAsset(path) && !sources.has(path)) sources.set(path, source);
      if (!previous && paths.includes(activeMarker)) {
        complete = await markers(source);
        previous = { complete: [...complete.keys()], pages: paths.filter(knownPage) };
      }
    }
    const plan = installPlan(OFFLINE_BUILD, { ...(previous ?? { complete: [], pages: [] }), hashed: new Set(sources.keys()) });
    // Every previously complete group must be restored for this install to succeed.
    const bytes = groupBytes(groups, plan.groups);
    if (plan.groups.length && (bytes > groupBudget || bytes > await storageAvailable())) {
      throw new Error('Insufficient storage to restore offline tool groups');
    }
    await storeFiles(plan.paths, async ({ path, copy }) => {
      const response = copy ? await match(sources.get(path), path) : undefined;
      await put(cache, path, response ?? await fromBuild(path));
    });
    for (const id of plan.groups) await put(cache, marker(id), new Response(String(complete.get(id))));
  } catch (error) {
    await caches.delete(current).catch(ignore);
    throw error;
  }
}

async function clearGroup(cache, id, retainedIds) {
  await remove(cache, marker(id));
  const cached = await pageKeys(cache);
  const retained = new Set([...shell, ...retainedIds.flatMap(groupPaths), ...cached.flatMap(path => pageFiles[path] ?? [])]);
  const files = groupPaths(id).filter(path => !retained.has(path));
  for (const path of cached) if (knownPage(path) && pages[path] === id) files.push(path);
  await storeFiles(files, path => remove(cache, path));
}

async function makeRoom(cache, id, complete) {
  if (groupBytes(groups, [id]) > groupBudget) return false;
  const evict = async other => {
    await clearGroup(cache, other, [...complete.keys()].filter(key => key !== other));
    complete.delete(other);
  };
  for (const other of lruEvictions(groups, complete, id)) await evict(other);
  const existing = new Set(await pageKeys(cache));
  let needed = Object.entries(groups[id]).reduce((sum, [path, bytes]) => sum + (existing.has(path) ? 0 : bytes), 0);
  for (const other of [...complete.keys()].sort((a, b) => complete.get(a) - complete.get(b))) {
    if (needed <= await storageAvailable()) return true;
    await evict(other);
    // Eviction may also remove files shared with the incoming group.
    needed = groupBytes(groups, [id, ...complete.keys()]) - groupBytes(groups, [...complete.keys()]);
  }
  return needed <= await storageAvailable();
}

async function preparePage(path, response) {
  const cache = await caches.open(current);
  const id = pages[path];
  const stored = await match(cache, path);
  const page = response ?? (stored ? undefined : await fromBuild(path));
  if (!id) {
    if (page) {
      await storeFiles(pageFiles[path] ?? [], async file => {
        if (!await match(cache, file)) await put(cache, file, await fromBuild(file));
      });
      await put(cache, path, page);
    }
    return false;
  }

  const complete = await markers(cache);
  const touch = () => put(cache, marker(id), new Response(String(Date.now())));
  if (complete.has(id)) {
    if (page) await put(cache, path, page);
    await touch().catch(ignore);
    return true;
  }
  if (!await makeRoom(cache, id, complete)) return false;
  try {
    await storeFiles(groupPaths(id), async file => {
      if (!await match(cache, file)) await put(cache, file, await fromBuild(file));
    });
    if (page) await put(cache, path, page);
    await touch(); // Commit only after all assets and the visited HTML are stored.
    return true;
  } catch {
    await clearGroup(cache, id, [...complete.keys()]).catch(ignore);
    return false;
  }
}

let writes = Promise.resolve();
function queuePage(path, response) {
  const next = writes.then(() => preparePage(path, response)).catch(() => false);
  writes = next;
  return next;
}

async function activate() {
  await self.registration.navigationPreload?.enable().catch(ignore);
  try {
    const cache = await caches.open(current);
    await put(cache, activeMarker, new Response(''));
    await Promise.allSettled(oldCaches(await caches.keys(), version).map(name => caches.delete(name)));
    const clients = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    for (const client of clients) {
      const path = canonicalPath(client.url);
      if (knownPage(path) && pages[path]) await queuePage(path);
    }
  } catch { /* Activation and online use can proceed when storage is unavailable. */ }
  await self.clients.claim().catch(ignore);
}

async function cachedPage(path) {
  try {
    const cache = await caches.open(current);
    if (knownPage(path) && (!pages[path] || await match(cache, marker(pages[path])))) {
      const response = await match(cache, path);
      if (response) return response;
    }
    const locale = path.split('/')[1];
    return await match(cache, Object.hasOwn(fallbacks, locale) ? fallbacks[locale] : fallbacks.en) ?? Response.error();
  } catch {
    return Response.error();
  }
}

async function navigate(event) {
  let response;
  const path = canonicalPath(event.request.url);
  try {
    response = await Promise.resolve(event.preloadResponse).catch(() => undefined) ?? await fetch(event.request);
  } catch {
    return { response: await cachedPage(path) };
  }
  const finalPath = response.url ? canonicalPath(response.url) : path;
  const page = knownPage(finalPath) && !shellPaths.has(finalPath) && pageForStorage(response, version);
  return { response, saved: page ? queuePage(finalPath, page) : undefined };
}

async function cacheFirst(request, path) {
  try {
    const options = { ignoreVary: true, cacheName: current };
    const cached = await caches.match(absolute(path), options);
    if (cached) return cached;
    for (const name of oldCaches(await caches.keys(), version)) {
      const older = await caches.match(absolute(path), { ...options, cacheName: name });
      if (older) return older;
    }
  } catch { /* Fall back to the network. */ }
  return fetch(request);
}

async function networkFirst(request, path) {
  try {
    return await fetch(request);
  } catch {
    try { return await caches.match(absolute(path), { cacheName: current, ignoreVary: true }) ?? Response.error(); }
    catch { return Response.error(); }
  }
}

if (OFFLINE_KILL) {
  self.addEventListener('activate', event => {
    event.waitUntil((async () => {
      try {
        await Promise.allSettled(versionCaches(await caches.keys()).map(name => caches.delete(name)));
      } finally {
        await self.registration.unregister().catch(ignore);
      }
    })().catch(ignore));
  });
} else {
  self.addEventListener('install', event => event.waitUntil(install()));
  self.addEventListener('activate', event => event.waitUntil(activate()));
  self.addEventListener('message', event => {
    const { type, path: requestedPath } = event.data ?? {};
    if (type !== 'offline:prepare' || typeof requestedPath !== 'string' || !requestedPath.startsWith('/') || !event.source?.url) return;
    const path = canonicalPath(absolute(requestedPath));
    if (knownPage(path) && pages[path]) {
      event.waitUntil(queuePage(path).then(ready => {
        if (ready) event.source.postMessage({ type: 'offline:ready', path: requestedPath });
      }).catch(ignore));
    }
  });
  self.addEventListener('fetch', event => {
    const { request } = event;
    if (!acceptsRequest(request, origin)) return;
    const { pathname } = new URL(request.url);
    if (request.mode === 'navigate') {
      const result = navigate(event);
      event.respondWith(result.then(({ response }) => response));
      event.waitUntil(result.then(({ saved }) => saved).catch(ignore));
    } else if (isAstroAsset(pathname)) {
      event.respondWith(cacheFirst(request, pathname));
    } else {
      event.respondWith(networkFirst(request, pathname));
    }
  });
}
