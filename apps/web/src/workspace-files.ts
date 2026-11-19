import { getBrowserFileStore } from '@repo/core/browser';
import type { ArtifactRef, FileStore } from '@repo/core/contract';
import { MemoryFileStore } from '@repo/core/memory';

export type WorkspaceFiles = FileStore & {
  ready?: Promise<void>;
  blob?(ref: ArtifactRef): Promise<Blob>;
  importFile?(file: File, type: string, cancelled: () => boolean): Promise<ArtifactRef>;
};

let textFiles: WorkspaceFiles | undefined;

export function workspaceFiles(toolId: string): WorkspaceFiles {
  // Text batches can be larger than the emergency memory fallback for OPFS.
  // Keep those archives in memory along with the individual files.
  if (toolId === 'text-kit') return textFiles ??= new MemoryFileStore(Infinity);
  return getBrowserFileStore();
}

export async function importWorkspaceFile(files: WorkspaceFiles, file: File, type: string, cancelled: () => boolean) {
  if (files.importFile) return files.importFile(file, type, cancelled);
  const buffer = await file.arrayBuffer();
  if (cancelled()) throw { code: 'cancelled' };
  return files.write(new Uint8Array(buffer), { type, name: file.webkitRelativePath || file.name });
}
