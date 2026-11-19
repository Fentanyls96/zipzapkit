import { toolCatalog } from './catalog-base';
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
const runtimes: Record<string, Pick<ToolRegistration, 'loadWorkspace' | 'createWorker' | 'connectPlatform'>> = {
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
export const registry: ToolRegistration[] = toolCatalog.map(entry => {
  const runtime = runtimes[entry.manifest.id];
  if (!runtime) throw new Error(`Missing workspace registration: ${entry.manifest.id}`);
  return { ...entry, ...runtime };
});
export const categories = (['documents','images','media','cad-data'] as const).filter(category => toolCatalog.some(entry => entry.manifest.category === category));
export { toolRoutes } from './catalog-base';
