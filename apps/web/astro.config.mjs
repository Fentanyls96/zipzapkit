import { defineConfig } from 'astro/config';
import react from '@astrojs/react';
import { localizedErrorPages } from './src/build/localized-error-pages';
import { sharedPdfApi } from '../../scripts/pdf-assets.mjs';
import { dependencyReport } from '../../scripts/build-dependencies.mjs';
import { execFileSync } from 'node:child_process';
let buildStamp = process.env.CF_PAGES_COMMIT_SHA || 'dev';
if (buildStamp === 'dev') { try { buildStamp = execFileSync('git', ['rev-parse', 'HEAD'], { encoding: 'utf8' }).trim(); } catch { /* Archives have no Git metadata. */ } }
export default defineConfig({ output: 'static', integrations: [react(), localizedErrorPages()], outDir: '../../dist', vite: { define: { 'import.meta.env.PUBLIC_BUILD_STAMP': JSON.stringify(buildStamp) }, plugins:[dependencyReport('client')], worker: { format: 'es', plugins:()=>[sharedPdfApi(), dependencyReport('worker')] } } });
