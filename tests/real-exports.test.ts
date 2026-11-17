// Files written by real applications (macOS TextEdit engine, LibreOffice), not by this project's own code.
// expected/*.md were reviewed by hand; a change here means the converter's output on real files changed.
import { expect, it, vi } from 'vitest';
import { existsSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { MemoryFileStore, StaticEntitlements } from '@repo/core/memory';
import type { EngineContext } from '@repo/core/contract';
import { detectFileType } from '../packages/core/src/detect';
import { engine } from '../packages/tools/doc-text/src/engine';

const folder = 'packages/tools/doc-text/fixtures/real-exports';
const files = readdirSync(folder).filter(name => /\.(rtf|odt|epub|docx|pptx)$/.test(name)).sort();
it('has the corpus', () => expect(files.length).toBeGreaterThanOrEqual(7));
it.each(files)('converts %s as reviewed', async name => {
  const bytes = new Uint8Array(readFileSync(join(folder, name))), type = detectFileType(bytes.subarray(0, 64), name);
  const ctx = { files: new MemoryFileStore(), entitlements: new StaticEntitlements(), capabilities: { tier: 'minimal', supported: [], hardwareConcurrency: 1 }, signal: { aborted: false }, report: vi.fn() } as unknown as EngineContext;
  const result = await engine.operations.tomd!({ inputs: [await ctx.files.write(bytes, { name, type })], params: {} }, ctx);
  const output = result.outputs.find(item => item.type === 'text/markdown') ?? result.outputs[0]!, text = new TextDecoder().decode(await ctx.files.read(output));
  const expected = join(folder, 'expected', name + '.md');
  if (process.env.UPDATE_REAL_EXPORTS === '1' || !existsSync(expected)) { if (process.env.UPDATE_REAL_EXPORTS !== '1') throw new Error(`Missing reviewed output: ${expected}`); writeFileSync(expected, text); }
  expect(text).toBe(readFileSync(expected, 'utf8'));
});
