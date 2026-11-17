import type { Sku } from './skus';

export interface Clock { now(): number }
export interface Checkout { id: string; sku: string; installId: string; createdAt: number }
export interface PaymentEvent {
  eventId: string;
  orderId: string;
  checkoutId: string;
  customerReference: string;
  sku: string;
  installId: string;
  amountMinor: number;
  currency: string;
}
export interface PaymentProvider {
  readonly id: string;
  createCheckout(input: { sku: Sku; installId: string }): Promise<{ checkoutId: string; url: string }>;
  verifyWebhook(body: string, headers: Headers, now: number): Promise<boolean>;
  parseEvent(body: string): PaymentEvent | null;
}
export interface License {
  id: string;
  codeHash: string;
  features: readonly string[];
  createdAt: number;
  expiresAt: number;
  revokedAt: number | null;
}
export interface Order {
  provider: string;
  eventId: string;
  orderId: string;
  checkoutId: string;
  customerReference: string;
  licenseId: string;
  createdAt: number;
}
export interface Binding { installId: string; boundAt: number }
export interface LicenseStore {
  saveCheckout(checkout: Checkout): Promise<void>;
  getCheckout(id: string): Promise<Checkout | null>;
  /** Atomically records the order and license; duplicate event/order/checkout throws replay. */
  recordPurchase(order: Order, license: License): Promise<void>;
  findByCodeHash(hash: string): Promise<License | null>;
  findByCheckout(id: string): Promise<License | null>;
  getLicense(id: string): Promise<License | null>;
  /** Atomically validates, binds, evicts and enforces the rolling rebind quota. */
  bind(licenseId: string, installId: string, now: number): Promise<License>;
  /** Validates without rebinding an evicted installation. */
  activeForInstall(licenseId: string, installId: string, now: number): Promise<License>;
  revokeLicense(licenseId: string, now: number): Promise<void>;
  bindings(licenseId: string): Promise<Binding[]>;
}
export interface HumanCheck { verify(token: string): Promise<boolean> }
export type RateScope = 'checkout' | 'redeem';
/** Keys are keyed digests, never IP addresses. */
export interface RateLimiter { allow(scope: RateScope, key: string, now: number): Promise<boolean> }

export class StoreError extends Error {
  constructor(public readonly code: 'replay' | 'license-invalid' | 'install-unbound' | 'rebind-limit') { super(code); }
}
export const systemClock: Clock = { now: () => Math.floor(Date.now() / 1000) };
export const MAX_INSTALLS = 3;
export const MAX_REBINDS = 5;
export const REBIND_WINDOW_SECONDS = 24 * 60 * 60;
