import { signToken, verifyToken, TOKEN_TTL_SECONDS } from '@repo/license';
import { StoreError, type Clock, type HumanCheck, type License, type LicenseStore, type PaymentProvider, type RateLimiter } from './ports';
import { codeHash, constantTimeEqual, generateCode, normalizeCode, privateRateKey } from './security';
import { findSku } from './skus';

export interface GatewayDependencies {
  provider: PaymentProvider;
  store: LicenseStore;
  humanCheck: HumanCheck;
  clock: Clock;
  rateLimiter: RateLimiter;
  privateKey: CryptoKey;
  publicKey: CryptoKey;
  rateLimitSecret: string;
  siteOrigin: string;
}
class HttpError extends Error {
  constructor(readonly status: number, readonly code: string) { super(code); }
}
function field(body: Record<string, unknown>, name: string, max = 256): string {
  const value = body[name];
  if (typeof value !== 'string' || !value.length || value.length > max) throw new HttpError(400, 'invalid-request');
  return value;
}
function install(body: Record<string, unknown>): string {
  const value = field(body, 'installId', 128);
  if (!/^[a-zA-Z0-9_-]{8,128}$/.test(value)) throw new HttpError(400, 'invalid-request');
  return value;
}
async function readBody(request: Request, max: number): Promise<string> {
  if (request.headers.get('content-type')?.split(';')[0]?.trim().toLowerCase() !== 'application/json') throw new HttpError(415, 'json-required');
  if (Number(request.headers.get('content-length')) > max) throw new HttpError(413, 'body-too-large');
  const reader = request.body?.getReader();
  if (!reader) throw new HttpError(400, 'invalid-request');
  const chunks: Uint8Array[] = [];
  let size = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > max) { await reader.cancel(); throw new HttpError(413, 'body-too-large'); }
      chunks.push(value);
    }
  } finally { reader.releaseLock(); }
  const bytes = new Uint8Array(size);
  let offset = 0;
  for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.length; }
  try { return new TextDecoder('utf-8', { fatal: true }).decode(bytes); }
  catch { throw new HttpError(400, 'invalid-request'); }
}
function parseBody(raw: string): Record<string, unknown> {
  try {
    const result: unknown = JSON.parse(raw);
    if (typeof result !== 'object' || result === null || Array.isArray(result)) throw new Error();
    return result as Record<string, unknown>;
  } catch { throw new HttpError(400, 'invalid-request'); }
}

