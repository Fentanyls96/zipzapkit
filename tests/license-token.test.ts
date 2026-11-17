import { Worker } from 'node:worker_threads';
import { execFileSync } from 'node:child_process';
import { mkdir, mkdtemp, readFile, rm, stat } from 'node:fs/promises';
import { resolve } from 'node:path';
import { build } from 'esbuild';
import { describe, expect, it } from 'vitest';
import { base64url, fromBase64url, importPrivateKey, importPublicKey, signToken, TOKEN_TTL_SECONDS, verifyToken, type LicenseClaims } from '@repo/license';
import { verifyLicense } from '../apps/web/src/license';

async function setup() {
  const keys = await crypto.subtle.generateKey('Ed25519', true, ['sign', 'verify']) as CryptoKeyPair;
  const claims: LicenseClaims = { licenseId: 'license-test', features: ['redact'], installId: 'test-install', issuedAt: 1_800_000_000, expiresAt: 1_800_000_000 + TOKEN_TTL_SECONDS };
  return { keys, claims, token: await signToken(claims, keys.privateKey) };
}

describe('portable signed license tokens', () => {
  it('round-trips PKCS8/SPKI keys and rejects another public key or changed claims', async () => {
    const { keys, claims, token } = await setup();
    const privateKey = await importPrivateKey(base64url(new Uint8Array(await crypto.subtle.exportKey('pkcs8', keys.privateKey))));
    const publicKey = await importPublicKey(base64url(new Uint8Array(await crypto.subtle.exportKey('spki', keys.publicKey))));
    expect(await verifyToken(await signToken(claims, privateKey), publicKey, { installId: claims.installId, now: claims.issuedAt })).toEqual(claims);
    const other = await setup();
    await expect(verifyToken(token, other.keys.publicKey, { installId: claims.installId, now: claims.issuedAt })).rejects.toThrow('invalid-token');
    const [h, , s] = token.split('.');
    const changed = `${h}.${base64url(new TextEncoder().encode(JSON.stringify({ ...claims, installId: 'other-install' })))}.${s}`;
    await expect(verifyToken(changed, publicKey, { installId: 'other-install', now: claims.issuedAt })).rejects.toThrow('invalid-token');
  });

  it('rejects expiration at the exact boundary, future issuance and wrong install', async () => {
    const { keys, claims, token } = await setup();
    for (const expected of [{ installId: claims.installId, now: claims.expiresAt },
      { installId: claims.installId, now: claims.issuedAt - 1 }, { installId: 'another-install', now: claims.issuedAt }]) {
      await expect(verifyToken(token, keys.publicKey, expected)).rejects.toThrow('invalid-token');
    }
  });

  it('rejects unsigned tokens, algorithm substitutions, malformed encodings and excessive lifetimes', async () => {
    const { keys, claims, token } = await setup();
    const [h, p, s] = token.split('.');
    const invalid = ['', 'a.b', `${h}.${p}.`, `${h}.${p}.${s}=`, `${h}.${p}.${s}.extra`,
      `${base64url(new TextEncoder().encode('{"alg":"none","typ":"JWT"}'))}.${p}.${s}`, 'x'.repeat(8193)];
    for (const value of invalid) await expect(verifyToken(value, keys.publicKey, { installId: claims.installId, now: claims.issuedAt })).rejects.toThrow('invalid-token');
    for (const changes of [{ expiresAt: claims.issuedAt + TOKEN_TTL_SECONDS + 1 }, { expiresAt: claims.issuedAt },
      { issuedAt: 1.5 }, { features: ['redact', 'redact'] }, { features: ['INVALID FEATURE'] },
      { passExpiresAt: claims.expiresAt - 1 }, { passExpiresAt: 1.5 }]) {
      await expect(signToken({ ...claims, ...changes }, keys.privateKey)).rejects.toThrow('invalid-claims');
    }
    // Even a valid signature does not excuse invalid claims.
    const payload = base64url(new TextEncoder().encode(JSON.stringify({ ...claims, expiresAt: claims.expiresAt + 1 })));
    const input = `${h}.${payload}`;
    const signature = base64url(new Uint8Array(await crypto.subtle.sign('Ed25519', keys.privateKey, new TextEncoder().encode(input))));
    await expect(verifyToken(`${input}.${signature}`, keys.publicKey, { installId: claims.installId, now: claims.issuedAt })).rejects.toThrow('invalid-token');
    for (const invalidBase64 of ['abc=', 'a+b', '_', 'AB']) expect(() => fromBase64url(invalidBase64)).toThrow();
  });

  it('provides expiry-aware entitlements to the web app with only a public key', async () => {
    const { keys, claims, token } = await setup();
    const publicKey = base64url(new Uint8Array(await crypto.subtle.exportKey('spki', keys.publicKey)));
    let now = claims.issuedAt;
    const license = await verifyLicense(token, publicKey, claims.installId, () => now);
    expect(license.entitlements.has('redact')).toBe(true);
    expect(license.entitlements.has('unknown')).toBe(false);
    now = claims.expiresAt;
    expect(license.entitlements.has('redact')).toBe(false);
  });

  it('verifies a browser-targeted bundle in a separate worker with no private key', async () => {
    const { keys, claims, token } = await setup();
    const result = await build({ entryPoints: ['packages/license/src/index.ts'], bundle: true, write: false, format: 'esm', platform: 'browser', target: 'es2022' });
    const source = result.outputFiles[0]!.text;
    expect(source).not.toMatch(/node:|\bBuffer\b|\bwindow\b|\bdocument\b/);
    const publicKey = base64url(new Uint8Array(await crypto.subtle.exportKey('spki', keys.publicKey)));
    const worker = new Worker(new URL('./helpers/license-worker.mjs', import.meta.url), {
      workerData: { source, publicKey, token, installId: claims.installId, now: claims.issuedAt },
    });
    const verified = await new Promise<LicenseClaims>((resolveValue, reject) => {
      worker.once('message', resolveValue);
      worker.once('error', reject);
      worker.once('exit', code => { if (code !== 0) reject(new Error(`worker-exit-${code}`)); });
    });
    expect(verified).toEqual(claims);
    await worker.terminate();
  });
});

it('generates a local dev key file with restrictive permissions and refuses to overwrite it', async () => {
  const cwd = await mkdtemp(resolve('.dev-key-test-'));
  try {
    await mkdir(resolve(cwd, 'workers/gateway'), { recursive: true });
    const script = resolve('scripts/license-dev-key.mjs');
    const output = execFileSync(process.execPath, [script], { cwd, encoding: 'utf8' });
    const path = resolve(cwd, 'workers/gateway/.dev.vars');
    const content = await readFile(path, 'utf8');
    expect((await stat(path)).mode & 0o777).toBe(0o600);
    const values = Object.fromEntries(content.trim().split('\n').map(line => {
      const match = /^(\w+)="([A-Za-z0-9_-]+)"$/.exec(line)!;
      return [match[1], match[2]];
    })) as Record<string, string>;
    expect(output).not.toContain(values.LICENSE_PRIVATE_KEY);
    const privateKey = await importPrivateKey(values.LICENSE_PRIVATE_KEY!);
    const publicKey = await importPublicKey(values.LICENSE_PUBLIC_KEY!);
    const { claims } = await setup();
    expect(await verifyToken(await signToken(claims, privateKey), publicKey, { installId: claims.installId, now: claims.issuedAt })).toEqual(claims);
    expect(() => execFileSync(process.execPath, [script], { cwd, stdio: 'pipe' })).toThrow();
    expect(await readFile(path, 'utf8')).toBe(content);
  } finally { await rm(cwd, { recursive: true, force: true }); }
});
