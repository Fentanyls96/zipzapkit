import { defineConfig } from 'astro/config';
import react from '@astrojs/react';
import { sharedPdfApi } from '../../scripts/pdf-assets.mjs';
import { dependencyReport } from '../../scripts/build-dependencies.mjs';
export default defineConfig({ output: 'static', integrations: [react()], outDir: '../../dist', vite: { plugins:[dependencyReport('client')], worker: { format: 'es', plugins:()=>[sharedPdfApi(), dependencyReport('worker')] } } });
