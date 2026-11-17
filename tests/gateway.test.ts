import { afterEach, describe, expect, it, vi } from 'vitest';
import { base64url, importPublicKey, TOKEN_TTL_SECONDS, verifyToken } from '@repo/license';
import { manifest } from '../packages/tools/bank-pdf-to-excel/src/manifest';
import { createGateway } from '../workers/gateway/src/app';
import worker from '../workers/gateway/src/index';
import type { Env } from '../workers/gateway/src/index';
import { D1LicenseStore } from '../workers/gateway/src/adapters/d1';
import { EdgeRateLimiter } from '../workers/gateway/src/adapters/edge-rate-limiter';
import { FakeProvider } from '../workers/gateway/src/adapters/fake-provider';
import { MemoryClock, MemoryHumanCheck, MemoryLicenseStore, MemoryRateLimiter } from '../workers/gateway/src/adapters/memory';
import { TurnstileHumanCheck } from '../workers/gateway/src/adapters/turnstile';
import type { LicenseStore, RateLimiter } from '../workers/gateway/src/ports';
import { codeHash, constantTimeEqual, generateCode, normalizeCode } from '../workers/gateway/src/security';
import { skus } from '../workers/gateway/src/skus';
import { SqliteD1 } from './helpers/d1';

const siteOrigin = 'https://site.example.invalid';
const installId = 'install_00000001';
const sku = skus[0];
const disposers: (() => void)[] = [];
afterEach(() => { for (const dispose of disposers.splice(0)) dispose(); });

async function harness(kind: 'memory' | 'd1', limiter?: RateLimiter) {
  const db = kind === 'd1' ? new SqliteD1() : null;
  if (db) disposers.push(() => db.close());
  const store: LicenseStore = db ? new D1LicenseStore(db) : new MemoryLicenseStore();
  const keys = await crypto.subtle.generateKey('Ed25519', true, ['sign', 'verify']) as CryptoKeyPair;
  const clock = new MemoryClock(1_800_000_000);
  const provider = new FakeProvider('test-only-fake-webhook-secret-at-least-32-characters');
  const deps = { store, provider, clock, humanCheck: new MemoryHumanCheck(),
    rateLimiter: limiter ?? new MemoryRateLimiter({ checkout: 1000, redeem: 1000 }),
    privateKey: keys.privateKey, publicKey: keys.publicKey, rateLimitSecret: 'test-only-rate-key', siteOrigin };
  const gateway = createGateway(deps);
  function post(path: string, body: unknown, headers: Record<string, string> = {}, origin: string | null = siteOrigin) {
    return gateway.fetch(new Request(`https://gateway.example.invalid${path}`, { method: 'POST',
      headers: { 'content-type': 'application/json', 'cf-connecting-ip': '198.51.100.1', ...(origin ? { origin } : {}), ...headers }, body: JSON.stringify(body) }));
  }
  async function checkout() {
    const response = await post('/checkout', { sku: sku.id, installId, turnstileToken: 'test-human' });
    expect(response.status).toBe(200);
    return await response.json() as { checkoutId: string; url: string };
  }
  async function eventFor(checkoutId: string, overrides: Record<string, unknown> = {}) {
    const data = { type: 'checkout.completed', eventId: crypto.randomUUID(), orderId: crypto.randomUUID(),
      checkoutId, customerReference: 'fake-customer', sku: sku.id, installId, amountMinor: sku.priceMinor, currency: sku.currency, ...overrides };
    const raw = JSON.stringify(data);
    const headers = { 'fake-signature': await provider.signWebhook(raw, clock.now()) };
    const send = () => gateway.fetch(new Request('https://gateway.example.invalid/webhook', {
      method: 'POST', headers: { 'content-type': 'application/json', ...headers }, body: raw,
    }));
    return { raw, headers, data, send };
  }
  async function purchase() {
    const checkoutData = await checkout();
    const event = await eventFor(checkoutData.checkoutId);
    const response = await event.send();
    expect(response.status).toBe(200);
    const issued = await response.json() as { code: string; licenseId: string };
    return { ...issued, ...checkoutData, event };
  }
  async function redeem(code: string, id = installId) { return post('/redeem', { code, installId: id }); }
  async function tokenFor(code: string, id = installId) {
    const response = await redeem(code, id);
    expect(response.status).toBe(200);
    return (await response.json() as { token: string }).token;
  }
  return { db, deps, store, keys, clock, provider, gateway, post, checkout, eventFor, purchase, redeem, tokenFor };
}

