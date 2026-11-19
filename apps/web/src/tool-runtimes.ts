import type { ToolManifest, WorkspaceHost } from '@repo/core/contract';
import type { ComponentType } from 'react';
import { exposeSvgRasterizer } from '@repo/core/browser';
export interface ToolRegistration {
  manifest: ToolManifest;
  errorCodes?: readonly string[];
  loadWorkspace(): Promise<{ default: ComponentType<{ host: WorkspaceHost }> }>;
  createWorker(): Worker;
  connectPlatform?(worker: Worker): () => void;
}
export const runtimes: Record<string, Pick<ToolRegistration, 'loadWorkspace' | 'createWorker' | 'connectPlatform'>> = {
  'qr-code': {
    loadWorkspace: () => import('@repo/qr-code/ui'),
    createWorker: () => new Worker(new URL('./workers/codes.ts', import.meta.url), { type: 'module' }),
  },
  'media-kit': {
    loadWorkspace: () => import('@repo/media-kit/ui'),
    createWorker: () => new Worker(new URL('./workers/media.ts', import.meta.url), { type: 'module' }),
  },
  'text-kit': {
    loadWorkspace: () => import('@repo/text-kit/ui'),
    createWorker: () => new Worker(new URL('./workers/text.ts', import.meta.url), { type: 'module' }),
  },
  'file-hash': {loadWorkspace:()=>import('@repo/file-hash/ui'),createWorker:()=>new Worker(new URL('./workers/checksums.ts',import.meta.url),{type:'module'})},
  'bank-pdf-to-excel': {
    loadWorkspace: () => import('@repo/bank-pdf-to-excel/ui'),
    createWorker: () => new Worker(new URL('./workers/bank.ts', import.meta.url), { type: 'module' }),
  },
  'pdf-kit': {
    loadWorkspace: () => import('@repo/pdf-kit/ui'),
    createWorker: () => new Worker(new URL('./workers/pdf.ts', import.meta.url), { type: 'module' }),
  },
  'sheet-kit': {
    loadWorkspace: () => import('@repo/sheet-kit/ui'),
    createWorker: () => new Worker(new URL('./workers/sheets.ts', import.meta.url), { type: 'module' }),
  },
  'zip-kit': {
    loadWorkspace: () => import('@repo/zip-kit/ui'),
    createWorker: () => new Worker(new URL('./workers/archives.ts', import.meta.url), { type: 'module' }),
  },
  'doc-text': {
    loadWorkspace: () => import('@repo/doc-text/ui'),
    createWorker: () => new Worker(new URL('./workers/documents.ts', import.meta.url), { type: 'module' }),
  },
  'image-convert': {
    connectPlatform: worker => exposeSvgRasterizer(worker),
    loadWorkspace: () => import('@repo/image-convert/ui'),
    createWorker: () => new Worker(new URL('./workers/images.ts', import.meta.url), { type: 'module' }),
  },
};
