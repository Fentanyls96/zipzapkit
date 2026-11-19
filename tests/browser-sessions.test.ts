import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { MessageChannel } from 'node:worker_threads';
import { readFile } from 'node:fs/promises';
import { unzipSync } from 'fflate';
import { OpfsFileStore, getBrowserFileStore, type SessionLocks, type BrowserFileEnvironment } from '../packages/core/src/platform/browser/index';
import { exposeFileStore, createRemoteFileStore, ownedFiles } from '../packages/core/src/runtime/index';
import { RejectingAssetLoader, StaticEntitlements } from '../packages/core/src/platform/memory';
import { sweepBrowserFiles } from '../packages/core/src/platform/browser/cleanup';
import { engine as imageEngine } from '../packages/tools/image-convert/src/engine';

class FakeFile {
  readonly kind = 'file';
  bytes = new Uint8Array();
  constructor(readonly name: string) {}
  async getFile() { return new File([new Uint8Array(this.bytes)], this.name); }
  async createWritable() {
    let bytes = new Uint8Array();
    let cursor = 0;
    return {
      write: async (chunk: string | Uint8Array | { type: 'write'; position: number; data: Uint8Array }) => {
        if (typeof chunk === 'object' && 'position' in chunk) cursor = chunk.position;
        const data = typeof chunk === 'string' ? new TextEncoder().encode(chunk) :
          chunk instanceof Uint8Array ? chunk : chunk.data;
        const end = cursor + data.length;
        if (end > bytes.length) {
          const next = new Uint8Array(end);
          next.set(bytes);
          bytes = next;
        }
        bytes.set(data, cursor);
        cursor = end;
      },
      abort: async () => {},
      close: async () => { this.bytes = bytes; },
    };
  }
}
class FakeDirectory {
  readonly kind = 'directory';
  children = new Map<string, FakeDirectory | FakeFile>();
  failEntries = false;
  failRemove = false;
  failWrite = false;
  beforeRemove: (() => Promise<void>) | undefined;
  constructor(readonly name = '') {}
  async *entries(): AsyncIterableIterator<[string, FakeDirectory | FakeFile]> {
    if (this.failEntries) throw new Error('cannot enumerate');
    yield* [...this.children];
  }
  async getDirectoryHandle(name: string, options: { create?: boolean } = {}): Promise<FakeDirectory> {
    let child = this.children.get(name);
    if (!child && options.create) { child = new FakeDirectory(name); this.children.set(name, child); }
    if (!(child instanceof FakeDirectory)) throw new Error('directory not found');
    return child;
  }
  async getFileHandle(name: string, options: { create?: boolean } = {}): Promise<FakeFile> {
    if (this.failWrite && options.create) throw new Error('cannot write');
    let child = this.children.get(name);
    if (!child && options.create) { child = new FakeFile(name); this.children.set(name, child); }
    if (!(child instanceof FakeFile)) throw new Error('file not found');
    return child;
  }
  async removeEntry(name: string, options: { recursive?: boolean } = {}) {
    await this.beforeRemove?.();
    if (this.failRemove) throw new Error('cannot remove');
    const child = this.children.get(name);
    if (!child) throw new Error('entry not found');
    if (child instanceof FakeDirectory && child.children.size && !options.recursive) throw new Error('directory not empty');
    this.children.delete(name);
  }
  handle() { return this as unknown as FileSystemDirectoryHandle; }
}
class FakeLocks implements SessionLocks {
  held = new Map<string, symbol>();
  async request<T>(name: string, _options: { ifAvailable: true }, callback: (lock: object | null) => Promise<T>): Promise<T> {
    if (this.held.has(name)) return callback(null);
    const token = Symbol();
    this.held.set(name, token);
    try { return await callback({ name }); }
    finally { if (this.held.get(name) === token) this.held.delete(name); }
  }
  crash(id: string) {
    // The browser releases locks when a context dies, without running JS cleanup.
    for (const name of this.held.keys()) if (name.endsWith(`:${id}`)) this.held.delete(name);
  }
}