describe.each(['memory', 'd1'] as const)('%s gateway', kind => {
  it('completes checkout → signed webhook → redeem → public-key verification → refresh', async () => {
    const h = await harness(kind);
    const purchase = await h.purchase();
    expect(new URL(purchase.url).hostname).toBe('checkout.example.invalid');
    expect(purchase.code).toMatch(/^ZZK-(?:[0-9A-HJKMNP-TV-Z]{4}-){2}[0-9A-HJKMNP-TV-Z]{4}$/);
    const token = await h.tokenFor(purchase.code);
    const publicOnly = await importPublicKey(base64url(new Uint8Array(await crypto.subtle.exportKey('spki', h.keys.publicKey))));
    const claims = await verifyToken(token, publicOnly, { installId, now: h.clock.now() });
    expect(claims).toEqual({ licenseId: purchase.licenseId, installId, features: sku.features, issuedAt: h.clock.now(), expiresAt: h.clock.now() + TOKEN_TTL_SECONDS, passExpiresAt: h.clock.now() + sku.durationSeconds });
    const license = await h.store.getLicense(purchase.licenseId);
    expect(license?.expiresAt).toBe(h.clock.now() + sku.durationSeconds);
    h.clock.advance(60);
    const refreshed = await h.post('/refresh', { token, installId });
    expect(refreshed.status).toBe(200);
    const next = (await refreshed.json() as { token: string }).token;
    expect((await verifyToken(next, publicOnly, { installId, now: h.clock.now() })).issuedAt).toBe(h.clock.now());
    expect(next).not.toBe(token);
  });

  it('redeems checkout receipts only on the originating install, after payment', async () => {
    const h = await harness(kind);
    const checkout = await h.checkout();
    expect((await h.post('/redeem', { checkoutId: checkout.checkoutId, installId })).status).toBe(401);
    const event = await h.eventFor(checkout.checkoutId);
    expect((await event.send()).status).toBe(200);
    expect((await h.post('/redeem', { checkoutId: checkout.checkoutId, installId: 'another_install' })).status).toBe(401);
    expect((await h.post('/redeem', { checkoutId: checkout.checkoutId, installId })).status).toBe(200);
  });

  it('requires the human check and a known SKU before creating a checkout', async () => {
    const h = await harness(kind);
    const create = vi.spyOn(h.provider, 'createCheckout');
    for (const turnstileToken of ['bad', '']) expect((await h.post('/checkout', { sku: sku.id, installId, turnstileToken })).status).toBe(turnstileToken ? 403 : 400);
    expect((await h.post('/checkout', { sku: 'unknown', installId, turnstileToken: 'test-human' })).status).toBe(400);
    expect(create).not.toHaveBeenCalled();
  });

  it('verifies signatures over exact bytes and rejects stale or missing signatures', async () => {
    const h = await harness(kind);
    const checkout = await h.checkout();
    const event = await h.eventFor(checkout.checkoutId);
    expect((await h.post('/webhook', event.data)).status).toBe(401);
    expect((await h.post('/webhook', { ...event.data, orderId: 'tampered' }, event.headers)).status).toBe(401);
    h.clock.advance(301);
    expect((await event.send()).status).toBe(401);
    expect(await h.store.findByCheckout(checkout.checkoutId)).toBeNull();
  });

  it('rejects replay and duplicate orders without issuing another license', async () => {
    const h = await harness(kind);
    const p = await h.purchase();
    expect((await p.event.send()).status).toBe(409);
    const duplicate = await h.eventFor(p.checkoutId, { orderId: p.event.data.orderId });
    expect((await duplicate.send()).status).toBe(409);
    expect((await h.store.findByCheckout(p.checkoutId))?.id).toBe(p.licenseId);
    const checkout = await h.checkout();
    const sameOrder = await h.eventFor(checkout.checkoutId, { orderId: p.event.data.orderId });
    expect((await sameOrder.send()).status).toBe(409);
    expect(await h.store.findByCheckout(checkout.checkoutId)).toBeNull();
    if (h.db) expect(h.db.sqlite.prepare('SELECT COUNT(*) AS n FROM licenses').get()?.n).toBe(1);
  });

  it('accepts only one of simultaneous webhook deliveries', async () => {
    const h = await harness(kind);
    const event = await h.eventFor((await h.checkout()).checkoutId);
    const responses = await Promise.all(Array.from({ length: 12 }, () => event.send()));
    expect(responses.filter(r => r.status === 200)).toHaveLength(1);
    expect(responses.filter(r => r.status === 409)).toHaveLength(11);
  });

  it('validates the signed payment against the server-created checkout', async () => {
    const h = await harness(kind);
    const checkout = await h.checkout();
    for (const overrides of [{ amountMinor: sku.priceMinor + 1 }, { currency: 'XXX' }, { sku: 'unknown' },
      { installId: 'another_install' }, { checkoutId: 'not-created-here' }]) {
      expect((await (await h.eventFor(checkout.checkoutId, overrides)).send()).status).toBe(400);
    }
    expect(await h.store.findByCheckout(checkout.checkoutId)).toBeNull();
    expect((await (await h.eventFor(checkout.checkoutId, { type: 'unrelated.event' })).send()).status).toBe(200);
    expect((await (await h.eventFor(checkout.checkoutId, { eventId: null })).send()).status).toBe(400);
  });

  it('rejects incorrect codes, malformed redeems and cross-install tokens', async () => {
    const h = await harness(kind);
    const p = await h.purchase();
    expect((await h.redeem(generateCode())).status).toBe(401);
    expect((await h.redeem('ZZK-invalid')).status).toBe(401);
    expect((await h.post('/redeem', { installId })).status).toBe(400);
    expect((await h.post('/redeem', { code: p.code, checkoutId: p.checkoutId, installId })).status).toBe(400);
    expect((await h.post('/redeem', { code: p.code, installId: '' })).status).toBe(400);
    const token = await h.tokenFor(p.code.toLowerCase());
    expect((await h.post('/refresh', { token, installId: 'another_install' })).status).toBe(401);
    expect((await h.post('/refresh', { token: `${token}x`, installId })).status).toBe(401);
  });

  it('rejects expired tokens, allows redeeming again and caps tokens at license expiry', async () => {
    const h = await harness(kind);
    const p = await h.purchase();
    const token = await h.tokenFor(p.code);
    h.clock.advance(TOKEN_TTL_SECONDS);
    expect((await h.post('/refresh', { token, installId })).status).toBe(401);
    await expect(verifyToken(token, h.keys.publicKey, { installId, now: h.clock.now() })).rejects.toThrow('invalid-token');
    expect((await h.redeem(p.code)).status).toBe(200);
    h.clock.time = (await h.store.getLicense(p.licenseId))!.expiresAt - 1;
    const lastToken = await h.tokenFor(p.code);
    expect((await verifyToken(lastToken, h.keys.publicKey, { installId, now: h.clock.now() })).expiresAt).toBe(h.clock.now() + 1);
    h.clock.advance(1);
    expect((await h.redeem(p.code)).status).toBe(401);
    expect((await h.post('/refresh', { token: lastToken, installId })).status).toBe(401);
  });

  it('rejects revoked licenses at redeem and refresh', async () => {
    const h = await harness(kind);
    const p = await h.purchase();
    const token = await h.tokenFor(p.code);
    await h.store.revokeLicense(p.licenseId, h.clock.now());
    expect((await h.redeem(p.code)).status).toBe(401);
    expect((await h.post('/refresh', { token, installId })).status).toBe(401);
  });

  it('evicts the oldest on the fourth install and prevents it from refreshing', async () => {
    const h = await harness(kind);
    const p = await h.purchase();
    const first = await h.tokenFor(p.code);
    for (const id of ['install_00000002', 'install_00000003']) { h.clock.advance(1); await h.tokenFor(p.code, id); }
    // Redeeming an existing installation does not make it newer or count as a rebind.
    await h.tokenFor(p.code);
    await h.tokenFor(p.code, 'install_00000004');
    expect((await h.store.bindings(p.licenseId)).map(b => b.installId)).toEqual(['install_00000002', 'install_00000003', 'install_00000004']);
    expect((await h.post('/refresh', { token: first, installId })).status).toBe(401);
  });

  it('allows five replacements per rolling day, then rolls back and resets at the boundary', async () => {
    const h = await harness(kind);
    const p = await h.purchase();
    for (let i = 0; i < 8; i++) expect((await h.redeem(p.code, `install_number_${i}`)).status).toBe(200);
    const before = await h.store.bindings(p.licenseId);
    expect((await h.redeem(p.code, 'install_number_8')).status).toBe(429);
    expect(await h.store.bindings(p.licenseId)).toEqual(before);
    expect((await h.redeem(p.code, 'install_number_7')).status).toBe(200);
    h.clock.advance(86400 - 1);
    expect((await h.redeem(p.code, 'install_number_8')).status).toBe(429);
    h.clock.advance(1);
    expect((await h.redeem(p.code, 'install_number_8')).status).toBe(200);
  });

  it('keeps the three-install/five-rebind limit under concurrent redeems', async () => {
    const h = await harness(kind);
    const p = await h.purchase();
    const responses = await Promise.all(Array.from({ length: 20 }, (_, i) => h.redeem(p.code, `parallel_install_${i}`)));
    expect(responses.filter(r => r.status === 200)).toHaveLength(8);
    expect(responses.filter(r => r.status === 429)).toHaveLength(12);
    const bindings = await h.store.bindings(p.licenseId);
    expect(bindings).toHaveLength(3);
    expect(new Set(bindings.map(b => b.installId)).size).toBe(3);
    // Active installs can still redeem when the replacement quota has been exhausted.
    for (const binding of bindings) expect((await h.redeem(p.code, binding.installId)).status).toBe(200);
  });

  it('does not count concurrent redeems on the same installation as replacements', async () => {
    const h = await harness(kind);
    const p = await h.purchase();
    const responses = await Promise.all(Array.from({ length: 12 }, () => h.redeem(p.code)));
    expect(responses.every(r => r.status === 200)).toBe(true);
    expect(await h.store.bindings(p.licenseId)).toEqual([{ installId, boundAt: h.clock.now() }]);
    for (let i = 0; i < 7; i++) expect((await h.redeem(p.code, `additional_install_${i}`)).status).toBe(200);
    expect((await h.redeem(p.code, 'additional_install_7')).status).toBe(429);
  });

  it('applies independent per-IP checkout and redeem limits without trusting forwarded IPs', async () => {
    const h = await harness(kind, new MemoryRateLimiter({ checkout: 1, redeem: 1 }));
    const p = await h.purchase();
    expect((await h.post('/checkout', { sku: sku.id, installId, turnstileToken: 'test-human' }, { 'x-forwarded-for': '203.0.113.2' })).status).toBe(429);
    expect((await h.post('/checkout', { sku: sku.id, installId, turnstileToken: 'test-human' }, { 'cf-connecting-ip': '203.0.113.2' })).status).toBe(200);
    expect((await h.redeem(p.code)).status).toBe(200);
    expect((await h.redeem(p.code)).status).toBe(429);
    h.clock.advance(60);
    expect((await h.redeem(p.code)).status).toBe(200);
  });

  it('restricts CORS, preflights and methods to the configured origin', async () => {
    const h = await harness(kind);
    const p = await h.purchase();
    const ok = await h.redeem(p.code);
    expect(ok.headers.get('access-control-allow-origin')).toBe(siteOrigin);
    expect(ok.headers.get('cache-control')).toBe('no-store');
    expect(ok.headers.get('vary')).toBe('Origin');
    for (const origin of ['https://evil.example.invalid', 'null', `${siteOrigin}.evil.invalid`]) {
      const response = await h.post('/redeem', { code: p.code, installId }, {}, origin);
      expect(response.status).toBe(403);
      expect(response.headers.has('access-control-allow-origin')).toBe(false);
    }
    const preflight = await h.gateway.fetch(new Request('https://gateway.example.invalid/redeem', { method: 'OPTIONS', headers: { origin: siteOrigin, 'access-control-request-method': 'POST', 'access-control-request-headers': 'content-type' } }));
    expect(preflight.status).toBe(204);
    expect(preflight.headers.get('access-control-allow-headers')).toBe('Content-Type');
    expect((await h.gateway.fetch(new Request('https://gateway.example.invalid/redeem', { method: 'OPTIONS', headers: { origin: siteOrigin, 'access-control-request-method': 'DELETE' } }))).status).toBe(403);
    for (const path of ['/checkout', '/redeem', '/refresh', '/webhook']) expect((await h.gateway.fetch(new Request(`https://gateway.example.invalid${path}?code=${p.code}`))).status).toBe(405);
    expect((await h.post('/missing', {})).status).toBe(404);
  });

  it('rejects malformed or oversized requests and does not leak internal errors', async () => {
    const h = await harness(kind);
    const raw = (body: string, contentType = 'application/json') => h.gateway.fetch(new Request('https://gateway.example.invalid/redeem', { method: 'POST', headers: { 'content-type': contentType }, body }));
    for (const body of ['{', 'null', '[]', '1']) expect((await raw(body)).status).toBe(400);
    expect((await raw('{}', 'text/plain')).status).toBe(415);
    expect((await raw('x'.repeat(16385))).status).toBe(413);
    vi.spyOn(h.deps.humanCheck, 'verify').mockRejectedValueOnce(new Error('private provider detail'));
    const failed = await h.post('/checkout', { sku: sku.id, installId, turnstileToken: 'test-human' });
    expect(failed.status).toBe(503);
    expect(await failed.text()).toBe('{"error":"service-unavailable"}');
  });
});