export function createGateway(deps: GatewayDependencies): { fetch(request: Request): Promise<Response> } {
  const origin = new URL(deps.siteOrigin);
  if (origin.origin !== deps.siteOrigin || !['https:', 'http:'].includes(origin.protocol)) throw new Error('invalid-site-origin');
  async function issue(license: License, installId: string, now: number): Promise<{ token: string }> {
    return { token: await signToken({ licenseId: license.id, features: license.features, installId,
      issuedAt: now, expiresAt: Math.min(now + TOKEN_TTL_SECONDS, license.expiresAt), passExpiresAt: license.expiresAt }, deps.privateKey) };
  }
  return {
    async fetch(request: Request): Promise<Response> {
      const requestOrigin = request.headers.get('origin');
      const headers = new Headers({ 'content-type': 'application/json', 'cache-control': 'no-store', 'x-content-type-options': 'nosniff', vary: 'Origin' });
      if (requestOrigin === deps.siteOrigin) headers.set('access-control-allow-origin', deps.siteOrigin);
      const response = (value: unknown, status = 200): Response => new Response(status === 204 ? null : JSON.stringify(value), { status, headers });
      try {
        if (requestOrigin !== null && requestOrigin !== deps.siteOrigin) throw new HttpError(403, 'origin-denied');
        const path = new URL(request.url).pathname;
        if (!['/checkout', '/webhook', '/redeem', '/refresh'].includes(path)) throw new HttpError(404, 'not-found');
        if (request.method === 'OPTIONS') {
          if (requestOrigin !== deps.siteOrigin || request.headers.get('access-control-request-method') !== 'POST' ||
            (request.headers.get('access-control-request-headers') ?? '').split(',').some(h => h.trim() && h.trim().toLowerCase() !== 'content-type')) throw new HttpError(403, 'origin-denied');
          headers.set('access-control-allow-methods', 'POST');
          headers.set('access-control-allow-headers', 'Content-Type');
          return response(null, 204);
        }
        if (request.method !== 'POST') { headers.set('allow', 'POST, OPTIONS'); throw new HttpError(405, 'method-not-allowed'); }
        const now = deps.clock.now();
        if (path === '/checkout' || path === '/redeem') {
          // Only Cloudflare's trusted header is used; X-Forwarded-For is never trusted.
          const key = await privateRateKey(deps.rateLimitSecret, request.headers.get('cf-connecting-ip') ?? 'unknown', now);
          if (!await deps.rateLimiter.allow(path === '/checkout' ? 'checkout' : 'redeem', key, now)) throw new HttpError(429, 'rate-limited');
        }
        const raw = await readBody(request, path === '/webhook' ? 65536 : 16384);
        if (path === '/webhook') {
          if (!await deps.provider.verifyWebhook(raw, request.headers, now)) throw new HttpError(401, 'invalid-signature');
          let event;
          try { event = deps.provider.parseEvent(raw); } catch { throw new HttpError(400, 'invalid-event'); }
          if (event === null) return response({ ignored: true });
          const checkout = await deps.store.getCheckout(event.checkoutId);
          const sku = findSku(event.sku);
          if (!checkout || !sku || checkout.sku !== sku.id || checkout.installId !== event.installId ||
            event.amountMinor !== sku.priceMinor || event.currency !== sku.currency) throw new HttpError(400, 'checkout-mismatch');
          const code = generateCode();
          const license: License = { id: crypto.randomUUID(), codeHash: await codeHash(code), features: [...sku.features],
            createdAt: now, expiresAt: now + sku.durationSeconds, revokedAt: null };
          await deps.store.recordPurchase({ provider: deps.provider.id, eventId: event.eventId, orderId: event.orderId,
            checkoutId: event.checkoutId, customerReference: event.customerReference, licenseId: license.id, createdAt: now }, license);
          // Fake-provider delivery receipt. The real adapter must arrange delivery/resend separately.
          return response({ licenseId: license.id, code });
        }
        const body = parseBody(raw);
        if (path === '/checkout') {
          const installId = install(body);
          const sku = findSku(field(body, 'sku'));
          if (!sku) throw new HttpError(400, 'unknown-sku');
          if (!await deps.humanCheck.verify(field(body, 'turnstileToken', 2048))) throw new HttpError(403, 'human-check-failed');
          const checkout = await deps.provider.createCheckout({ sku, installId });
          if (!checkout.checkoutId || checkout.checkoutId.length > 256 || new URL(checkout.url).protocol !== 'https:') throw new Error('invalid-provider-checkout');
          await deps.store.saveCheckout({ id: checkout.checkoutId, sku: sku.id, installId, createdAt: now });
          return response(checkout);
        }
        if (path === '/redeem') {
          const installId = install(body);
          if (Object.hasOwn(body, 'code') === Object.hasOwn(body, 'checkoutId')) throw new HttpError(400, 'invalid-request');
          let license: License | null;
          if (Object.hasOwn(body, 'code')) {
            const normalized = normalizeCode(field(body, 'code', 64));
            const hash = await codeHash(normalized ?? 'invalid-code');
            license = await deps.store.findByCodeHash(hash);
            const matches = constantTimeEqual(license?.codeHash ?? '0'.repeat(43), hash);
            if (!normalized || !matches) license = null;
          } else {
            const id = field(body, 'checkoutId');
            const checkout = await deps.store.getCheckout(id);
            license = await deps.store.findByCheckout(id);
            // A checkout receipt only redeems on the originating installation.
            if (checkout?.installId !== installId) license = null;
          }
          if (!license) throw new HttpError(401, 'license-invalid');
          return response(await issue(await deps.store.bind(license.id, installId, now), installId, now));
        }
        const installId = install(body);
        let claims;
        try { claims = await verifyToken(field(body, 'token', 8192), deps.publicKey, { installId, now }); }
        catch { throw new HttpError(401, 'invalid-token'); }
        return response(await issue(await deps.store.activeForInstall(claims.licenseId, installId, now), installId, now));
      } catch (error) {
        if (error instanceof HttpError) return response({ error: error.code }, error.status);
        if (error instanceof StoreError) return response({ error: error.code }, error.code === 'replay' ? 409 : error.code === 'rebind-limit' ? 429 : 401);
        // Never include provider responses, request bodies, identifiers or credentials in errors/logs.
        return response({ error: 'service-unavailable' }, 503);
      }
    },
  };
}
