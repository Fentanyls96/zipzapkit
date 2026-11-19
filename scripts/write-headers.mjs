// Writes dist/_headers (Cloudflare Pages). Inline scripts are allowed by hash, so the policy needs no 'unsafe-inline' for scripts.
import { readFile, readdir, writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

/** Hashes of executable inline scripts; data blocks (JSON-LD) are not executed and need none. */
export function inlineScriptHashes(html) {
  const hashes = [];
  for (const match of html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/g)) {
    if (/\bsrc=/.test(match[1]) || /type="application\/(?:ld\+)?json"/.test(match[1])) continue;
    hashes.push(createHash('sha256').update(match[2]).digest('base64'));
  }
  return hashes;
}
async function pages(directory) {
  const found = [];
  for (const entry of await readdir(directory, { withFileTypes: true })) {
    const path = resolve(directory, entry.name);
    if (entry.isDirectory()) found.push(...await pages(path)); else if (entry.name.endsWith('.html')) found.push(path);
  }
  return found;
}
export async function writeHeaders(dist = 'dist') {
  const hashes = new Set();
  for (const path of await pages(resolve(dist))) for (const hash of inlineScriptHashes(await readFile(path, 'utf8'))) hashes.add(hash);
  const policy = [
    "default-src 'self'",
    // 'wasm-unsafe-eval' lets the PDF reader compile its bundled decoders; it does not allow eval of text.
    // blob: is needed because the spreadsheet workers load the pinned Excel library as a Blob module, so export works offline.
    // When payments go live, add the gateway origin to connect-src and the challenge provider to script-src and frame-src.
    `script-src 'self' blob: 'wasm-unsafe-eval' ${[...hashes].sort().map(hash => `'sha256-${hash}'`).join(' ')}`,
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' blob: data:",
    "media-src 'self' blob:",
    "font-src 'self' data:",
    "connect-src 'self' blob: data:",
    "worker-src 'self' blob:",
    "frame-src 'self' blob:",
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "frame-ancestors 'none'",
  ].join('; ');
  const lines = ['/*',
    `  Content-Security-Policy: ${policy}`,
    '  X-Content-Type-Options: nosniff',
    '  X-Frame-Options: DENY',
    '  Referrer-Policy: strict-origin-when-cross-origin',
    '  Strict-Transport-Security: max-age=31536000',
    '  Cross-Origin-Opener-Policy: same-origin',
    '  Permissions-Policy: camera=(), microphone=(), geolocation=(), usb=(), bluetooth=(), serial=(), hid=(), midi=(), browsing-topics=()',
    ''];
  // Offline use: every response names its build so the service worker never stores a page from another deploy.
  // dist/build-version.txt is written by the offline build step; without it nothing changes.
  let build = '';
  try { build = (await readFile(resolve(dist, 'build-version.txt'), 'utf8')).trim(); } catch { /* No offline build step yet. */ }
  if (build) {
    if (!/^[a-f\d]{8,64}$/.test(build)) throw new Error(`build-version.txt must be 8–64 hex characters, got ${JSON.stringify(build.slice(0, 80))}`);
    lines.splice(lines.length - 1, 0, `  X-Zipzap-Build: ${build}`);
  }
  // Hashed build files never change; the worker script must always be revalidated.
  lines.push('/_astro/*', '  Cache-Control: public, max-age=31536000, immutable', '', '/sw.js', '  Cache-Control: no-cache', '');
  await writeFile(resolve(dist, '_headers'), lines.join('\n'));
  return hashes.size;
}
if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) console.log(`Security headers written; ${await writeHeaders()} inline scripts allowed by hash`);
