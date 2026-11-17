import { afterEach, expect, it, vi } from 'vitest';
import { createGateway } from '../workers/gateway/src/app';
import { FakeProvider } from '../workers/gateway/src/adapters/fake-provider';
import { MemoryClock, MemoryHumanCheck, MemoryLicenseStore, MemoryRateLimiter } from '../workers/gateway/src/adapters/memory';
import { skus } from '@repo/gateway/skus';
import { licenseStorage, type WebLicense } from '../apps/web/src/license';
import { LicenseStorage, webLicenseHarness } from './helpers/web-license';

const ports: WebLicense[] = [];
afterEach(() => { for (const port of ports.splice(0)) port.dispose(); });

it('wires the web port to the in-process fake gateway: checkout → webhook → automatic return redemption → continue → refresh → revoke', async () => {
  const h = await webLicenseHarness();
  const clock = new MemoryClock(h.clock.now), store = new MemoryLicenseStore();
  const provider = new FakeProvider('test-only-web-integration-webhook-secret');
  const gateway = createGateway({ clock, store, provider, humanCheck: new MemoryHumanCheck(), rateLimiter: new MemoryRateLimiter(),
    privateKey: h.keys.privateKey, publicKey: h.keys.publicKey, rateLimitSecret: 'test-only-rate-secret', siteOrigin: 'https://site.example.invalid' });
  const fetcher = vi.fn<typeof fetch>((input, init) => gateway.fetch(new Request(input, {
    ...init, headers: { ...init?.headers, origin: 'https://site.example.invalid' },
  })));
  const port = h.create({ fetch: fetcher }); ports.push(port);
  const worker = { postMessage: vi.fn() }; port.connectWorker(worker);
  const continued = vi.fn();
  const requestedUnlock = new Promise<void>(resolve => {
    const unsubscribe = port.subscribe(() => {
      if (port.has('redact')) { unsubscribe(); continued(); resolve(); }
    });
  });
  const navigate = vi.fn(); await port.checkout(skus[0].id, 'test-human', navigate);
  const checkoutSession = new LicenseStorage(); port.copyCheckoutReceipt(checkoutSession);
  expect(navigate).toHaveBeenCalledWith(expect.stringMatching(/^https:\/\/checkout\.example\.invalid\//));
  const receipt = JSON.parse(h.session.getItem(licenseStorage.checkout)!) as { checkoutId: string };
  await port.wake(); expect(port.getSnapshot().state).toBe('awaiting-payment'); expect(continued).not.toHaveBeenCalled();
  const raw = JSON.stringify({ type: 'checkout.completed', eventId: 'web-integration-event', orderId: 'web-integration-order',
    checkoutId: receipt.checkoutId, customerReference: 'fake-customer', sku: skus[0].id, installId: h.installId,
    amountMinor: skus[0].priceMinor, currency: skus[0].currency });
  const paid = await gateway.fetch(new Request('https://gateway.example.invalid/webhook', { method: 'POST',
    headers: { 'content-type': 'application/json', 'fake-signature': await provider.signWebhook(raw, clock.now()) }, body: raw }));
  expect(paid.status).toBe(200);
  const { code, licenseId } = await paid.json() as { code: string; licenseId: string };
  // The checkout tab returns to the site and redeems its copied receipt. The
  // original tab receives a storage event and resumes its own pending action.
  const returnedTab = h.create({ session: checkoutSession, fetch: fetcher }); ports.push(returnedTab);
  await returnedTab.wake(); expect(returnedTab.has('redact')).toBe(true);
  await port.reload(); await requestedUnlock;
  expect(continued).toHaveBeenCalledTimes(1); expect(port.has('redact')).toBe(true);
  expect(port.getSnapshot().passExpiresAt).toBe(clock.now() + skus[0].durationSeconds);
  expect(worker.postMessage).toHaveBeenLastCalledWith({ kind: 'entitlements', features: skus[0].features, expiresAt: clock.now() + 86400 });
  expect(h.session.values.size).toBe(0);
  expect(checkoutSession.values.size).toBe(0);
  const originalToken = h.storage.getItem(licenseStorage.token);
  h.clock.now += 60; clock.advance(60); await port.refresh();
  expect(h.storage.getItem(licenseStorage.token)).not.toBe(originalToken);
  h.clock.online = false; await port.refresh(); expect(port.has('export-all-pages')).toBe(true);
  await store.revokeLicense(licenseId, clock.now()); h.clock.online = true;
  await port.refresh(); expect(port.has('redact')).toBe(false);
  expect(worker.postMessage).toHaveBeenLastCalledWith({ kind: 'entitlements', features: [], expiresAt: null });
  await port.redeem(code); expect(port.getSnapshot().state).toBe('wrong-code');
  expect(continued).toHaveBeenCalledTimes(1);
  for (const [, init] of fetcher.mock.calls) {
    const body = JSON.parse(init!.body as string) as Record<string, unknown>;
    expect(Object.keys(body).every(key => ['sku', 'installId', 'turnstileToken', 'checkoutId', 'token', 'code'].includes(key))).toBe(true);
    expect(init!.credentials).toBe('omit');
  }
});
