import { base64url } from '@repo/license';
import type { PaymentEvent, PaymentProvider } from '../ports';
import { hmacKey } from '../security';
import type { Sku } from '../skus';

const encoder = new TextEncoder();
const maxSignatureAge = 5 * 60;
const hex = (bytes: Uint8Array): string => Array.from(bytes, b => b.toString(16).padStart(2, '0')).join('');

/** Test-only hosted checkout; the reserved .invalid domain never takes a payment. */
export class FakeProvider implements PaymentProvider {
  readonly id = 'fake';
  constructor(private readonly secret: string) {}
  async createCheckout(_input: { sku: Sku; installId: string }): Promise<{ checkoutId: string; url: string }> {
    const checkoutId = `fake_${base64url(crypto.getRandomValues(new Uint8Array(24)))}`;
    return { checkoutId, url: `https://checkout.example.invalid/pay/${checkoutId}` };
  }
  /** Used by the test harness/provider simulator, never exposed as an HTTP endpoint. */
  async signWebhook(body: string, timestamp: number): Promise<string> {
    const signature = await crypto.subtle.sign('HMAC', await hmacKey(this.secret), encoder.encode(`${timestamp}.${body}`));
    return `t=${timestamp},v1=${hex(new Uint8Array(signature))}`;
  }
  async verifyWebhook(body: string, headers: Headers, now: number): Promise<boolean> {
    const match = /^t=(\d{1,12}),v1=([a-f0-9]{64})$/.exec(headers.get('fake-signature') ?? '');
    if (!match) return false;
    const timestamp = Number(match[1]);
    if (!Number.isSafeInteger(timestamp) || Math.abs(now - timestamp) > maxSignatureAge) return false;
    const signature = Uint8Array.from(match[2]!.match(/../g)!, byte => Number.parseInt(byte, 16));
    return crypto.subtle.verify('HMAC', await hmacKey(this.secret), signature, encoder.encode(`${match[1]}.${body}`));
  }
  parseEvent(body: string): PaymentEvent | null {
    const value = JSON.parse(body) as Record<string, unknown>;
    if (typeof value !== 'object' || value === null) throw new Error('invalid-event');
    if (typeof value.type !== 'string') throw new Error('invalid-event');
    if (value.type !== 'checkout.completed') return null;
    const names = ['eventId', 'orderId', 'checkoutId', 'customerReference', 'sku', 'installId', 'currency'] as const;
    for (const name of names) if (typeof value[name] !== 'string' || !(value[name] as string).length || (value[name] as string).length > 256) throw new Error('invalid-event');
    if (typeof value.amountMinor !== 'number' || !Number.isSafeInteger(value.amountMinor) || value.amountMinor < 0) throw new Error('invalid-event');
    // Deliberately copy only these fields; emails and unrelated provider data are discarded.
    return {
      eventId: value.eventId as string, orderId: value.orderId as string, checkoutId: value.checkoutId as string,
      customerReference: value.customerReference as string, sku: value.sku as string, installId: value.installId as string,
      currency: value.currency as string, amountMinor: value.amountMinor,
    };
  }
}
