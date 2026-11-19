import type { ArtifactRef } from '../../contract.js';
import { writeEnd, type PositionedFileStore } from '../../runtime/chunks.js';
import { MemoryFileStore } from '../memory.js';

import { browserFileEnvironment, sweepBrowserFiles, sessionLockName, type BrowserFileEnvironment } from './cleanup.js';
export type { SessionLocks, BrowserFileEnvironment } from './cleanup.js';

/** One authoritative store per page; worker calls reach it through the file port. */
export class OpfsFileStore implements PositionedFileStore {
  readonly sessionId = crypto.randomUUID();
  /** Always resolves, including when startup has selected the memory fallback. */
  readonly ready: Promise<void>;
  private memory = new MemoryFileStore();
  private localBlobs = new Map<string, Blob>();
  private transientWriters = new Map<string, Blob[]>();
  private directory: FileSystemDirectoryHandle | undefined;
  private sessions: FileSystemDirectoryHandle | undefined;
  private releaseLock: (() => void) | undefined;
  private timer: ReturnType<typeof setInterval> | undefined;
  private ended = false;
  private closing: Promise<void> | undefined;
  private pending = new Set<Promise<unknown>>();
  private writers = new Map<string, {writer:FileSystemWritableFileStream;bytes:number;pending:Promise<void>;closing:boolean}>();
  private prefix = `opfs-${this.sessionId}-`;
  private onPageHide = () => { void this.dispose(); };
  get closed(): boolean { return this.ended; }

  constructor(private environment: BrowserFileEnvironment = browserFileEnvironment()) {
    environment.lifecycle?.addEventListener('pagehide', this.onPageHide);
    this.ready = this.start().catch(() => {
      // No partially swept store is used for new data. Leave failed deletions for
      // the next page load, and keep storage failures out of the user interface.
      this.releaseLock?.();
    });
  }

  private async holdLock(): Promise<void> {
    const locks = this.environment.locks;
    if (!locks) return;
    const held = new Promise<void>(resolve => { this.releaseLock = resolve; });
    await new Promise<void>((resolve, reject) => {
      void locks.request(sessionLockName(this.sessionId), { ifAvailable: true }, async lock => {
        if (!lock) throw new Error('session-lock-unavailable');
        resolve();
        await held;
      }).catch(reject);
    });
  }

  private async start(): Promise<void> {
    // Acquire liveness before publishing a directory, including on concurrent loads.
    await this.holdLock();
    const sessions = await sweepBrowserFiles(this.environment);
    this.sessions = sessions;
    if (this.ended) return;
    const directory = await sessions.getDirectoryHandle(this.sessionId, { create: true });
    await this.refresh(directory);
    this.directory = directory;
    if (!this.ended) this.timer = setInterval(() => {
      const refresh = this.refresh(directory).catch(() => {});
      this.track(refresh);
    }, 60_000);
  }

