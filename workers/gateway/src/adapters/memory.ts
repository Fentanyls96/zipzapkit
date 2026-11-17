import {
  MAX_INSTALLS, MAX_REBINDS, REBIND_WINDOW_SECONDS, StoreError,
  type Binding, type Checkout, type Clock, type HumanCheck, type License, type LicenseStore,
  type Order, type RateLimiter, type RateScope,
} from '../ports';

export class MemoryClock implements Clock {
  constructor(public time: number) {}
  now(): number { return this.time; }
  advance(seconds: number): void { this.time += seconds; }
}
export class MemoryHumanCheck implements HumanCheck {
  constructor(private readonly acceptedToken = 'test-human') {}
  async verify(token: string): Promise<boolean> { return token === this.acceptedToken; }
}
export class MemoryRateLimiter implements RateLimiter {
  private readonly windows = new Map<string, { count: number; start: number }>();
  constructor(private readonly limits: Record<RateScope, number> = { checkout: 10, redeem: 30 }, private readonly period = 60) {}
  async allow(scope: RateScope, key: string, now: number): Promise<boolean> {
    for (const [id, entry] of this.windows) if (entry.start + this.period <= now) this.windows.delete(id);
    const id = `${scope}:${key}`;
    const entry = this.windows.get(id) ?? { count: 0, start: now };
    this.windows.set(id, entry);
    return ++entry.count <= this.limits[scope];
  }
}

/** Mutations contain no await: each operation is atomic even under Promise.all callers. */
export class MemoryLicenseStore implements LicenseStore {
  private readonly checkouts = new Map<string, Checkout>();
  private readonly orders: Order[] = [];
  private readonly licenses = new Map<string, License>();
  private readonly installs = new Map<string, Binding[]>();
  private readonly rebinds = new Map<string, number[]>();
  async saveCheckout(checkout: Checkout): Promise<void> {
    if (this.checkouts.has(checkout.id)) throw new StoreError('replay');
    this.checkouts.set(checkout.id, structuredClone(checkout));
  }
  async getCheckout(id: string): Promise<Checkout | null> { return structuredClone(this.checkouts.get(id) ?? null); }
  async recordPurchase(order: Order, license: License): Promise<void> {
    if (this.orders.some(o => (o.provider === order.provider && (o.eventId === order.eventId || o.orderId === order.orderId)) || o.checkoutId === order.checkoutId)) throw new StoreError('replay');
    if (!this.checkouts.has(order.checkoutId) || this.licenses.has(license.id) || [...this.licenses.values()].some(l => l.codeHash === license.codeHash)) throw new Error('invalid-purchase');
    this.orders.push(structuredClone(order));
    this.licenses.set(license.id, structuredClone(license));
  }
  async findByCodeHash(hash: string): Promise<License | null> { return structuredClone([...this.licenses.values()].find(l => l.codeHash === hash) ?? null); }
  async findByCheckout(id: string): Promise<License | null> {
    return this.getLicense(this.orders.find(o => o.checkoutId === id)?.licenseId ?? '');
  }
  async getLicense(id: string): Promise<License | null> { return structuredClone(this.licenses.get(id) ?? null); }
  private live(id: string, now: number): License {
    const license = this.licenses.get(id);
    if (!license || license.revokedAt !== null || license.expiresAt <= now) throw new StoreError('license-invalid');
    return license;
  }
  async bind(id: string, installId: string, now: number): Promise<License> {
    const license = this.live(id, now);
    const bindings = this.installs.get(id) ?? [];
    if (!bindings.some(b => b.installId === installId)) {
      const rebinds = (this.rebinds.get(id) ?? []).filter(t => t > now - REBIND_WINDOW_SECONDS);
      if (bindings.length >= MAX_INSTALLS) {
        if (rebinds.length >= MAX_REBINDS) throw new StoreError('rebind-limit');
        bindings.shift();
        rebinds.push(now);
      }
      bindings.push({ installId, boundAt: now });
      this.installs.set(id, bindings);
      this.rebinds.set(id, rebinds);
    }
    return structuredClone(license);
  }
  async activeForInstall(id: string, installId: string, now: number): Promise<License> {
    const license = this.live(id, now);
    if (!this.installs.get(id)?.some(b => b.installId === installId)) throw new StoreError('install-unbound');
    return structuredClone(license);
  }
  async revokeLicense(id: string, now: number): Promise<void> { const l = this.licenses.get(id); if (l) l.revokedAt = now; }
  async bindings(id: string): Promise<Binding[]> { return structuredClone(this.installs.get(id) ?? []); }
}