it('SKU grants exactly declared paid features; the gateway persists no email, raw IP or raw code', async () => {
  expect(sku.features.every(feature => manifest.features.some(f => f.id === feature && f.tier === 'paid'))).toBe(true);
  const h = await harness('d1');
  const checkout = await h.checkout();
  const response = await (await h.eventFor(checkout.checkoutId, { email: 'discarded@example.invalid' })).send();
  const { code } = await response.json() as { code: string };
  await h.redeem(code);
  const dump = ['checkouts', 'orders', 'licenses', 'bound_installs', 'rebinds'].map(table => h.db!.sqlite.prepare(`SELECT * FROM ${table}`).all());
  expect(JSON.stringify(dump)).not.toMatch(/discarded@|198\.51\.100|ZZK-/);
});

it('only passes opaque per-IP digests to a rate limiter', async () => {
  const allow = vi.fn(async () => true);
  const h = await harness('memory', { allow });
  await h.checkout();
  const first = allow.mock.calls[0] as unknown as [string, string, number];
  expect(first[1]).toMatch(/^[A-Za-z0-9_-]{43}$/);
  expect(first[1]).not.toContain('198.51.100.1');
  await h.checkout();
  expect((allow.mock.calls[1] as unknown as [string, string, number])[1]).toBe(first[1]);
  h.clock.advance(86400);
  await h.checkout();
  expect((allow.mock.calls[2] as unknown as [string, string, number])[1]).not.toBe(first[1]);
});

