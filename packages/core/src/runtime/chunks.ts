import type { ArtifactRef, FileStore } from '../contract.js';

/** Optional structural extension; the frozen v0 FileStore remains unchanged. */
export interface ChunkedFileStore extends FileStore {
  readRange(ref: ArtifactRef, offset: number, length: number): Promise<Uint8Array>;
  begin(meta: { type: string; name: string }): Promise<ArtifactRef>;
  append(ref: ArtifactRef, data: Uint8Array): Promise<void>;
  writeAt?(ref: ArtifactRef, position: number, data: Uint8Array): Promise<void>;
  finish(ref: ArtifactRef): Promise<ArtifactRef>;
}
export interface PositionedFileStore extends ChunkedFileStore {
  writeAt(ref: ArtifactRef, position: number, data: Uint8Array): Promise<void>;
}
export function hasPositionedWrites(files: FileStore): files is PositionedFileStore {
  return hasChunks(files) && typeof files.writeAt === 'function';
}
export function writeEnd(position: number, length: number): number {
  const end = position + length;
  if (!Number.isSafeInteger(position) || position < 0 || !Number.isSafeInteger(end)) {
    throw { code: 'storage-required' };
  }
  return end;
}
export function hasChunks(files: FileStore): files is ChunkedFileStore {
  const value = files as Partial<ChunkedFileStore>;
  return ['readRange','begin','append','finish'].every(key => typeof value[key as keyof ChunkedFileStore] === 'function');
}
/** Preserve optional ports when attaching workspace ownership. */
export function ownedFiles(files: FileStore, add: (ref: ArtifactRef) => void, remove: (id: string) => void): FileStore {
  const owned: FileStore = {
    read: ref => files.read(ref),
    async write(data, meta) { const ref = await files.write(data, meta); add(ref); return ref; },
    async remove(id) { remove(id); await files.remove(id); },
  };
  if (hasChunks(files)) Object.assign(owned, {
    readRange: (ref: ArtifactRef, offset: number, length: number) => files.readRange(ref, offset, length),
    async begin(meta: { type: string; name: string }) { const ref = await files.begin(meta); add(ref); return ref; },
    append: (ref: ArtifactRef, data: Uint8Array) => files.append(ref, data),
    finish: (ref: ArtifactRef) => files.finish(ref),
  });
  if (hasPositionedWrites(files)) Object.assign(owned, {
    writeAt: (ref: ArtifactRef, position: number, data: Uint8Array) => files.writeAt(ref, position, data),
  });
  return owned;
}
