import { importPublicKey, verifyToken, type LicenseClaims } from '@repo/license';
import type { Entitlements } from '@repo/core/contract';

/** Takes no private key and performs no I/O. */
export async function verifyLicense(
  token: string, publicKey: string, installId: string,
  now: () => number = () => Math.floor(Date.now() / 1000),
): Promise<{ claims: LicenseClaims; entitlements: Entitlements }> {
  const claims = await verifyToken(token, await importPublicKey(publicKey), { installId, now: now() });
  const features = new Set(claims.features);
  return { claims, entitlements: { has: feature => now() < claims.expiresAt && features.has(feature) } };
}

export interface PaymentConfig { gatewayUrl: string; publicKey: string; siteKey: string }
export function paymentConfiguration(values: { gatewayUrl?: string; publicKey?: string; siteKey?: string }): PaymentConfig | null {
  if (!values.gatewayUrl?.trim() || !values.publicKey?.trim() || !values.siteKey?.trim()) return null;
  try {
    const url = new URL(values.gatewayUrl);
    if (url.protocol !== 'https:' || url.username || url.password || url.search || url.hash || url.pathname !== '/') return null;
    return { gatewayUrl: url.origin, publicKey: values.publicKey.trim(), siteKey: values.siteKey.trim() };
  } catch { return null; }
}
export const licenseStorage = { install: 'file-tools.license.install', token: 'file-tools.license.token', checkout: 'file-tools.license.checkout', pendingAction: 'file-tools.license.pending-action' } as const;
export type LicenseState = 'idle' | 'pending' | 'awaiting-payment' | 'success' | 'wrong-code' | 'too-many-devices' | 'rate-limited' | 'network-error' | 'verification-error' | 'storage-error';
export interface LicenseSnapshot { state: LicenseState; features: readonly string[]; expiresAt: number | null; passExpiresAt: number | null; actionLost: boolean }
type StoragePort = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;
interface LicenseOptions {
  config: PaymentConfig | null;
  storage: StoragePort;
  session: StoragePort;
  fetch: typeof fetch;
  now?: () => number;
  online?: () => boolean;
  randomId?: () => string;
  onCheckoutCompleted?: () => void;
}
class LicenseFailure extends Error {
  constructor(readonly state: LicenseState) { super(state); }
}
const empty: LicenseSnapshot = { state: 'idle', features: [], expiresAt: null, passExpiresAt: null, actionLost: false };
interface Receipt { checkoutId: string; createdAt: number; installId: string }

