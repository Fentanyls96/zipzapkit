import type { ArtifactRef, EngineContext } from './contract.js';
import { hasChunks } from './runtime/chunks.js';
import { Inflate, Zip, ZipDeflate } from 'fflate';
export const ARCHIVE_LIMIT = 2_000_000_000;
const CHUNK = 65_536;
export function check(ctx: EngineContext) { if (ctx.signal.aborted) throw { code: 'cancelled' }; }
export async function pause(ctx: EngineContext) { await new Promise<void>(resolve => setTimeout(resolve, 0)); check(ctx); }
export function safePath(name: string) {
  if (!name || name.length > 4096 || /^[\\/]|^[a-z]:/i.test(name) || /[\\\x00-\x1f\x7f]/.test(name) || name.split('/').some(part => part === '..' || part === '.')) throw { code: 'unsafe-path' };
  return name;
}
export async function range(ctx: EngineContext, ref: ArtifactRef, offset: number, length: number) {
  check(ctx);
  const size = Math.min(length, ref.bytes - offset);
  if (offset < 0 || size < 0) throw { code: 'archive-invalid' };
  const data = hasChunks(ctx.files) ? await ctx.files.readRange(ref, offset, size) : (await ctx.files.read(ref)).slice(offset, offset + size);
  if (data.length !== size) throw { code: 'archive-invalid' };
  return data;
}
export class Sink {
  private parts: Uint8Array[] = []; private bytes = 0; private ref: ArtifactRef | undefined;
  constructor(readonly ctx: EngineContext, readonly meta: { type: string; name: string }, private owned: Set<string>, private bufferLimit = 32_000_000) {}
  async open() { check(this.ctx); if (hasChunks(this.ctx.files)) { this.ref = await this.ctx.files.begin(this.meta); this.owned.add(this.ref.id); } return this; }
  async push(data: Uint8Array) {
    check(this.ctx); if (!data.length) return;
    if (this.ref && hasChunks(this.ctx.files)) await this.ctx.files.append(this.ref, data);
    else { if (this.bytes + data.length > this.bufferLimit) throw { code: 'storage-required' }; this.parts.push(data.slice()); }
    this.bytes += data.length;
  }
  async finish() {
    check(this.ctx); if (this.ref && hasChunks(this.ctx.files)) return this.ctx.files.finish(this.ref);
    const data = new Uint8Array(this.bytes); let at = 0; for (const part of this.parts) { data.set(part, at); at += part.length; }
    this.parts = []; const ref = await this.ctx.files.write(data, this.meta); this.owned.add(ref.id); return ref;
  }
}
export class Archive {
  private pending: Uint8Array[] = []; private error: unknown; private zip: Zip; private sink: Sink;
  constructor(
    ctx: EngineContext, name: string, owned: Set<string>, private level: 0|1|6|9 = 6,
    private options: { type?: string; bufferLimit?: number | undefined; mtime?: Date } = {},
  ) {
    this.sink = new Sink(ctx, { name, type: options.type ?? 'application/zip' }, owned, options.bufferLimit);
    this.zip = new Zip((error, data) => { if (error) this.error = error; else this.pending.push(data); });
  }
  async open() { await this.sink.open(); return this; }
  async drain() { if (this.error) throw this.error; for (const part of this.pending.splice(0)) await this.sink.push(part); }
  async entry(name: string, source: AsyncIterable<Uint8Array>) {
    const { mtime } = this.options;
    const file = new ZipDeflate(safePath(name), { level: this.level, ...(mtime ? { mtime } : {}) }); this.zip.add(file);
    for await (const part of source) { file.push(part, false); await this.drain(); }
    file.push(new Uint8Array(), true); await this.drain();
  }
  async finish() { this.zip.end(); await this.drain(); return this.sink.finish(); }
  stop() { this.zip.terminate(); }
}
export async function* chunks(ctx: EngineContext, ref: ArtifactRef) { for (let at = 0; at < ref.bytes; at += CHUNK) { await pause(ctx); yield await range(ctx, ref, at, CHUNK); } }
export async function* one(data: Uint8Array) { yield data; }
export interface ZipEntry { name: string; size: number; compressed: number; method: number; crc: number; offset: number; directory: boolean }
const view = (data: Uint8Array) => new DataView(data.buffer, data.byteOffset, data.byteLength);
/** Inspect central and local records before allocating or inflating any entry. ZIP64 is rejected. */
export async function inspectArchive(ctx: EngineContext, ref: ArtifactRef, maxExpanded = ARCHIVE_LIMIT): Promise<ZipEntry[]> {
  return (await readArchive(ctx, ref, maxExpanded)).entries;
}
/** Skipping unsafe entries is opt-in; limits and record validation still cover every entry. */
export async function readArchive(ctx: EngineContext, ref: ArtifactRef, maxExpanded = ARCHIVE_LIMIT, options: { skipUnsafe?: boolean } = {}): Promise<{ entries: ZipEntry[]; skippedEntries: number }> {
  check(ctx); if (ref.bytes < 22) throw { code: 'archive-invalid' };
  const start = Math.max(0, ref.bytes - 65557), tail = await range(ctx, ref, start, ref.bytes - start), v = view(tail);
  let end = tail.length - 22;
  while (end >= 0 && !(v.getUint32(end, true) === 0x06054b50 && end + 22 + v.getUint16(end + 20, true) === tail.length)) end--;
  if (end < 0) throw { code: 'archive-invalid' };
  const count = v.getUint16(end + 10, true), length = v.getUint32(end + 12, true), offset = v.getUint32(end + 16, true);
  if (v.getUint16(end + 4, true) || v.getUint16(end + 6, true) || count !== v.getUint16(end + 8, true) || count === 65535 || length === 0xffffffff || offset === 0xffffffff) throw { code: 'archive-unsupported' };
  if (count > 10_000 || length > 16_000_000) throw { code: 'archive-limit' };
  if (offset + length !== start + end) throw { code: 'archive-invalid' };
  const data = await range(ctx, ref, offset, length), cd = view(data), entries: ZipEntry[] = [], safeEntries: ZipEntry[] = [], names = new Set<string>(); let at = 0, total = 0;
  for (let n = 0; n < count; n++) {
    await pause(ctx);
    if (at + 46 > length || cd.getUint32(at, true) !== 0x02014b50) throw { code: 'archive-invalid' };
    const flags = cd.getUint16(at + 8, true), method = cd.getUint16(at + 10, true), compressed = cd.getUint32(at + 20, true), size = cd.getUint32(at + 24, true);
    const nameLength = cd.getUint16(at + 28, true), extra = cd.getUint16(at + 30, true), comment = cd.getUint16(at + 32, true), local = cd.getUint32(at + 42, true);
    if (flags & 1 || flags & 64 || method === 99) throw { code: 'archive-locked' };
    if (![0, 8].includes(method) || flags & ~(0x800 | 8 | 6) || cd.getUint16(at + 34, true) || [size, compressed, local].includes(0xffffffff)) throw { code: 'archive-unsupported' };
    if (at + 46 + nameLength + extra + comment > length) throw { code: 'archive-invalid' };
    let name: string; try { const raw = data.subarray(at + 46, at + 46 + nameLength); if (!(flags & 0x800) && raw.some(byte => byte > 127)) throw 0; name = new TextDecoder('utf-8', { fatal: true }).decode(raw); } catch { throw { code: 'archive-unsupported' }; }
    let unsafe = names.has(name) || (cd.getUint32(at + 38, true) >>> 16 & 0xf000) === 0xa000;
    try { safePath(name); } catch { unsafe = true; }
    if (unsafe && !options.skipUnsafe) throw { code: 'unsafe-path' };
    names.add(name);
    total += size;
    if (total > maxExpanded) throw { code: 'archive-size' };
    if (size > compressed * 200) throw { code: 'archive-ratio' };
    if (local + 30 > offset) throw { code: 'archive-invalid' };
    const head = await range(ctx, ref, local, 30), lv = view(head), lf = lv.getUint16(6, true);
    if (lf & 1 || lf & 64) throw { code: 'archive-locked' };
    if (lv.getUint32(0, true) !== 0x04034b50 || lf !== flags || lv.getUint16(8, true) !== method || lv.getUint16(26, true) !== nameLength) throw { code: 'archive-invalid' };
    const localName = await range(ctx, ref, local + 30, nameLength);
    if (localName.some((byte, i) => byte !== data[at + 46 + i])) {
      if (!options.skipUnsafe) throw { code: 'unsafe-path' };
      unsafe = true;
    }
    const payload = local + 30 + nameLength + lv.getUint16(28, true);
    if (payload + compressed > offset || (method === 0 && size !== compressed) || (!(flags & 8) && (lv.getUint32(18, true) !== compressed || lv.getUint32(22, true) !== size || lv.getUint32(14, true) !== cd.getUint32(at + 16, true)))) throw { code: 'archive-invalid' };
    const entry = { name, size, compressed, method, crc: cd.getUint32(at + 16, true), offset: payload, directory: name.endsWith('/') };
    entries.push(entry);
    if (!unsafe) safeEntries.push(entry);
    at += 46 + nameLength + extra + comment;
  }
  if (at !== length) throw { code: 'archive-invalid' };
  const spans = entries.filter(e => e.compressed).sort((a,b) => a.offset - b.offset);
  if (spans.some((entry, i) => i > 0 && entry.offset < spans[i-1]!.offset + spans[i-1]!.compressed)) throw { code: 'archive-invalid' };
  return { entries: safeEntries, skippedEntries: entries.length - safeEntries.length };
}
const crcTable = Uint32Array.from({length:256}, (_,n) => { let c=n; for(let i=0;i<8;i++)c=c>>>1^(c&1?0xedb88320:0);return c; });
export async function* entryChunks(ctx: EngineContext, ref: ArtifactRef, entry: ZipEntry) {
  let produced = 0, crc = -1; const pending: Uint8Array[] = [];
  const emit = (data: Uint8Array) => {
    produced += data.length;
    if (produced > entry.size || produced > ARCHIVE_LIMIT) throw { code: 'archive-size' };
    if (produced > entry.compressed * 200) throw { code: 'archive-ratio' };
    for (const byte of data) crc = crc >>> 8 ^ crcTable[(crc ^ byte) & 255]!;
    pending.push(data);
  };
  const inflate = entry.method === 8 ? new Inflate(emit) : undefined;
  try {
    for (let at = 0; at < entry.compressed; at += 16_384) {
      await pause(ctx); const part = await range(ctx, ref, entry.offset + at, Math.min(16_384, entry.compressed - at));
      if (inflate) inflate.push(part, at + part.length === entry.compressed); else emit(part);
      for (const output of pending.splice(0)) yield output;
    }
    if (produced !== entry.size || (crc ^ -1) >>> 0 !== entry.crc) throw { code: 'archive-invalid' };
  } catch (error) { if (typeof (error as {code?: unknown})?.code === 'string') throw error; throw { code: 'archive-invalid' }; }
}
