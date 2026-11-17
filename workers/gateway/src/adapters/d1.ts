import { StoreError, type Binding, type Checkout, type License, type LicenseStore, type Order } from '../ports';

/** Small structural subset of D1; no Cloudflare SDK or runtime dependency. */
export interface D1Result<T = Record<string, unknown>> { success: boolean; results: T[] }
export interface D1Statement {
  bind(...values: (string | number | null)[]): D1Statement;
  first<T = Record<string, unknown>>(): Promise<T | null>;
  run(): Promise<D1Result>;
}
export interface D1Database {
  prepare(sql: string): D1Statement;
  /** D1 guarantees that all statements commit or all roll back, in order. */
  batch<T = Record<string, unknown>>(statements: D1Statement[]): Promise<D1Result<T>[]>;
}
interface LicenseRow {
  id: string; code_hash: string; features: string; created_at: number; expires_at: number; revoked_at: number | null;
  bound_install?: string | null;
}
function license(row: LicenseRow | null): License | null {
  return row ? { id: row.id, codeHash: row.code_hash, features: JSON.parse(row.features) as string[],
    createdAt: row.created_at, expiresAt: row.expires_at, revokedAt: row.revoked_at } : null;
}
function assertLive(value: License | null, now: number): License {
  if (!value || value.revokedAt !== null || value.expiresAt <= now) throw new StoreError('license-invalid');
  return value;
}
function storeFailure(error: unknown): never {
  const text = String(error instanceof Error ? `${error.message} ${String(error.cause ?? '')}` : error);
  if (text.includes('rebind-limit')) throw new StoreError('rebind-limit');
  if (text.includes('license-invalid')) throw new StoreError('license-invalid');
  if (/UNIQUE constraint failed: (orders|checkouts)\./.test(text)) throw new StoreError('replay');
  throw error;
}

export class D1LicenseStore implements LicenseStore {
  constructor(private readonly db: D1Database) {}
  async saveCheckout(c: Checkout): Promise<void> {
    try { await this.db.prepare('INSERT INTO checkouts(id, sku, install_id, created_at) VALUES (?, ?, ?, ?)').bind(c.id, c.sku, c.installId, c.createdAt).run(); }
    catch (error) { storeFailure(error); }
  }
  async getCheckout(id: string): Promise<Checkout | null> {
    const row = await this.db.prepare('SELECT * FROM checkouts WHERE id = ?').bind(id).first<{ id: string; sku: string; install_id: string; created_at: number }>();
    return row ? { id: row.id, sku: row.sku, installId: row.install_id, createdAt: row.created_at } : null;
  }
  async recordPurchase(o: Order, l: License): Promise<void> {
    try {
      await this.db.batch([
        this.db.prepare('INSERT INTO orders(provider, event_id, order_id, checkout_id, customer_reference, license_id, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)')
          .bind(o.provider, o.eventId, o.orderId, o.checkoutId, o.customerReference, o.licenseId, o.createdAt),
        this.db.prepare('INSERT INTO licenses(id, code_hash, features, created_at, expires_at, revoked_at) VALUES (?, ?, ?, ?, ?, ?)')
          .bind(l.id, l.codeHash, JSON.stringify(l.features), l.createdAt, l.expiresAt, l.revokedAt),
      ]);
    } catch (error) { storeFailure(error); }
  }
  async findByCodeHash(hash: string): Promise<License | null> {
    return license(await this.db.prepare('SELECT * FROM licenses WHERE code_hash = ?').bind(hash).first<LicenseRow>());
  }
  async findByCheckout(id: string): Promise<License | null> {
    return license(await this.db.prepare('SELECT l.* FROM licenses l JOIN orders o ON o.license_id = l.id WHERE o.checkout_id = ?').bind(id).first<LicenseRow>());
  }
  async getLicense(id: string): Promise<License | null> { return license(await this.db.prepare('SELECT * FROM licenses WHERE id = ?').bind(id).first<LicenseRow>()); }
  async bind(id: string, installId: string, now: number): Promise<License> {
    try {
      const results = await this.db.batch<LicenseRow>([
        this.db.prepare(`INSERT INTO bound_installs(license_id, install_id, bound_at)
          SELECT id, ?, ? FROM licenses WHERE id = ? AND revoked_at IS NULL AND expires_at > ?
          ON CONFLICT(license_id, install_id) DO NOTHING`).bind(installId, now, id, now),
        this.db.prepare(`SELECT l.* FROM licenses l JOIN bound_installs b ON b.license_id = l.id
          WHERE l.id = ? AND b.install_id = ?`).bind(id, installId),
      ]);
      return assertLive(license(results[1]?.results[0] ?? null), now);
    } catch (error) { storeFailure(error); }
  }
  async activeForInstall(id: string, installId: string, now: number): Promise<License> {
    const row = await this.db.prepare(`SELECT l.*, b.install_id AS bound_install FROM licenses l
      LEFT JOIN bound_installs b ON b.license_id = l.id AND b.install_id = ? WHERE l.id = ?`).bind(installId, id).first<LicenseRow>();
    const value = assertLive(license(row), now);
    if (!row?.bound_install) throw new StoreError('install-unbound');
    return value;
  }
  async revokeLicense(id: string, now: number): Promise<void> { await this.db.prepare('UPDATE licenses SET revoked_at = ? WHERE id = ?').bind(now, id).run(); }
  async bindings(id: string): Promise<Binding[]> {
    const result = await this.db.batch<{ install_id: string; bound_at: number }>([
      this.db.prepare('SELECT install_id, bound_at FROM bound_installs WHERE license_id = ? ORDER BY sequence').bind(id),
    ]);
    return (result[0]?.results ?? []).map(r => ({ installId: r.install_id, boundAt: r.bound_at }));
  }
}
