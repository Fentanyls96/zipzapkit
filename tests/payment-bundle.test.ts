import { build } from 'esbuild';
import { expect, it } from 'vitest';

it('omits the gateway URL and external human check loader whenever a public setting is missing', async () => {
  const values = { PUBLIC_GATEWAY_URL: 'https://configured-gateway.example.invalid', PUBLIC_LICENSE_PUBLIC_KEY: 'test-public-key', PUBLIC_TURNSTILE_SITE_KEY: 'test-site-key' };
  for (const missing of Object.keys(values)) {
    const result = await build({ entryPoints: ['apps/web/src/license-browser.ts'], bundle: true, write: false, format: 'esm', platform: 'browser', minify: true,
      define: Object.fromEntries(Object.entries(values).map(([key, value]) => [`import.meta.env.${key}`, key === missing ? 'undefined' : JSON.stringify(value)])) });
    const source = result.outputFiles.map(file => file.text).join('\n');
    expect(source).not.toContain(values.PUBLIC_GATEWAY_URL); expect(source).not.toContain('challenges.cloudflare.com');
    expect(source).not.toContain('turnstile/v0/api.js');
  }
});

it('includes the explicit human check loader when every setting is present', async () => {
  const result = await build({ entryPoints: ['apps/web/src/license-browser.ts'], bundle: true, write: false, format: 'esm', platform: 'browser', minify: true,
    define: { 'import.meta.env.PUBLIC_GATEWAY_URL': '"https://configured-gateway.example.invalid"', 'import.meta.env.PUBLIC_LICENSE_PUBLIC_KEY': '"test-public-key"', 'import.meta.env.PUBLIC_TURNSTILE_SITE_KEY': '"test-site-key"' } });
  expect(result.outputFiles.map(file => file.text).join('\n')).toContain('challenges.cloudflare.com/turnstile');
});
