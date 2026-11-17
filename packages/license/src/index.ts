/** No platform state or Node APIs: the same verifier runs in browsers and workers. */
export interface LicenseClaims {
  licenseId: string;
  features: readonly string[];
  installId: string;
  /** Unix seconds. */
  issuedAt: number;
  expiresAt: number;
  /** Backing pass expiry, signed for display; older tokens may omit it. */
  passExpiresAt?: number;
}

export const TOKEN_TTL_SECONDS = 24 * 60 * 60;
const header = { alg: 'EdDSA', typ: 'JWT' } as const;
const encoder = new TextEncoder();
const decoder = new TextDecoder('utf-8', { fatal: true });

export function base64url(bytes: Uint8Array): string {
  let binary = '';
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

export function fromBase64url(value: string): Uint8Array<ArrayBuffer> {
  if (!/^[A-Za-z0-9_-]+$/.test(value)) throw new Error('invalid-base64url');
  const binary = atob(value.replace(/-/g, '+').replace(/_/g, '/'));
  const bytes = Uint8Array.from(binary, char => char.charCodeAt(0));
  if (base64url(bytes) !== value) throw new Error('invalid-base64url');
  return bytes;
}

export function importPrivateKey(pkcs8: string): Promise<CryptoKey> {
  return crypto.subtle.importKey('pkcs8', fromBase64url(pkcs8), 'Ed25519', false, ['sign']);
}

export function importPublicKey(spki: string): Promise<CryptoKey> {
  return crypto.subtle.importKey('spki', fromBase64url(spki), 'Ed25519', false, ['verify']);
}

function validClaims(value: unknown): value is LicenseClaims {
  if (typeof value !== 'object' || value === null) return false;
  const c = value as Record<string, unknown>;
  return typeof c.licenseId === 'string' && c.licenseId.length > 0 && c.licenseId.length <= 128 &&
    typeof c.installId === 'string' && c.installId.length > 0 && c.installId.length <= 128 &&
    Array.isArray(c.features) && c.features.length <= 64 &&
    c.features.every(f => typeof f === 'string' && /^[a-z0-9-]{1,80}$/.test(f)) &&
    new Set(c.features).size === c.features.length &&
    typeof c.issuedAt === 'number' && Number.isSafeInteger(c.issuedAt) && c.issuedAt >= 0 &&
    typeof c.expiresAt === 'number' && Number.isSafeInteger(c.expiresAt) &&
    c.expiresAt > c.issuedAt && c.expiresAt - c.issuedAt <= TOKEN_TTL_SECONDS &&
    (c.passExpiresAt === undefined || (typeof c.passExpiresAt === 'number' &&
      Number.isSafeInteger(c.passExpiresAt) && c.passExpiresAt >= c.expiresAt));
}

export async function signToken(claims: LicenseClaims, key: CryptoKey): Promise<string> {
  if (!validClaims(claims)) throw new Error('invalid-claims');
  const input = `${base64url(encoder.encode(JSON.stringify(header)))}.${base64url(encoder.encode(JSON.stringify(claims)))}`;
  const signature = await crypto.subtle.sign('Ed25519', key, encoder.encode(input));
  return `${input}.${base64url(new Uint8Array(signature))}`;
}

/** Strict signature, algorithm, lifetime and install checks; never accepts an expired token. */
export async function verifyToken(
  token: string,
  key: CryptoKey,
  expected: { installId: string; now: number },
): Promise<LicenseClaims> {
  try {
    if (token.length > 8192 || !Number.isSafeInteger(expected.now) || expected.now < 0) throw new Error();
    const parts = token.split('.');
    if (parts.length !== 3) throw new Error();
    const [h, p, s] = parts as [string, string, string];
    const parsedHeader = JSON.parse(decoder.decode(fromBase64url(h))) as Record<string, unknown>;
    if (parsedHeader.alg !== header.alg || parsedHeader.typ !== header.typ || Object.keys(parsedHeader).length !== 2) throw new Error();
    const signature = fromBase64url(s);
    if (signature.length !== 64 || !await crypto.subtle.verify('Ed25519', key, signature, encoder.encode(`${h}.${p}`))) throw new Error();
    const claims: unknown = JSON.parse(decoder.decode(fromBase64url(p)));
    if (!validClaims(claims) || claims.installId !== expected.installId ||
      claims.issuedAt > expected.now || claims.expiresAt <= expected.now) throw new Error();
    return claims;
  } catch {
    throw new Error('invalid-token');
  }
}
