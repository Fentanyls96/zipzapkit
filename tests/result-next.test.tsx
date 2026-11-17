// @vitest-environment jsdom
import React from 'react';
import { webcrypto } from 'node:crypto';
import { afterEach, expect, it, vi } from 'vitest';
import { act, cleanup, render, screen } from '@testing-library/react';
import { MemoryFileStore } from '@repo/core/memory';
import type { ArtifactRef, ToolManifest, WorkspaceHost } from '@repo/core/contract';
import { manifest } from '../packages/tools/image-convert/src/manifest';
import ToolIsland from '../apps/web/src/components/ToolIsland';

const state = vi.hoisted(() => ({
  files: undefined as unknown as MemoryFileStore,
  worker: undefined as unknown as Worker,
  host: undefined as WorkspaceHost | undefined,
  targets: [] as ToolManifest[], outputs: [] as ArtifactRef[],
}));
vi.mock('@repo/core/browser', () => ({ getBrowserFileStore: () => state.files, detectCapabilities: async () => ({ supported: [], tier: 'minimal', hardwareConcurrency: 1 }) }));
vi.mock('@repo/core/runtime', async original => ({
  ...await original<object>(),
  createEngineClient: () => ({ run: async () => ({ outputs: state.outputs }), cancelAll() {}, dispose() {} }),
}));
vi.mock('../apps/web/src/registry', () => ({
  get registry() { return [{ manifest: { id: 'image-convert' }, createWorker: () => state.worker,
    loadWorkspace: async () => ({ default: ({ host }: { host: WorkspaceHost }) => { state.host = host; return <div data-testid="result-workspace" />; } }),
  }, ...state.targets.map(manifest => ({ manifest }))]; },
}));
vi.mock('../apps/web/src/license-browser', () => ({ getWebLicense: () => ({ start: async () => {}, getSnapshot: () => ({ features: [], expiresAt: null }), connectWorker: () => () => {}, has: () => false }) }));
afterEach(() => { cleanup(); vi.unstubAllGlobals(); vi.restoreAllMocks(); });

it('offers a compatible next tool after a successful result and removes suggestions on reset', async () => {
  vi.stubGlobal('crypto', webcrypto);
  state.files = Object.assign(new MemoryFileStore(), { ready: Promise.resolve() });
  const target = structuredClone(manifest); target.id = 'next-image'; target.content.en.title = 'Next image tool';
  state.targets = [target]; state.host = undefined;
  const worker = new EventTarget();
  state.worker = Object.assign(worker, { postMessage: (message: { kind: string }) => {
    if (message.kind === 'init') queueMicrotask(() => worker.dispatchEvent(new MessageEvent('message', { data: { kind: 'ready' } })));
  }, terminate() {} }) as unknown as Worker;
  HTMLDialogElement.prototype.close = vi.fn(); HTMLDialogElement.prototype.showModal = vi.fn();
  const input = await state.files.write(new Uint8Array([1]), { name: 'source.png', type: 'image/png' });
  state.outputs = [await state.files.write(new Uint8Array([2]), { name: 'result.png', type: 'image/png' })];
  render(<ToolIsland manifest={manifest} initialInputs={[input]} />);
  await screen.findByTestId('result-workspace');
  expect(screen.queryByRole('heading', { name: 'Next' })).toBeNull();
  await act(async () => { await state.host!.run('convert', { inputs: [input], params: {} }); });
  expect(screen.getByRole('link', { name: /^Next image tool/ }).getAttribute('href')).toBe('/next-image/');
  act(() => state.host!.reset());
  expect(screen.queryByRole('heading', { name: 'Next' })).toBeNull();
});
