// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { readFileSync } from 'node:fs';
import { vi, afterEach, expect, it } from 'vitest';
import { InputVideoTrack } from 'mediabunny';
import { MemoryFileStore, NoopTelemetry, RejectingAssetLoader, StaticEntitlements } from '@repo/core/memory';
import type { EngineContext, OperationResult, WorkspaceHost } from '@repo/core/contract';
import { engine } from '../packages/tools/media-kit/src/engine';
import { manifest } from '../packages/tools/media-kit/src/manifest';
import Workspace from '../packages/tools/media-kit/src/ui/Workspace';

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

it.each([
  { browser: 'Firefox desktop', audioEncoder: true, alternative: true },
  { browser: 'Safari 18', audioEncoder: false, alternative: false },
])('$browser probes video and audio separately and offers supported formats only', async ({ audioEncoder, alternative }) => {
  const simulatedProcess = Object.create(process, { versions: { value: { ...process.versions, node: undefined } } });
  vi.stubGlobal('process', simulatedProcess);
  vi.stubGlobal('VideoEncoder', { isConfigSupported: async () => ({ supported: true }) });
  vi.stubGlobal('AudioEncoder', audioEncoder ? {
    isConfigSupported: async ({ codec }: { codec: string }) => ({ supported: codec === 'opus' }),
  } : undefined);
  vi.spyOn(InputVideoTrack.prototype, 'canDecode').mockResolvedValue(true);
  const files = new MemoryFileStore();
  const entitlements = new StaticEntitlements();
  const ctx: EngineContext = {
    files, entitlements, assets: new RejectingAssetLoader(),
    capabilities: { supported: [], tier: 'minimal', hardwareConcurrency: 1 }, signal: { aborted: false }, report() {},
  };
  const input = await files.write(new Uint8Array(readFileSync('packages/tools/media-kit/fixtures/gop-av.mov')), {
    name: 'video.mov', type: 'video/quicktime',
  });
  const write = vi.spyOn(files, 'begin');
  const params = { videoFormat: 'mp4' };
  await expect(engine.operations.convert!({ inputs: [input], params }, ctx)).rejects.toMatchObject({ code: 'audio-encode-unavailable' });
  expect(write).not.toHaveBeenCalled();
  const { summary } = await engine.operations.capabilities!({ inputs: [input], params: {} }, ctx);
  expect(summary).toMatchObject({
    encode: { aac: false, opus: alternative },
    video: { mp4: 'audio-encode-unavailable', webm: alternative ? null : 'audio-encode-unavailable' },
    extract: { aac: 'audio-encode-unavailable', opus: alternative ? null : 'audio-encode-unavailable' },
  });
  const withAac = await files.write(new Uint8Array(readFileSync('packages/tools/media-kit/fixtures/gop-aac.mp4')), {
    name: 'video.mp4', type: 'video/mp4',
  });
  const copyProbe = await engine.operations.capabilities!({ inputs: [withAac], params: {} }, ctx);
  expect(copyProbe.summary).toMatchObject({ encode: { aac: false }, video: { mp4: null } });
  const host: WorkspaceHost = {
    manifest, locale: 'en', initialParams: params, inputs: [input], intakeSource: 'drop',
    files, entitlements, telemetry: new NoopTelemetry(),
    reset: vi.fn(), download: vi.fn(), requestUnlock: async () => false,
    run: vi.fn(async (operation, request): Promise<OperationResult> => {
      if (operation === 'capabilities') return { outputs: [], summary: summary! };
      if (operation === 'inspect') return engine.operations.inspect!(request, ctx);
      return { outputs: [input] };
    }),
  };
  const action = manifest.actions.find(action => action.id === 'convert-video-to-mp4')!;
  render(<Workspace host={host} action={action} />);
  await screen.findByText(manifest.content.en.ui['missing.mp4Audio']!);
  expect(screen.queryByRole('radio', { name: /^MP4/ })).toBeNull();
  expect(!!screen.queryByRole('radio', { name: /^WebM/ })).toBe(alternative);
  const convert = screen.getByRole<HTMLButtonElement>('button', { name: 'Convert video' });
  expect(convert.disabled).toBe(!alternative);
  if (alternative) {
    fireEvent.click(convert);
    await waitFor(() => expect(host.run).toHaveBeenCalledWith('convert', {
      inputs: [input], params: { videoFormat: 'webm' },
    }, expect.any(Function)));
  }
});
