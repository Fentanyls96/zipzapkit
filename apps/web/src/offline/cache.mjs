export const groupBudget = 200_000_000;
const cachePrefix = 'zipzap-offline-';
const versionCache = /^zipzap-offline-[a-f0-9]{64}$/;

export const cacheName = version => cachePrefix + version;
export const versionCaches = keys => keys.filter(key => versionCache.test(key));
export const oldCaches = (keys, version) => versionCaches(keys).filter(key => key !== cacheName(version));
export const isAstroAsset = path => path.startsWith('/_astro/');
const isHashedAsset = path => isAstroAsset(path) && /(?:[.-][a-z\d_-]{8}|-[a-f\d]{12})\.[^/.]+$/i.test(path);

export function canonicalPath(url) {
  const { pathname } = new URL(url);
  return pathname.endsWith('/') ? pathname : pathname + '/';
}

export function acceptsRequest(request, origin) {
  const url = new URL(request.url);
  return request.method === 'GET' && url.origin === origin && url.pathname !== '/t' && url.pathname !== '/t/'
    && !request.headers.has('Range');
}

export function pageForStorage(response, version) {
  if (response.status !== 200 || response.headers.get('X-Zipzap-Build') !== version) return undefined;
  const copy = response.clone();
  if (!response.redirected) return copy;
  const headers = new Headers(copy.headers);
  headers.delete('content-encoding');
  headers.delete('content-length');
  return new Response(copy.body, { status: 200, headers });
}

export function installPlan(build, previous) {
  const groups = previous.complete.filter(id => Object.hasOwn(build.groups, id));
  const restored = new Set(groups);
  const pages = previous.pages.filter(path => Object.hasOwn(build.pages, path)
    && (!build.pages[path] || restored.has(build.pages[path])) && !build.shell.includes(path));
  const paths = new Set([...build.shell, ...groups.flatMap(id => Object.keys(build.groups[id])),
    ...pages.flatMap(path => build.pageFiles?.[path] ?? []), ...pages]);
  return { groups, paths: [...paths].map(path => ({ path, copy: isHashedAsset(path) && previous.hashed.has(path) })) };
}

export { isHashedAsset };

export function groupBytes(groups, ids) {
  const files = new Map(ids.flatMap(id => Object.entries(groups[id])));
  return [...files.values()].reduce((total, bytes) => total + bytes, 0);
}

export function lruEvictions(groups, complete, incoming, budget = groupBudget) {
  const ids = [...complete.keys()].filter(id => id !== incoming).sort((a, b) => complete.get(a) - complete.get(b));
  const evicted = [];
  while (groupBytes(groups, [...ids, incoming]) > budget && ids.length) evicted.push(ids.shift());
  return evicted;
}