const DAY = 24 * 60 * 60 * 1000;
const meta = { name: 'statement.pdf', type: 'application/pdf' };
const bytes = new Uint8Array([1, 7, 9]);
const stores: OpfsFileStore[] = [];
function open(root: FakeDirectory, locks?: SessionLocks, lifecycle?: EventTarget) {
  const environment: BrowserFileEnvironment = {
    getDirectory: async () => root.handle(),
    ...(locks ? { locks } : {}),
    ...(lifecycle ? { lifecycle } : {}),
  };
  const store = new OpfsFileStore(environment);
  stores.push(store);
  return store;
}
async function session(root: FakeDirectory, id: string, stamp = Date.now()) {
  const sessions = await root.getDirectoryHandle('sessions', { create: true });
  const directory = await sessions.getDirectoryHandle(id, { create: true });
  const marker = await directory.getFileHandle('heartbeat', { create: true });
  marker.bytes = new TextEncoder().encode(String(stamp));
  (await directory.getFileHandle('opfs-old', { create: true })).bytes = bytes.slice();
  return directory;
}

it.each(['application/vnd.openxmlformats-officedocument.spreadsheetml.sheet','image/png','application/zip','application/pdf'])('preserves %s on OPFS download blobs',async type=>{
  const store=open(new FakeDirectory(),new FakeLocks()),data=new Uint8Array([1,2,3]);
  const ref=await store.write(data,{name:'download',type});expect(ref.id.startsWith('opfs-')).toBe(true);
  const blob=await store.blob(ref);expect(blob.type).toBe(type);expect(new Uint8Array(await blob.arrayBuffer())).toEqual(data);
});
beforeEach(() => { vi.useFakeTimers(); vi.setSystemTime(new Date('2026-11-15T12:00:00Z')); });
afterEach(async () => {
  await Promise.all(stores.splice(0).map(store => store.dispose()));
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

it('keeps private image imports and derived artifacts out of OPFS', async () => {
  const root = new FakeDirectory();
  const store = open(root, new FakeLocks());
  await store.ready;
  const input = await store.importFile(new File([bytes], 'private.png', { type: 'image/png' }), 'image/png', () => false, true);
  const output = await store.transient.write(bytes, { name: 'marked.png', type: 'image/png' });
  expect(await store.transient.read(input)).toEqual(bytes);
  expect(await store.readRange(input, 1, 1)).toEqual(bytes.slice(1, 2));
  expect(await store.read(output)).toEqual(bytes);
  const sessions = await root.getDirectoryHandle('sessions');
  const directory = await sessions.getDirectoryHandle(store.sessionId);
  expect([...directory.children.keys()]).toEqual(['heartbeat']);
  await store.remove(input.id);
  await store.transient.remove(output.id);
  await expect(store.read(input)).rejects.toMatchObject({ code: 'file-not-found' });
  await expect(store.read(output)).rejects.toMatchObject({ code: 'file-not-found' });
});

it('inspects and cleans photos through the transient worker file port', async () => {
  vi.useRealTimers();
  const root = new FakeDirectory();
  const store = open(root, new FakeLocks());
  const jpeg = await readFile('packages/tools/pdf-kit/fixtures/pixel.jpg');
  const xmp = Buffer.from('http://ns.adobe.com/xap/1.0/\0<rdf:Description exif:GPSLatitude="1,0N"/>');
  const marker = Buffer.from([0xff, 0xe1, 0, xmp.length + 2]);
  const located = Buffer.concat([jpeg.subarray(0, 2), marker, xmp, jpeg.subarray(2)]);
  const type = 'image/jpeg';
  const original = await store.importFile(new File([jpeg], 'original.jpg', { type }), type, undefined, true);
  const photo = await store.importFile(new File([located], 'located.jpg', { type }), type, undefined, true);
  const { port1, port2 } = new MessageChannel();
  const owned = new Set<string>();
  const stop = exposeFileStore(ownedFiles(store.transient, ref => owned.add(ref.id), id => owned.delete(id)), port1);
  const files = createRemoteFileStore(port2);
  const ctx = {
    files, assets: new RejectingAssetLoader(), entitlements: new StaticEntitlements(),
    capabilities: { tier: 'minimal' as const, supported: [], hardwareConcurrency: 1 },
    signal: { aborted: false }, report: () => {},
  };
  try {
    const inspection = await imageEngine.operations['photo-details']!({ inputs: [photo], params: {} }, ctx);
    expect(inspection.summary).toMatchObject({ photos: [{ id: photo.id, location: true }] });

    const single = await imageEngine.operations['remove-details']!({ inputs: [photo], params: {} }, ctx);
    const cleaned = single.outputs[0]!;
    expect(cleaned).toMatchObject({ name: 'located.jpg', type, bytes: jpeg.length });
    expect(Buffer.from(await (await store.blob(cleaned)).arrayBuffer())).toEqual(jpeg);
    const batch = await imageEngine.operations['remove-details']!({ inputs: [original, photo], params: {} }, ctx);
    const zip = batch.outputs[0]!;
    expect(unzipSync(await store.read(zip))).toEqual({ '1-original.jpg': new Uint8Array(jpeg), '2-located.jpg': new Uint8Array(jpeg) });
    expect(owned).toEqual(new Set([cleaned.id, zip.id]));

    const sessions = await root.getDirectoryHandle('sessions');
    const directory = await sessions.getDirectoryHandle(store.sessionId);
    expect([...directory.children.keys()]).toEqual(['heartbeat']);
  } finally { files.dispose(); stop(); port1.close(); port2.close(); }
});

it('sweeps a dead session but preserves a live session in another tab', async () => {
  const root = new FakeDirectory();
  const locks = new FakeLocks();
  await session(root, 'dead');
  const live = open(root, locks);
  const ref = await live.write(bytes, meta);
  const next = open(root, locks);
  await next.ready;
  const sessions = await root.getDirectoryHandle('sessions');
  expect([...sessions.children.keys()].sort()).toEqual([live.sessionId, next.sessionId].sort());
  expect(await live.read(ref)).toEqual(bytes);
  // A ref cannot be used to reach outside the current session, or delete it.
  await expect(next.read(ref)).rejects.toEqual({ code: 'file-unavailable' });
  await next.remove(ref.id);
  expect(await live.read(ref)).toEqual(bytes);
});

it('sweeps from a static page without opening a file session or deleting another tab’s files', async () => {
  const root = new FakeDirectory(), locks = new FakeLocks();
  const live = open(root, locks);
  const ref = await live.write(bytes, meta);
  await session(root, 'abandoned');
  await sweepBrowserFiles({ getDirectory: async () => root.handle(), locks });
  expect([...(await root.getDirectoryHandle('sessions')).children.keys()]).toEqual([live.sessionId]);
  expect(await live.read(ref)).toEqual(bytes);
});

it('removes legacy root files and the previous app namespace, preserving unrelated directories', async () => {
  const root = new FakeDirectory();
  await root.getFileHandle('opfs-legacy', { create: true });
  const legacy = await root.getDirectoryHandle('local-file-tools', { create: true });
  await legacy.getFileHandle('opfs-previous-version', { create: true });
  await root.getDirectoryHandle('unrelated', { create: true });
  const store = open(root, new FakeLocks());
  await store.ready;
  expect([...root.children.keys()].sort()).toEqual(['sessions', 'unrelated']);
  const ref = await store.write(bytes, meta);
  const directory = await (await root.getDirectoryHandle('sessions')).getDirectoryHandle(store.sessionId);
  expect(directory.children.has(ref.id)).toBe(true);
  expect(root.children.has(ref.id)).toBe(false);
});

it('uses timestamps without Web Locks, sweeping only markers older than 24 hours', async () => {
  const root = new FakeDirectory();
  await session(root, 'old', Date.now() - DAY - 1);
  await session(root, 'boundary', Date.now() - DAY);
  await session(root, 'recent', Date.now() - 60_000);
  const store = open(root);
  await store.ready;
  const sessions = await root.getDirectoryHandle('sessions');
  expect([...sessions.children.keys()].sort()).toEqual(['boundary', 'recent', store.sessionId].sort());
  const directory = await sessions.getDirectoryHandle(store.sessionId);
  const first = await (await (await directory.getFileHandle('heartbeat')).getFile()).text();
  await vi.advanceTimersByTimeAsync(60_000);
  expect(Number(await (await (await directory.getFileHandle('heartbeat')).getFile()).text())).toBe(Number(first) + 60_000);
});

it.each(['root enumeration', 'session enumeration', 'removal', 'lock request', 'marker read'])('silently uses memory after a throwing %s and retries next load', async failure => {
  const root = new FakeDirectory();
  await session(root, 'dead', Date.now() - DAY - 1);
  const sessions = await root.getDirectoryHandle('sessions');
  const locks = new FakeLocks();
  if (failure === 'root enumeration') root.failEntries = true;
  if (failure === 'session enumeration') sessions.failEntries = true;
  if (failure === 'removal') sessions.failRemove = true;
  if (failure === 'marker read') (await sessions.getDirectoryHandle('dead')).children.delete('heartbeat');
  const failingLocks: SessionLocks = { async request() { throw new Error('locks unavailable'); } };
  const failed = open(root, failure === 'marker read' ? undefined : failure === 'lock request' ? failingLocks : locks);
  await expect(failed.ready).resolves.toBeUndefined();
  const ref = await failed.write(bytes, meta);
  expect(ref.id.startsWith('opfs-')).toBe(false);
  expect(await failed.read(ref)).toEqual(bytes);
  expect(sessions.children.has('dead')).toBe(true);
  root.failEntries = false; sessions.failEntries = false; sessions.failRemove = false;
  const next = open(root, locks);
  const nextRef = await next.write(bytes, meta);
  expect(nextRef.id.startsWith('opfs-')).toBe(true);
  expect(sessions.children.has('dead')).toBe(false);
});

it('removes pre-reload artifacts after a crash releases the old session lock', async () => {
  const root = new FakeDirectory();
  const locks = new FakeLocks();
  const previous = open(root, locks);
  const ref = await previous.write(bytes, meta);
  const sessions = await root.getDirectoryHandle('sessions');
  expect((await sessions.getDirectoryHandle(previous.sessionId)).children.has(ref.id)).toBe(true);
  locks.crash(previous.sessionId);
  const reloaded = open(root, locks);
  await reloaded.ready;
  expect(sessions.children.has(previous.sessionId)).toBe(false);
  await expect(reloaded.read(ref)).rejects.toEqual({ code: 'file-unavailable' });
});

it('keeps startup and writes pending until the sweep completes, holding the swept lock during deletion', async () => {
  const root = new FakeDirectory();
  await session(root, 'dead');
  const sessions = await root.getDirectoryHandle('sessions');
  const locks = new FakeLocks();
  let release!: () => void;
  let entered!: () => void;
  const removing = new Promise<void>(resolve => { entered = resolve; });
  const gate = new Promise<void>(resolve => { release = resolve; });
  sessions.beforeRemove = async () => { entered(); await gate; };
  const store = open(root, locks);
  let written = false;
  const writing = store.write(bytes, meta).then(() => { written = true; });
  await removing;
  expect(written).toBe(false);
  await locks.request('local-file-tools:session:dead', { ifAvailable: true }, async lock => { expect(lock).toBeNull(); });
  release();
  await writing;
  expect(written).toBe(true);
});

it('preserves both sessions during concurrent startup', async () => {
  const root = new FakeDirectory();
  const locks = new FakeLocks();
  const first = open(root, locks);
  const second = open(root, locks);
  const [one, two] = await Promise.all([first.write(bytes, meta), second.write(bytes, meta)]);
  expect(await first.read(one)).toEqual(bytes);
  expect(await second.read(two)).toEqual(bytes);
});

it.each([false, true])('shares refs over the worker port in both directions (failed disk write: %s)', async failWrite => {
  const root = new FakeDirectory();
  const main = open(root, new FakeLocks());
  await main.ready;
  (await (await root.getDirectoryHandle('sessions')).getDirectoryHandle(main.sessionId)).failWrite = failWrite;
  const { port1, port2 } = new MessageChannel();
  const stop = exposeFileStore(main, port1);
  const remote = createRemoteFileStore(port2);
  try {
    const input = await main.write(bytes, meta);
    expect(await remote.read(input)).toEqual(bytes);
    const output = await remote.write(new Uint8Array([8, 3]), meta);
    expect(await main.read(output)).toEqual(new Uint8Array([8, 3]));
    await remote.remove(input.id);
    await expect(main.read(input)).rejects.toMatchObject({ code: expect.stringMatching(/^file-/) });
  } finally { remote.dispose(); stop(); port1.close(); port2.close(); }
});

it('starts cleanup on pagehide and retries a failed exit deletion at the next startup', async () => {
  const root = new FakeDirectory();
  const locks = new FakeLocks();
  const lifecycle = new EventTarget();
  const store = open(root, locks, lifecycle);
  await store.write(bytes, meta);
  const sessions = await root.getDirectoryHandle('sessions');
  sessions.failRemove = true;
  lifecycle.dispatchEvent(new Event('pagehide'));
  await store.dispose();
  expect(sessions.children.has(store.sessionId)).toBe(true);
  sessions.failRemove = false;
  await open(root, locks).ready;
  expect(sessions.children.has(store.sessionId)).toBe(false);
});

it('deletes the current session on a successful pagehide', async () => {
  const root = new FakeDirectory();
  const lifecycle = new EventTarget();
  const store = open(root, new FakeLocks(), lifecycle);
  await store.write(bytes, meta);
  lifecycle.dispatchEvent(new Event('pagehide'));
  await store.dispose();
  expect((await root.getDirectoryHandle('sessions')).children.has(store.sessionId)).toBe(false);
});

it('shares one default store per page and creates a fresh session after pagehide for a bfcache restore', async () => {
  const root = new FakeDirectory();
  const lifecycle = new EventTarget();
  vi.stubGlobal('navigator', { storage: { getDirectory: async () => root.handle() }, locks: new FakeLocks() });
  vi.stubGlobal('window', lifecycle);
  const first = getBrowserFileStore(); stores.push(first);
  expect(getBrowserFileStore()).toBe(first);
  const ref = await first.write(bytes, meta);
  lifecycle.dispatchEvent(new Event('pagehide'));
  const restored = getBrowserFileStore(); stores.push(restored);
  expect(restored.sessionId).not.toBe(first.sessionId);
  await Promise.all([first.dispose(), restored.ready]);
  const sessions = await root.getDirectoryHandle('sessions');
  expect([...sessions.children.keys()]).toEqual([restored.sessionId]);
  await expect(restored.read(ref)).rejects.toEqual({ code: 'file-unavailable' });
});


it('appends at the end of an OPFS file after rewriting its header over the port', async () => {
  const main = open(new FakeDirectory(), new FakeLocks());
  const { port1, port2 } = new MessageChannel();
  const stop = exposeFileStore(ownedFiles(main, () => {}, () => {}), port1);
  const remote = createRemoteFileStore(port2);
  try {
    const pending = await remote.begin(meta);
    expect(pending.id).toMatch(/^opfs-/);
    await remote.append(pending, Uint8Array.of(1, 2, 3));
    await remote.append(pending, Uint8Array.of(4, 5));
    await remote.writeAt(pending, 2, Uint8Array.of(9, 8));
    await remote.append(pending, Uint8Array.of(6));
    const complete = await remote.finish(pending);
    expect(complete.bytes).toBe(6);
    expect(await main.read(complete)).toEqual(Uint8Array.of(1, 2, 9, 8, 5, 6));
  } finally {
    remote.dispose();
    stop();
    port1.close();
    port2.close();
  }
});
