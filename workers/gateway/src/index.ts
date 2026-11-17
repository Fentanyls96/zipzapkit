import { importPrivateKey, importPublicKey } from '@repo/license';
import { createGateway } from './app';
import { D1LicenseStore, type D1Database } from './adapters/d1';
import { EdgeRateLimiter, type RateLimitBinding } from './adapters/edge-rate-limiter';
import { FakeProvider } from './adapters/fake-provider';
import { TurnstileHumanCheck } from './adapters/turnstile';
import { systemClock } from './ports';

export interface Env {
  DB: D1Database;
  CHECKOUT_RATE_LIMIT: RateLimitBinding;
  REDEEM_RATE_LIMIT: RateLimitBinding;
  SITE_ORIGIN: string;
  PAYMENT_PROVIDER: 'fake';
  LICENSE_PUBLIC_KEY: string;
  LICENSE_PRIVATE_KEY: string;
  FAKE_WEBHOOK_SECRET: string;
  TURNSTILE_SECRET_KEY: string;
  RATE_LIMIT_SECRET: string;
}
const gateways = new WeakMap<Env, ReturnType<typeof initialize>>();
async function initialize(env: Env): Promise<ReturnType<typeof createGateway>> {
  if (env.PAYMENT_PROVIDER !== 'fake' || !env.DB || !env.CHECKOUT_RATE_LIMIT || !env.REDEEM_RATE_LIMIT ||
    !env.TURNSTILE_SECRET_KEY || typeof env.FAKE_WEBHOOK_SECRET !== 'string' || env.FAKE_WEBHOOK_SECRET.length < 32 ||
    typeof env.RATE_LIMIT_SECRET !== 'string' || env.RATE_LIMIT_SECRET.length < 32) throw new Error('missing-configuration');
  const [privateKey, publicKey] = await Promise.all([importPrivateKey(env.LICENSE_PRIVATE_KEY), importPublicKey(env.LICENSE_PUBLIC_KEY)]);
  const challenge = new TextEncoder().encode('license-key-pair-check');
  if (!await crypto.subtle.verify('Ed25519', publicKey, await crypto.subtle.sign('Ed25519', privateKey, challenge), challenge)) throw new Error('key-pair-mismatch');
  return createGateway({ provider: new FakeProvider(env.FAKE_WEBHOOK_SECRET), store: new D1LicenseStore(env.DB),
    rateLimiter: new EdgeRateLimiter(env.CHECKOUT_RATE_LIMIT, env.REDEEM_RATE_LIMIT),
    humanCheck: new TurnstileHumanCheck(env.TURNSTILE_SECRET_KEY, new URL(env.SITE_ORIGIN).hostname),
    clock: systemClock, privateKey, publicKey, rateLimitSecret: env.RATE_LIMIT_SECRET, siteOrigin: env.SITE_ORIGIN });
}
export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    try {
      let gateway = gateways.get(env);
      if (!gateway) { gateway = initialize(env); gateways.set(env, gateway); }
      return await (await gateway).fetch(request);
    } catch {
      gateways.delete(env);
      return Response.json({ error: 'service-unavailable' }, { status: 503, headers: { 'cache-control': 'no-store' } });
    }
  },
};
