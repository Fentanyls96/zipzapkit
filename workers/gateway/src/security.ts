import { base64url } from '@repo/license';

const alphabet = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';
/** Twelve unbiased base32 symbols: exactly 60 random bits. */
export function generateCode(): string {
  const symbols = Array.from(crypto.getRandomValues(new Uint8Array(12)), byte => alphabet[byte & 31]).join('');
  return `ZZK-${symbols.slice(0, 4)}-${symbols.slice(4, 8)}-${symbols.slice(8)}`;
}
export function normalizeCode(code: string): string | null {
  const normalized = code.trim().toUpperCase();
  return /^ZZK-(?:[0-9A-HJKMNP-TV-Z]{4}-){2}[0-9A-HJKMNP-TV-Z]{4}$/.test(normalized) ? normalized : null;
}
export async function codeHash(code: string): Promise<string> {
  return base64url(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(code))));
}
/** Fixed-size digest comparison; no early exit based on a matching prefix. */
export function constantTimeEqual(a: string, b: string): boolean {
  let difference = (a.length ^ 43) | (b.length ^ 43);
  for (let i = 0; i < 43; i++) difference |= (a.charCodeAt(i) || 0) ^ (b.charCodeAt(i) || 0);
  return difference === 0;
}
export async function hmacKey(secret: string): Promise<CryptoKey> {
  return crypto.subtle.importKey('raw', new TextEncoder().encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign', 'verify']);
}
export async function privateRateKey(secret: string, ip: string, now: number): Promise<string> {
  const digest = await crypto.subtle.sign('HMAC', await hmacKey(secret), new TextEncoder().encode(`${Math.floor(now / 86400)}:${ip}`));
  return base64url(new Uint8Array(digest));
}
