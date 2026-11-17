import { afterEach, describe, expect, it, vi } from 'vitest';
import { signToken } from '@repo/license';
import { licenseStorage, paymentConfiguration, type WebLicense } from '../apps/web/src/license';
import { webLicenseHarness } from './helpers/web-license';

const ports: WebLicense[] = [];
afterEach(() => { for (const port of ports.splice(0)) port.dispose(); vi.useRealTimers(); });
const keep = (port: WebLicense) => { ports.push(port); return port; };

describe('web entitlements', () => {
  it('verifies a stored token offline, binds to this install, and checks every has() against expiry', async () => {
    const h = await webLicenseHarness();
    h.storage.setItem(licenseStorage.token, h.token); h.clock.online = false;
    const port = keep(h.create()); const worker = { postMessage: vi.fn() }; port.connectWorker(worker);
    await port.start();
    expect(port.has('redact')).toBe(true); expect(port.has('missing')).toBe(false);
    expect(worker.postMessage).toHaveBeenLastCalledWith({ kind: 'entitlements', features: h.claims.features, expiresAt: h.claims.expiresAt });
    await port.refresh(); expect(h.fetcher).not.toHaveBeenCalled(); expect(port.has('redact')).toBe(true);
    h.clock.now = h.claims.expiresAt;
    expect(port.has('redact')).toBe(false);
    await port.wake(); expect(port.getSnapshot().features).toEqual([]);
  });

  it.each(['expired', 'tampered', 'wrong-install', 'wrong-key'] as const)('rejects a %s stored token without granting any feature', async kind => {
    const h = await webLicenseHarness();
    let token = h.token;
    if (kind === 'expired') h.clock.now = h.claims.expiresAt;
    if (kind === 'wrong-install') token = await signToken({ ...h.claims, installId: 'some-other-install' }, h.keys.privateKey);
    if (kind === 'tampered') token = token.slice(0, -4) + 'AAAA';
    if (kind === 'wrong-key') token = (await webLicenseHarness()).token;
    h.storage.setItem(licenseStorage.token, token);
    const port = keep(h.create()); await port.start();
    expect(port.has('redact')).toBe(false); expect(port.getSnapshot().state).toBe('verification-error');
    expect(h.storage.getItem(licenseStorage.token)).toBeNull(); expect(h.fetcher).not.toHaveBeenCalled();
  });

  it('refreshes before expiry and pushes expiry/removal updates to the worker', async () => {
    vi.useFakeTimers();
    const h = await webLicenseHarness(); h.storage.setItem(licenseStorage.token, h.token);
    const port = keep(h.create()); const worker = { postMessage: vi.fn() }; port.connectWorker(worker); await port.start();
    h.clock.now += 3300;
    const next = await signToken({ ...h.claims, issuedAt: h.clock.now, expiresAt: h.clock.now + 3600 }, h.keys.privateKey);
    h.fetcher.mockResolvedValue(Response.json({ token: next }));
    await vi.advanceTimersByTimeAsync(3300000);
    expect(h.fetcher).toHaveBeenCalledTimes(1); await vi.waitFor(() => expect(h.storage.getItem(licenseStorage.token)).toBe(next));
    expect(worker.postMessage).toHaveBeenLastCalledWith({ kind: 'entitlements', features: h.claims.features, expiresAt: h.clock.now + 3600 });
    h.clock.online = false; h.clock.now += 3600;
    await vi.advanceTimersByTimeAsync(3600000);
    expect(worker.postMessage).toHaveBeenLastCalledWith({ kind: 'entitlements', features: [], expiresAt: null });
  });

  it('fails closed when refresh rejects the pass, returns garbage or cannot connect', async () => {
    for (const failure of [Response.json({ error: 'install-unbound' }, { status: 401 }), Response.json({ token: 'tampered' }), new Error('offline')]) {
      const h = await webLicenseHarness(); h.storage.setItem(licenseStorage.token, h.token);
      if (failure instanceof Error) h.fetcher.mockRejectedValue(failure); else h.fetcher.mockResolvedValue(failure);
      const port = keep(h.create()); await port.start(); await port.refresh();
      expect(port.has('redact')).toBe(false); expect(port.getSnapshot().features).toEqual([]);
    }
  });

  it('does not request, create an install or read tokens with any configuration value missing', async () => {
    const h = await webLicenseHarness();
    for (const key of ['gatewayUrl', 'publicKey', 'siteKey'] as const) {
      const config = paymentConfiguration({ ...h.config, [key]: '' }); expect(config).toBeNull();
      const storage = { getItem: vi.fn(() => h.token), setItem: vi.fn(), removeItem: vi.fn() };
      const port = keep(h.create({ config, storage }));
      await port.start(); await port.refresh(); await port.redeem('anything'); await port.checkout('pass-7d', 'human', vi.fn()); await port.wake();
      expect(port.has('redact')).toBe(false); expect(storage.getItem).not.toHaveBeenCalled(); expect(storage.setItem).not.toHaveBeenCalled();
    }
    expect(h.fetcher).not.toHaveBeenCalled();
    for (const gatewayUrl of ['http://example.invalid', 'https://name:secret@example.invalid', 'https://example.invalid/path', 'https://example.invalid?x=1']) {
      expect(paymentConfiguration({ ...h.config, gatewayUrl })).toBeNull();
    }
  });

  it('fails closed on unavailable storage and does not issue a request with no durable install', async () => {
    const h = await webLicenseHarness();
    const port = keep(h.create({ storage: { getItem() { throw new Error('denied'); }, setItem() { throw new Error('denied'); }, removeItem() {} } }));
    await port.redeem('code'); expect(port.has('redact')).toBe(false); expect(port.getSnapshot().state).toBe('storage-error'); expect(h.fetcher).not.toHaveBeenCalled();
  });

  it('waits for a current request before processing, and defers new requests until processing ends', async () => {
    const h = await webLicenseHarness(); const port = keep(h.create());
    let resolve!: (response: Response) => void;
    h.fetcher.mockImplementationOnce(() => new Promise<Response>(r => { resolve = r; }));
    const redemption = port.redeem('code');
    await vi.waitFor(() => expect(h.fetcher).toHaveBeenCalledTimes(1));
    let processingStarted = false;
    const processing = port.beginProcessing().then(end => { processingStarted = true; return end; });
    await Promise.resolve(); expect(processingStarted).toBe(false);
    resolve(Response.json({ token: h.token })); await redemption;
    const end = await processing;
    const refresh = port.refresh(); await Promise.resolve(); expect(h.fetcher).toHaveBeenCalledTimes(1);
    end(); await refresh; expect(h.fetcher).toHaveBeenCalledTimes(2);
  });

  it('removes the token, install and receipt and ignores a redemption completing after removal', async () => {
    const h = await webLicenseHarness(); const port = keep(h.create());
    let resolve!: (response: Response) => void;
    h.fetcher.mockImplementationOnce(() => new Promise<Response>(r => { resolve = r; }));
    const redemption = port.redeem('code');
    await vi.waitFor(() => expect(h.fetcher).toHaveBeenCalled());
    port.remove(); resolve(Response.json({ token: h.token })); await redemption;
    expect(port.has('redact')).toBe(false); expect(h.storage.values.size).toBe(0); expect(h.session.values.size).toBe(0);
  });

  it('reverifies changes from other tabs and never redeems a query parameter or an old receipt', async () => {
    const h = await webLicenseHarness(); const port = keep(h.create()); await port.start();
    h.storage.setItem(licenseStorage.token, h.token); await port.reload(); expect(port.has('redact')).toBe(true);
    h.storage.removeItem(licenseStorage.token); await port.reload(); expect(port.has('redact')).toBe(false);
    h.storage.removeItem(licenseStorage.install); await port.reload(); expect(h.storage.values.size).toBe(0);
    await port.wake(); expect(h.fetcher).not.toHaveBeenCalled();
    h.session.setItem(licenseStorage.checkout, JSON.stringify({ checkoutId: 'old', createdAt: h.clock.now - 3600, installId: h.installId }));
    await port.wake(); expect(h.fetcher).not.toHaveBeenCalled(); expect(h.session.values.size).toBe(0);
    h.session.setItem(licenseStorage.checkout, JSON.stringify({ checkoutId: 'other-install', createdAt: h.clock.now, installId: 'another-install' }));
    await port.wake(); expect(h.fetcher).not.toHaveBeenCalled(); expect(h.session.values.size).toBe(0);
  });
});