  private now(): number { return (this.environment.now ?? Date.now)(); }
  private async refresh(directory: FileSystemDirectoryHandle): Promise<void> {
    const file = await directory.getFileHandle('heartbeat', { create: true });
    const writable = await file.createWritable();
    await writable.write(String(this.now()));
    await writable.close();
  }
  private track<T>(task: Promise<T>): Promise<T> {
    this.pending.add(task);
    void task.finally(() => this.pending.delete(task)).catch(() => {});
    return task;
  }
  /** Keep private artifacts in page memory, while accepting refs from this page's store. */
  readonly transient: PositionedFileStore = {
    read: ref => this.read(ref),
    readRange: (ref, offset, length) => this.readRange(ref, offset, length),
    write: (bytes, meta) => this.writeTransient(bytes, meta),
    remove: id => this.remove(id),
    begin: async meta => {
      if (this.ended) throw { code: 'file-unavailable' };
      const id = crypto.randomUUID();
      this.transientWriters.set(id, []);
      return { id, ...meta, bytes: 0 };
    },
    append: async (ref, data) => {
      const parts = this.transientWriters.get(ref.id);
      if (this.ended || !parts) throw { code: 'file-unavailable' };
      parts.push(new Blob([new Uint8Array(data)]));
    },
    writeAt: async (ref, position, data) => {
      const parts = this.transientWriters.get(ref.id);
      if (this.ended || !parts) throw { code: 'file-unavailable' };
      const end = writeEnd(position, data.length);
      if (!data.length) return;
      const blob = new Blob(parts);
      const gap = Math.max(0, position - blob.size);
      if (gap > 8_000_000) throw { code: 'storage-required' };
      this.transientWriters.set(ref.id, [new Blob([
        blob.slice(0, position), new Uint8Array(gap), new Uint8Array(data), blob.slice(end),
      ])]);
    },
    finish: async ref => {
      const parts = this.transientWriters.get(ref.id);
      if (this.ended || !parts) throw { code: 'file-unavailable' };
      const blob = new Blob(parts, { type: ref.type });
      this.localBlobs.set(ref.id, blob);
      this.transientWriters.delete(ref.id);
      return { ...ref, bytes: blob.size };
    },
  };
  private async writeTransient(data: Uint8Array, meta: { type: string; name: string }) {
    if (this.ended) throw { code: 'file-unavailable' };
    return this.memory.write(data, meta);
  }
  write(data: Uint8Array, meta: { type: string; name: string }): Promise<ArtifactRef> {
    return this.track(this.writeFile(data, meta));
  }
  private async writeFile(data: Uint8Array, meta: { type: string; name: string }): Promise<ArtifactRef> {
    await this.ready;
    if (this.ended) throw { code: 'file-unavailable' };
    const directory = this.directory;
    if (directory) {
      const id = `${this.prefix}${crypto.randomUUID()}`;
      try {
        const handle = await directory.getFileHandle(id, { create: true });
        const writable = await handle.createWritable();
        await writable.write(new Uint8Array(data));
        await writable.close();
        return { id, ...meta, bytes: data.byteLength };
      } catch { await directory.removeEntry(id).catch(() => {}); }
    }
    return this.memory.write(data, meta);
  }
  async read(ref: ArtifactRef): Promise<Uint8Array> {
    await this.ready;
    if (this.ended) throw { code: 'file-unavailable' };
    const local = this.localBlobs.get(ref.id);
    if (local) return new Uint8Array(await local.arrayBuffer());
    if (!ref.id.startsWith('opfs-')) return this.memory.read(ref);
    if (!ref.id.startsWith(this.prefix) || !this.directory) throw { code: 'file-unavailable' };
    try {
      return new Uint8Array(await (await (await this.directory.getFileHandle(ref.id)).getFile()).arrayBuffer());
    } catch { throw { code: 'file-unavailable' }; }
  }
  async readRange(ref: ArtifactRef, offset: number, length: number): Promise<Uint8Array> {
    await this.ready;
    if(this.ended)throw {code:'file-unavailable'};
    const local = this.localBlobs.get(ref.id);
    if (local) return new Uint8Array(await local.slice(offset, offset + length).arrayBuffer());
    if(!ref.id.startsWith('opfs-'))return this.memory.readRange(ref,offset,length);
    if(!ref.id.startsWith(this.prefix)||!this.directory)throw {code:'file-unavailable'};
    const file=await (await this.directory.getFileHandle(ref.id)).getFile();
    return new Uint8Array(await file.slice(offset,offset+length).arrayBuffer());
  }
  async begin(meta: {type:string;name:string}): Promise<ArtifactRef> {
    await this.ready;
    if(this.ended)throw {code:'file-unavailable'};
    if(!this.directory)return this.memory.begin(meta);
    const ref={id:`${this.prefix}${crypto.randomUUID()}`,...meta,bytes:0};
    try {
      const handle=await this.directory.getFileHandle(ref.id,{create:true});
      const writer=await handle.createWritable();
      this.writers.set(ref.id,{writer,bytes:0,pending:Promise.resolve(),closing:false});return ref;
    }catch{await this.directory.removeEntry(ref.id).catch(()=>{});throw {code:'storage-required'};}
  }
  async append(ref: ArtifactRef, data: Uint8Array): Promise<void> {
    if(this.ended)throw {code:'file-unavailable'};
    if(!ref.id.startsWith('opfs-'))return this.memory.append(ref,data);
    return this.writeChunk(ref, data);
  }
  async writeAt(ref: ArtifactRef, position: number, data: Uint8Array): Promise<void> {
    if (this.ended) throw { code: 'file-unavailable' };
    if (!ref.id.startsWith('opfs-')) return this.memory.writeAt(ref, position, data);
    writeEnd(position, data.length);
    return this.writeChunk(ref, data, position);
  }
  private writeChunk(ref: ArtifactRef, data: Uint8Array, position?: number): Promise<void> {
    const target = this.writers.get(ref.id);
    if (!target || target.closing) throw { code: 'file-unavailable' };
    const bytes = new Uint8Array(data);
    target.pending = target.pending.then(async () => {
      const offset = position ?? target.bytes;
      if (!bytes.length) return;
      await target.writer.write({ type: 'write', position: offset, data: bytes });
      target.bytes = Math.max(target.bytes, offset + bytes.length);
    }).catch(() => { throw { code: 'storage-required' }; });
    return this.track(target.pending);
  }
  async finish(ref: ArtifactRef): Promise<ArtifactRef> {
    if (!ref.id.startsWith('opfs-')) return this.memory.finish(ref);
    const target = this.writers.get(ref.id);
    if (!target || target.closing) throw { code: 'file-unavailable' };
    target.closing = true;
    try {
      await this.track(target.pending.then(() => target.writer.close()));
      this.writers.delete(ref.id);
      return { ...ref, bytes: target.bytes };
    } catch { throw { code: 'storage-required' }; }
  }
  /** Copy slices without allocating the input or download as one JS buffer. */
  async importFile(file: File, type: string, cancelled: () => boolean = () => false, memoryOnly = false): Promise<ArtifactRef> {
    if (memoryOnly) {
      if (cancelled()) throw { code: 'cancelled' };
      if (this.ended) throw { code: 'file-unavailable' };
      const id = crypto.randomUUID();
      this.localBlobs.set(id, file);
      return { id, type, name: file.webkitRelativePath || file.name, bytes: file.size };
    }
    // Preserve the existing small-file path for other tools and memory fallback.
    if(file.size<=1_048_576)return this.write(new Uint8Array(await file.arrayBuffer()),{type,name:file.webkitRelativePath || file.name});
    const ref=await this.begin({type,name:file.webkitRelativePath || file.name});
    try {
      for(let offset=0;offset<file.size;offset+=262_144){
        if(cancelled())throw {code:'cancelled'};
        await this.append(ref,new Uint8Array(await file.slice(offset,offset+262_144).arrayBuffer()));
      }
      return await this.finish(ref);
    }catch(error){await this.remove(ref.id);throw error;}
  }
  async blob(ref: ArtifactRef): Promise<Blob> {
    await this.ready;
    const local = this.localBlobs.get(ref.id);
    if (local) return local.slice(0, local.size, ref.type);
    if(ref.id.startsWith(this.prefix)&&this.directory){const file=await (await this.directory.getFileHandle(ref.id)).getFile();return file.slice(0,file.size,ref.type);}
    return new Blob([new Uint8Array(await this.read(ref))],{type:ref.type});
  }
  async remove(id: string): Promise<void> {
    await this.ready;
    if (this.localBlobs.delete(id) || this.transientWriters.delete(id)) return;
    const target=this.writers.get(id);if(target){this.writers.delete(id);await target.writer.abort().catch(()=>{});}
    if (!id.startsWith('opfs-')) return this.memory.remove(id);
    if (id.startsWith(this.prefix)) await this.directory?.removeEntry(id).catch(() => {});
  }
  /** Best effort on pagehide; startup sweeping supplies the crash/reload guarantee. */
  dispose(): Promise<void> {
    if (this.closing) return this.closing;
    this.ended = true;
    if (this.timer) clearInterval(this.timer);
    this.environment.lifecycle?.removeEventListener('pagehide', this.onPageHide);
    this.closing = (async () => {
      await this.ready;
      await Promise.allSettled([...this.pending]);
      await Promise.allSettled([...this.writers.values()].map(target=>target.writer.abort()));this.writers.clear();
      this.localBlobs.clear();
      this.transientWriters.clear();
      this.memory = new MemoryFileStore();
      try { await this.sessions?.removeEntry(this.sessionId, { recursive: true }); }
      catch { /* Retry on the next startup; never block navigation. */ }
      finally { this.directory = undefined; this.releaseLock?.(); }
    })();
    return this.closing;
  }
}

let pageFiles: OpfsFileStore | undefined;
/** Shared by the site startup script and every tool island in this page. */
export function getBrowserFileStore(): OpfsFileStore {
  if (!pageFiles || pageFiles.closed) pageFiles = new OpfsFileStore();
  return pageFiles;
}
