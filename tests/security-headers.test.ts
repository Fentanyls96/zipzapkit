import { expect, it } from 'vitest';
import { createHash } from 'node:crypto';
import { mkdtemp, mkdir, readFile, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
// @ts-expect-error build script without types
import { inlineScriptHashes, writeHeaders } from '../scripts/write-headers.mjs';

const sha = (text: string) => createHash('sha256').update(text).digest('base64');
it('hashes executable inline scripts only', () => {
  const html = '<script type="application/ld+json">{"a":1}</script><script src="/a.js"></script><script>run()</script><script type="module">go()</script>';
  expect(inlineScriptHashes(html)).toEqual([sha('run()'), sha('go()')]);
});
it('writes one strict policy that allows the inline scripts found in every page', async () => {
  const dist = await mkdtemp(join(tmpdir(), 'headers-')); await mkdir(join(dist, 'tool'));
  await writeFile(join(dist, 'index.html'), '<script>one()</script>'); await writeFile(join(dist, 'tool', 'index.html'), '<script>one()</script><script>two()</script>');
  expect(await writeHeaders(dist)).toBe(2);
  const text = await readFile(join(dist, '_headers'), 'utf8'), policy = /Content-Security-Policy: (.+)/.exec(text)![1]!, scripts = /script-src ([^;]+)/.exec(policy)![1]!;
  expect(text.startsWith('/*\n')).toBe(true);
  expect(scripts).toContain(`'sha256-${sha('one()')}'`); expect(scripts).toContain(`'sha256-${sha('two()')}'`);
  expect(scripts).not.toContain('unsafe-inline'); expect(scripts).not.toMatch(/'unsafe-eval'/); expect(scripts).not.toMatch(/https?:|\*/);
  for (const part of ["default-src 'self'", "object-src 'none'", "frame-ancestors 'none'", "base-uri 'self'"]) expect(policy).toContain(part);
  for (const header of ['X-Content-Type-Options: nosniff', 'X-Frame-Options: DENY', 'Referrer-Policy: strict-origin-when-cross-origin']) expect(text).toContain(header);
});
