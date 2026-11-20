import { defineConfig } from 'astro/config';
import react from '@astrojs/react';
import { localizedErrorPages } from './src/build/localized-error-pages';
import { sharedPdfApi } from '../../scripts/pdf-assets.mjs';
import { dependencyReport } from '../../scripts/build-dependencies.mjs';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { buildSync } from 'esbuild';
let buildStamp = process.env.CF_PAGES_COMMIT_SHA || 'dev';
if (buildStamp === 'dev') { try { buildStamp = execFileSync('git', ['rev-parse', 'HEAD'], { encoding: 'utf8' }).trim(); } catch { /* Archives have no Git metadata. */ } }

// Bundle once for the synchronous head script. The same bytes go into every English page.
const localeRedirect = buildSync({
  entryPoints: [fileURLToPath(new URL('./src/locale-redirect.ts', import.meta.url))],
  bundle: true,
  format: 'iife',
  minify: true,
  write: false,
}).outputFiles[0].text.trim();

export default defineConfig({ output: 'static', integrations: [react(), localizedErrorPages()], outDir: '../../dist', vite: { define: { 'import.meta.env.PUBLIC_BUILD_STAMP': JSON.stringify(buildStamp), 'import.meta.env.LOCALE_REDIRECT_SCRIPT': JSON.stringify(localeRedirect) }, plugins:[dependencyReport('client')], worker: { format: 'es', plugins:()=>[sharedPdfApi(), dependencyReport('worker')] } } });