it('Turnstile validates action/hostname and fails closed on errors without forwarding the IP', async () => {
  const fetcher = vi.fn<typeof fetch>();
  const check = new TurnstileHumanCheck('test-secret', 'site.example.invalid', fetcher);
  for (const result of [{ success: true, hostname: 'site.example.invalid', action: 'checkout' },
    { success: false }, { success: true, hostname: 'attacker.invalid', action: 'checkout' },
    { success: true, hostname: 'site.example.invalid', action: 'elsewhere' }]) {
    fetcher.mockResolvedValueOnce(Response.json(result));
    expect(await check.verify('test-token')).toBe(result.success === true && result.hostname === 'site.example.invalid' && result.action === 'checkout');
  }
  fetcher.mockRejectedValueOnce(new Error('offline'));
  expect(await check.verify('test-token')).toBe(false);
  fetcher.mockResolvedValueOnce(new Response('oops', { status: 500 }));
  expect(await check.verify('test-token')).toBe(false);
  expect(fetcher.mock.calls[0]?.[0]).toBe('https://challenges.cloudflare.com/turnstile/v0/siteverify');
  expect(String(fetcher.mock.calls[0]?.[1]?.body)).not.toContain('remoteip');
});

it('uses the correct edge rate-limit binding', async () => {
  const checkout = { limit: vi.fn(async () => ({ success: false })) };
  const redeem = { limit: vi.fn(async () => ({ success: true })) };
  const limiter = new EdgeRateLimiter(checkout, redeem);
  expect(await limiter.allow('checkout', 'opaque-key', 0)).toBe(false);
  expect(await limiter.allow('redeem', 'other-key', 0)).toBe(true);
  expect(checkout.limit).toHaveBeenCalledWith({ key: 'opaque-key' });
  expect(redeem.limit).toHaveBeenCalledWith({ key: 'other-key' });
});

it('fails closed when the Worker has no configured bindings or secrets', async () => {
  expect((await worker.fetch(new Request('https://gateway.example.invalid/checkout'), {} as Env)).status).toBe(503);
});

it('generates sixty-bit codes and compares fixed-size digests without prefix exits', async () => {
  const code = generateCode();
  expect(normalizeCode(` ${code.toLowerCase()} `)).toBe(code);
  expect(normalizeCode('ZZK-IIII-IIII-IIII')).toBeNull();
  const hash = await codeHash(code);
  expect(constantTimeEqual(hash, hash)).toBe(true);
  expect(constantTimeEqual(hash, `!${hash.slice(1)}`)).toBe(false);
  expect(constantTimeEqual(hash, `${hash.slice(0, -1)}!`)).toBe(false);
  expect(constantTimeEqual('', '')).toBe(false);
});
