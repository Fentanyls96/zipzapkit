import { vi } from 'vitest';
import { base64url, signToken, type LicenseClaims } from '@repo/license';
import { WebLicense, licenseStorage, type PaymentConfig } from '../../apps/web/src/license';

export class LicenseStorage {
  values = new Map<string, string>();
  getItem(key: string) { return this.values.get(key) ?? null; }
  setItem(key: string, value: string) { this.values.set(key, value); }
  removeItem(key: string) { this.values.delete(key); }
}
export async function webLicenseHarness() {
  const keys = await crypto.subtle.generateKey('Ed25519', true, ['sign', 'verify']) as CryptoKeyPair;
  const config: PaymentConfig = { gatewayUrl: 'https://gateway.example.invalid',
    publicKey: base64url(new Uint8Array(await crypto.subtle.exportKey('spki', keys.publicKey))), siteKey: 'test-site-key' };
  const clock = { now: 1_800_000_000, online: true };
  const storage = new LicenseStorage(), session = new LicenseStorage();
  const installId = 'test-install-id';
  storage.setItem(licenseStorage.install, installId);
  const claims: LicenseClaims = { licenseId: 'test-license', installId, features: ['redact', 'export-all-pages'],
    issuedAt: clock.now, expiresAt: clock.now + 3600, passExpiresAt: clock.now + 604800 };
  const token = await signToken(claims, keys.privateKey);
  const fetcher = vi.fn<typeof fetch>(async () => Response.json({ token }));
  const create = (overrides: Partial<ConstructorParameters<typeof WebLicense>[0]> = {}) => new WebLicense({
    config, storage, session, fetch: fetcher, now: () => clock.now, online: () => clock.online,
    randomId: () => installId, ...overrides,
  });
  return { keys, config, clock, storage, session, installId, claims, token, fetcher, create };
}
