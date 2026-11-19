import { getBrowserFileStore } from '@repo/core/browser';
import type { ArtifactRef, FileStore } from '@repo/core/contract';
import { MemoryFileStore } from '@repo/core/memory';

export type WorkspaceFiles = FileStore & {
  ready?: Promise<void>;
  blob?(ref: ArtifactRef): Promise<Blob>;
  importFile?(file: File, type: string, cancelled: () => boolean, memoryOnly?: boolean): Promise<ArtifactRef>;
  /** In-memory side store (OPFS store only); image tools keep decoded inputs here. */
  transient?: FileStore;
};

let textFiles: WorkspaceFiles | undefined;

export function workspaceFiles(toolId: string, memoryOnly = false): WorkspaceFiles {
  if (memoryOnly) return new MemoryFileStore();
  // Text batches can be larger than the emergency memory fallback for OPFS.
  // Keep those archives in memory along with the individual files.
  if (toolId === 'text-kit') return textFiles ??= new MemoryFileStore(Infinity);
  return getBrowserFileStore();
}

export async function importWorkspaceFile(files: WorkspaceFiles, file: File, type: string, cancelled: () => boolean) {
  // Keep pictures and media input as local File snapshots. Media outputs still use OPFS.
  if (files.importFile) return files.importFile(file, type, cancelled, /^(image|audio|video)\//.test(type));
  const buffer = await file.arrayBuffer();
  if (cancelled()) throw { code: 'cancelled' };
  return files.write(new Uint8Array(buffer), { type, name: file.webkitRelativePath || file.name });
}