/** Browser port. Only verified, install-bound, unexpired claims grant features. */
export class WebLicense implements Entitlements {
  readonly configured: boolean;
  private snapshot = empty;
  private listeners = new Set<() => void>();
  private claims: LicenseClaims | undefined;
  private token = '';
  private installId = '';
  private generation = 0;
  private flight = false;
  private processing = 0;
  private requests = 0;
  private networkIdle = new Set<() => void>();
  private idle = new Set<() => void>();
  private refreshTimer: ReturnType<typeof setTimeout> | undefined;
  private expiryTimer: ReturnType<typeof setTimeout> | undefined;
  private checkoutTimer: ReturnType<typeof setTimeout> | undefined;
  private checkoutRetries = 0;
  private ready: Promise<void> | undefined;
  private checkedPendingAction = false;
  private actionLost = false;
  private readonly now: () => number;
  private readonly online: () => boolean;
  constructor(private readonly options: LicenseOptions) {
    this.configured = options.config !== null;
    this.now = options.now ?? (() => Math.floor(Date.now() / 1000));
    this.online = options.online ?? (() => true);
  }
  getSnapshot = (): LicenseSnapshot => this.snapshot;
  getServerSnapshot = (): LicenseSnapshot => empty;
  subscribe = (listener: () => void): (() => void) => { this.listeners.add(listener); return () => this.listeners.delete(listener); };
  connectWorker(worker: { postMessage(message: unknown): void }, extraFeatures: ReadonlySet<string> = new Set()): () => void {
    const update = () => worker.postMessage({ kind: 'entitlements', features: [...this.snapshot.features, ...extraFeatures], expiresAt: extraFeatures.size ? null : this.snapshot.expiresAt });
    update();
    return this.subscribe(update);
  }
  has = (feature: string): boolean => !!this.claims && this.now() < this.claims.expiresAt && this.claims.features.includes(feature);
  private emit(state: LicenseState) {
    const claims = this.claims && this.now() < this.claims.expiresAt ? this.claims : undefined;
    this.snapshot = { state, actionLost: this.actionLost, features: claims?.features ?? [], expiresAt: claims?.expiresAt ?? null,
      passExpiresAt: claims?.passExpiresAt ?? claims?.expiresAt ?? null };
    for (const listener of this.listeners) listener();
  }
  private clear(state: LicenseState) {
    clearTimeout(this.refreshTimer); clearTimeout(this.expiryTimer);
    this.token = ''; this.claims = undefined;
    try { this.options.storage.removeItem(licenseStorage.token); } catch { /* Memory is already locked. */ }
    this.emit(state);
  }
  /** Only a boolean survives reload; no feature, file reference or action arguments. */
  beginPendingAction() {
    if (!this.configured) return;
    try { this.options.session.setItem(licenseStorage.pendingAction, '1'); }
    catch { /* The workspace still works when session storage is denied. */ }
  }
  endPendingAction() {
    this.actionLost = false;
    if (this.configured) {
      try { this.options.session.removeItem(licenseStorage.pendingAction); } catch { /* Best effort. */ }
    }
    this.emit(this.snapshot.state);
  }
  start(): Promise<void> {
    return this.ready ??= this.load();
  }
  private async load(createInstall = true) {
    if (!this.configured) return;
    const generation = this.generation;
    try {
      if (!this.checkedPendingAction) {
        this.checkedPendingAction = true;
        this.actionLost = this.options.session.getItem(licenseStorage.pendingAction) === '1';
      }
      let id = this.options.storage.getItem(licenseStorage.install);
      if (!id || !/^[a-zA-Z0-9_-]{8,128}$/.test(id)) {
        if (!createInstall) {
          this.installId = ''; this.ready = undefined; this.clear('idle');
          this.options.session.removeItem(licenseStorage.checkout);
          return;
        }
        id = (this.options.randomId ?? (() => crypto.randomUUID()))();
        this.options.storage.setItem(licenseStorage.install, id);
      }
      this.installId = id;
      const token = this.options.storage.getItem(licenseStorage.token);
      if (token) await this.accept(token, generation);
      else if (generation === this.generation) { this.claims = undefined; this.token = ''; this.emit('idle'); }
    } catch (error) {
      if (generation === this.generation) this.clear(error instanceof LicenseFailure ? error.state : 'storage-error');
    }
  }
  /** Also used after a storage event from another tab. Never trusts storage contents. */
  async reload() {
    this.generation++;
    await this.load(false);
    if (this.snapshot.state === 'success') {
      clearTimeout(this.checkoutTimer);
      try { this.options.session.removeItem(licenseStorage.checkout); } catch { /* The receipt still expires locally. */ }
    }
  }
  private async accept(token: string, generation: number) {
    let verified;
    try { verified = await verifyLicense(token, this.options.config!.publicKey, this.installId, this.now); }
    catch { throw new LicenseFailure('verification-error'); }
    if (generation !== this.generation) return false;
    try { this.options.storage.setItem(licenseStorage.token, token); }
    catch { throw new LicenseFailure('storage-error'); }
    this.token = token; this.claims = verified.claims;
    this.emit('success'); this.schedule();
    return true;
  }
  private schedule() {
    clearTimeout(this.refreshTimer); clearTimeout(this.expiryTimer);
    if (!this.claims) return;
    const remaining = this.claims.expiresAt - this.now();
    this.expiryTimer = setTimeout(() => this.clear('idle'), Math.max(0, remaining * 1000));
    this.refreshTimer = setTimeout(() => { void this.refresh(); }, Math.max(1, remaining - Math.min(300, remaining / 2)) * 1000);
  }
  /** No licensing requests run while an engine operation is processing files. */
  async beginProcessing(): Promise<() => void> {
    this.processing++;
    while (this.requests) await new Promise<void>(resolve => this.networkIdle.add(resolve));
    let ended = false;
    return () => { if (ended) return; ended = true; if (--this.processing === 0) { for (const resolve of this.idle) resolve(); this.idle.clear(); } };
  }
  private async post(path: string, body: Record<string, string>): Promise<Record<string, unknown>> {
    if (!this.options.config) throw new LicenseFailure('network-error');
    const generation = this.generation;
    while (this.processing) await new Promise<void>(resolve => this.idle.add(resolve));
    if (generation !== this.generation) throw new LicenseFailure('verification-error');
    if (!this.online()) throw new LicenseFailure('network-error');
    this.requests++;
    try { return await this.request(path, body); }
    finally { if (--this.requests === 0) { for (const resolve of this.networkIdle) resolve(); this.networkIdle.clear(); } }
  }
  private async request(path: string, body: Record<string, string>): Promise<Record<string, unknown>> {
    let response: Response;
    try {
      response = await this.options.fetch(`${this.options.config!.gatewayUrl}${path}`, {
        method: 'POST', credentials: 'omit', cache: 'no-store', referrerPolicy: 'no-referrer',
        headers: { 'content-type': 'application/json' }, body: JSON.stringify({ ...body, installId: this.installId }),
        signal: AbortSignal.timeout(15000),
      });
    } catch { throw new LicenseFailure('network-error'); }
    let data: Record<string, unknown>;
    try { data = await response.json() as Record<string, unknown>; if (!data || typeof data !== 'object') throw new Error(); }
    catch { throw new LicenseFailure('network-error'); }
    if (!response.ok) {
      throw new LicenseFailure(data.error === 'rebind-limit' ? 'too-many-devices' : response.status === 429 ? 'rate-limited' :
        response.status === 401 || response.status === 400 ? 'wrong-code' : 'network-error');
    }
    return data;
  }
  private async perform(action: (generation: number) => Promise<void>) {
    await this.start();
    if (!this.configured || !this.installId || this.flight) return;
    this.flight = true;
    const generation = this.generation;
    this.emit('pending');
    try { await action(generation); }
    catch (error) { if (generation === this.generation) this.clear(error instanceof LicenseFailure ? error.state : 'network-error'); }
    finally { this.flight = false; }
  }
  async redeem(code: string) {
    await this.perform(async generation => {
      const data = await this.post('/redeem', { code });
      if (typeof data.token !== 'string') throw new LicenseFailure('verification-error');
      if (await this.accept(data.token, generation)) this.options.session.removeItem(licenseStorage.checkout);
    });
  }
  async checkout(sku: string, turnstileToken: string, navigate: (url: string) => void) {
    await this.perform(async generation => {
      const data = await this.post('/checkout', { sku, turnstileToken });
      if (generation !== this.generation) return;
      if (typeof data.checkoutId !== 'string' || !data.checkoutId || data.checkoutId.length > 256 || typeof data.url !== 'string') throw new Error();
      const url = new URL(data.url);
      if (url.protocol !== 'https:' || url.username || url.password) throw new Error();
      try { this.options.session.setItem(licenseStorage.checkout, JSON.stringify({ checkoutId: data.checkoutId, createdAt: this.now(), installId: this.installId })); }
      catch { throw new LicenseFailure('storage-error'); }
      this.emit('awaiting-payment');
      this.checkoutRetries = 0;
      navigate(url.href);
    });
  }
  private receipt(): Receipt | null {
    try {
      const raw = this.options.session.getItem(licenseStorage.checkout);
      if (!raw) return null;
      const value = JSON.parse(raw) as Receipt;
      if (typeof value.checkoutId === 'string' && value.checkoutId.length > 0 && value.checkoutId.length <= 256 &&
        value.installId === this.installId &&
        Number.isSafeInteger(value.createdAt) && value.createdAt <= this.now() && this.now() - value.createdAt < 3600) {
        return { checkoutId: value.checkoutId, createdAt: value.createdAt, installId: value.installId };
      }
      this.options.session.removeItem(licenseStorage.checkout);
    } catch { /* Invalid or unavailable storage grants nothing. */ }
    return null;
  }
  /** about:blank is still same-origin; the checkout tab can redeem when it returns. */
  copyCheckoutReceipt(target: StoragePort) {
    const receipt = this.receipt();
    if (!receipt) throw new LicenseFailure('storage-error');
    try { target.setItem(licenseStorage.checkout, JSON.stringify(receipt)); }
    catch { throw new LicenseFailure('storage-error'); }
  }
  async returnFromCheckout() {
    await this.start();
    if (!this.configured || !this.online()) return;
    clearTimeout(this.checkoutTimer);
    const receipt = this.receipt();
    if (!receipt) return;
    await this.perform(async generation => {
      let data;
      try { data = await this.post('/redeem', { checkoutId: receipt.checkoutId }); }
      catch (error) {
        if (generation !== this.generation) return;
        if (error instanceof LicenseFailure && error.state === 'wrong-code') {
          this.emit('awaiting-payment');
          if (++this.checkoutRetries <= 5) this.checkoutTimer = setTimeout(() => { void this.returnFromCheckout(); }, 5000);
          return;
        }
        throw error;
      }
      if (typeof data.token !== 'string') throw new LicenseFailure('verification-error');
      if (await this.accept(data.token, generation)) {
        this.options.session.removeItem(licenseStorage.checkout);
        try { this.options.onCheckoutCompleted?.(); } catch { /* Counting cannot affect verified access. */ }
      }
    });
  }
  async refresh() {
    await this.start();
    if (!this.token || !this.claims) return;
    if (this.now() >= this.claims.expiresAt) { this.clear('idle'); return; }
    if (!this.online()) return;
    await this.perform(async generation => {
      const data = await this.post('/refresh', { token: this.token });
      if (typeof data.token !== 'string') throw new LicenseFailure('verification-error');
      await this.accept(data.token, generation);
    });
  }
  async wake() {
    await this.start();
    if (!this.configured) return;
    if (this.receipt()) await this.returnFromCheckout();
    else if (this.claims && this.claims.expiresAt - this.now() < 300) await this.refresh();
  }
  remove() {
    this.generation++; this.installId = '';
    clearTimeout(this.checkoutTimer);
    this.endPendingAction();
    this.clear('idle');
    try { this.options.storage.removeItem(licenseStorage.install); this.options.session.removeItem(licenseStorage.checkout); }
    catch { this.emit('storage-error'); }
    this.ready = undefined;
  }
  dispose() { this.generation++; clearTimeout(this.refreshTimer); clearTimeout(this.expiryTimer); clearTimeout(this.checkoutTimer); this.listeners.clear(); }
}
