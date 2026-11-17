import { generateKeyPairSync, randomBytes } from 'node:crypto';
import { writeFileSync } from 'node:fs';
import { resolve } from 'node:path';

// Refuse overwrites. Keys stay in a git-ignored, owner-readable local file.
const output = resolve('workers/gateway/.dev.vars');
const { privateKey, publicKey } = generateKeyPairSync('ed25519');
const values = {
  LICENSE_PRIVATE_KEY: privateKey.export({ type: 'pkcs8', format: 'der' }).toString('base64url'),
  LICENSE_PUBLIC_KEY: publicKey.export({ type: 'spki', format: 'der' }).toString('base64url'),
  FAKE_WEBHOOK_SECRET: randomBytes(32).toString('base64url'),
  RATE_LIMIT_SECRET: randomBytes(32).toString('base64url'),
};
writeFileSync(output, Object.entries(values).map(([name, value]) => `${name}="${value}"`).join('\n') + '\n', { mode: 0o600, flag: 'wx' });
console.log('Created workers/gateway/.dev.vars (0600). Add your Turnstile secret separately. No keys were printed.');
