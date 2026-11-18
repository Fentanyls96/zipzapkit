// Check a Xiaohongshu mini tool against the container's published rules, then zip it.
// Usage: node scripts/pack-minitool.mjs minitools/xhs-photo-kb
// Rules: https://miniapp-sandbox.xiaohongshu.com/minitool/doc (no network, no inline script, no WebAssembly, Chrome 61).
import { readdir, readFile, writeFile, mkdir } from 'node:fs/promises';
import { join, extname, basename } from 'node:path';
import { transform } from 'esbuild';
import { zipSync } from 'fflate';

const folder = process.argv[2];
if (!folder) { console.error('Give the mini tool folder.'); process.exit(2); }
const allowed = new Set(['.html', '.css', '.js', '.png', '.jpg', '.jpeg', '.gif', '.webp', '.svg', '.woff', '.woff2', '.json']);
const banned = [
  [/\bfetch\s*\(|XMLHttpRequest|WebSocket|EventSource|sendBeacon/, 'network request'],
  [/\beval\s*\(|new\s+Function\s*\(/, 'dynamic code'],
  [/WebAssembly/, 'WebAssembly'],
  [/localStorage|sessionStorage|indexedDB|document\.cookie/, 'browser storage'],
  [/navigator\.clipboard|execCommand|window\.open\s*\(|navigator\.geolocation|serviceWorker|SharedWorker/, 'disabled web API'],
  [/https?:\/\//, 'outside address'],
];
const problems = [], files = {};
for (const name of (await readdir(folder)).sort()) {
  const type = extname(name).toLowerCase();
  if (!allowed.has(type)) { problems.push(`${name}: file type not allowed`); continue; }
  let bytes = await readFile(join(folder, name));
  if (['.html', '.css', '.js'].includes(type)) {
    let text = bytes.toString('utf8');
    const code = text.replace(/\/\*[\s\S]*?\*\/|(^|[^:'"])\/\/.*$/gm, '$1');
    for (const [pattern, what] of banned) if (pattern.test(code)) problems.push(`${name}: ${what}`);
    if (type === '.html') {
      if (/<script(?![^>]*\bsrc=)[^>]*>/i.test(text)) problems.push(`${name}: inline script`);
      if (/<script[^>]*\bsrc=["'](?!\.\/)/i.test(text)) problems.push(`${name}: script not loaded from the package`);
      if (/\son[a-z]+\s*=/i.test(text)) problems.push(`${name}: inline event handler`);
      if (/javascript:|<iframe|<object|<form\b|target=["']_blank/i.test(text)) problems.push(`${name}: forbidden markup`);
    }
    if (type === '.js') {
      // Whatever syntax the source uses, what ships is lowered to the oldest supported engine.
      const lowered = await transform(text, { target: 'chrome61', charset: 'utf8', legalComments: 'none' });
      text = lowered.code;
    }
    bytes = Buffer.from(text, 'utf8');
  }
  if (bytes.length > 2 * 1024 * 1024) problems.push(`${name}: larger than 2 MB`);
  files[name] = new Uint8Array(bytes);
}
if (!files['index.html']) problems.push('index.html is missing from the package root');
if (problems.length) { console.error('Not packed:\n- ' + problems.join('\n- ')); process.exit(1); }
const zip = zipSync(files, { level: 9 });
await mkdir('minitools/dist', { recursive: true });
const target = join('minitools/dist', basename(folder) + '.zip');
await writeFile(target, zip);
console.log(`Packed ${Object.keys(files).length} files, ${(zip.length / 1024).toFixed(1)} KB → ${target}`);
