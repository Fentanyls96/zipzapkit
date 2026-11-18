// Planner's acceptance test: statements saved with an open password (invented data).
import { describe, expect, it } from 'vitest';
import { readFile } from 'node:fs/promises';
import { engine } from '../packages/tools/bank-pdf-to-excel/src/engine/index';
import { manifest } from '../packages/tools/bank-pdf-to-excel/src/manifest';
import { MemoryFileStore, RejectingAssetLoader, StaticEntitlements } from '../packages/core/src/platform/memory';
import type { EngineContext, JsonValue } from '../packages/core/src/contract';

const fixtures = 'packages/tools/bank-pdf-to-excel/fixtures';
const password = 'Fixture-2026';
function context(): EngineContext {
  return { files: new MemoryFileStore(), assets: new RejectingAssetLoader(), entitlements: new StaticEntitlements(), capabilities: { supported: [], tier: 'minimal', hardwareConcurrency: 1 }, signal: { aborted: false }, report() {} } as unknown as EngineContext;
}
async function run(operation: 'parse' | 'inspect', file: string, params: Record<string, JsonValue>) {
  const ctx = context();
  const input = await ctx.files.write(new Uint8Array(await readFile(`${fixtures}/${file}`)), { type: 'application/pdf', name: 'statement.pdf' });
  const result = await engine.operations[operation]!({ inputs: [input], params }, ctx);
  const text = new TextDecoder().decode(await ctx.files.read(result.outputs[0]!));
  return { result, text, data: JSON.parse(text) as { rows?: unknown[]; checkSummary?: { status: string } } };
}
const plain = () => run('parse', 'generated/signed.pdf', { dateOrder: 'auto' });

describe('password-protected statements', () => {
  it.each(['aes256', 'aes128'])('%s: asks for the password instead of calling the file unreadable', async name => {
    await expect(run('parse', `layouts/locked/${name}.pdf`, { dateOrder: 'auto' })).rejects.toMatchObject({ code: 'password-required' });
    await expect(run('parse', `layouts/locked/${name}.pdf`, { dateOrder: 'auto', password: '' })).rejects.toMatchObject({ code: 'password-required' });
    await expect(run('inspect', `layouts/locked/${name}.pdf`, {})).rejects.toMatchObject({ code: 'password-required' });
  });
  it.each(['aes256', 'aes128'])('%s: a wrong password is reported as wrong', async name => {
    await expect(run('parse', `layouts/locked/${name}.pdf`, { dateOrder: 'auto', password: 'not-this-one' })).rejects.toMatchObject({ code: 'wrong-password' });
    await expect(run('inspect', `layouts/locked/${name}.pdf`, { password: 'not-this-one' })).rejects.toMatchObject({ code: 'wrong-password' });
  });
  it.each(['aes256', 'aes128'])('%s: the right password gives the same table as the unprotected statement', async name => {
    const [locked, open] = await Promise.all([run('parse', `layouts/locked/${name}.pdf`, { dateOrder: 'auto', password }), plain()]);
    expect(locked.data).toEqual(open.data);
    expect(locked.data.rows).toHaveLength(12);
    expect(locked.data.checkSummary?.status).toBe(open.data.checkSummary?.status);
    expect(locked.text).not.toContain(password);
    expect(JSON.stringify(locked.result)).not.toContain(password);
    const pages = await run('inspect', `layouts/locked/${name}.pdf`, { password });
    expect(pages.text).not.toContain(password);
    expect(pages.text).toEqual((await run('inspect', 'generated/signed.pdf', {})).text);
  });
  it('a statement that only restricts printing or copying opens without any password', async () => {
    const open = await plain();
    expect((await run('parse', 'layouts/locked/owner-only.pdf', { dateOrder: 'auto' })).data).toEqual(open.data);
    // A password left over from another file in the same batch must not block a file that needs none.
    expect((await run('parse', 'layouts/locked/owner-only.pdf', { dateOrder: 'auto', password: 'not-this-one' })).data).toEqual(open.data);
    expect((await run('parse', 'generated/signed.pdf', { dateOrder: 'auto', password: 'not-this-one' })).data).toEqual(open.data);
  });
  it('a damaged file is still reported as unreadable, with or without a password', async () => {
    const ctx = context();
    const input = await ctx.files.write(new TextEncoder().encode('%PDF-1.7\nnot a pdf'), { type: 'application/pdf', name: 'broken.pdf' });
    await expect(engine.operations.parse!({ inputs: [input], params: { dateOrder: 'auto' } }, ctx)).rejects.toMatchObject({ code: 'invalid-pdf' });
    await expect(engine.operations.parse!({ inputs: [input], params: { dateOrder: 'auto', password } }, ctx)).rejects.toMatchObject({ code: 'invalid-pdf' });
  });
  it('the manifest declares the password as an option that can never come from the URL, with wording for both errors', () => {
    for (const id of ['parse', 'inspect']) {
      const spec = manifest.operations.find(operation => operation.id === id)!.params.password;
      expect(spec).toMatchObject({ type: 'string', default: '', url: false });
    }
    const messages = manifest.content.en!.errorMessages as Record<string, string>;
    expect(messages['password-required']).toBeTruthy();
    expect(messages['wrong-password']).toBeTruthy();
    expect(messages['invalid-pdf']).not.toMatch(/unencrypted/i);
    expect(JSON.stringify(manifest.content.en)).toMatch(/password/i);
  });
});
