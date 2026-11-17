// Serves dist/ on 127.0.0.1 with the same response headers production sends (dist/_headers), for browser tests only.
import { createServer } from 'node:http';
import { readFile, stat } from 'node:fs/promises';
import { extname, join, normalize, resolve } from 'node:path';

const types = { '.html': 'text/html; charset=utf-8', '.js': 'application/javascript', '.mjs': 'application/javascript', '.css': 'text/css', '.json': 'application/json', '.png': 'image/png', '.jpg': 'image/jpeg', '.svg': 'image/svg+xml', '.webp': 'image/webp', '.avif': 'image/avif', '.woff2': 'font/woff2', '.pdf': 'application/pdf', '.txt': 'text/plain; charset=utf-8', '.xml': 'application/xml', '.webmanifest': 'application/manifest+json', '.wasm': 'application/wasm' };
export async function serve(dist = 'dist') {
  const root = resolve(dist), headers = [];
  let block = false;
  for (const line of (await readFile(join(root, '_headers'), 'utf8')).split('\n')) {
    if (!line.startsWith(' ')) { block = line.trim() === '/*'; continue; }
    const at = line.indexOf(':'); if (block && at > 0) headers.push([line.slice(0, at).trim(), line.slice(at + 1).trim()]);
  }
  // Usage events (POST /t) are recorded here, so cases can check what the page reports and that it never names a file.
  const events = [];
  const server = createServer(async (request, response) => {
    if (request.method === 'POST' && new URL(request.url, 'http://x').pathname === '/t') {
      let body = ''; for await (const chunk of request) body += chunk;
      try { events.push(JSON.parse(body)); } catch { events.push({ invalid: body.slice(0, 200) }); }
      response.writeHead(204); response.end(); return;
    }
    const path = normalize(decodeURIComponent(new URL(request.url, 'http://x').pathname)), base = join(root, path);
    let file = base, status = 200;
    try {
      if (!base.startsWith(root)) throw new Error('outside');
      if ((await stat(base)).isDirectory()) file = join(base, 'index.html');
      await stat(file);
    } catch { file = join(root, '404.html'); status = 404; }
    const body = await readFile(file);
    for (const [name, value] of headers) if (name !== 'Strict-Transport-Security') response.setHeader(name, value);
    response.writeHead(status, { 'Content-Type': types[extname(file)] ?? 'application/octet-stream', 'Cache-Control': 'no-store' });
    response.end(body);
  });
  await new Promise(done => server.listen(0, '127.0.0.1', done));
  return { url: `http://127.0.0.1:${server.address().port}`, events, close: () => new Promise(done => server.close(done)) };
}
