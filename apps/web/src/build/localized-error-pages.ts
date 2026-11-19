import { readFile, rm, writeFile } from 'node:fs/promises';
import type { AstroIntegration } from 'astro';
import { locales } from '../locale-path';

/** Astro's directory output needs a flat error document for Cloudflare Pages. */
export function localizedErrorPages(): AstroIntegration {
  return {
    name: 'localized-error-pages',
    hooks: {
      'astro:build:done': async ({ dir }) => {
        for (const locale of locales.filter(locale => locale !== 'en')) {
          const folder = new URL(`${locale}/404.html/`, dir);
          const html = await readFile(new URL('index.html', folder));
          await rm(folder, { recursive: true });
          await writeFile(new URL(`${locale}/404.html`, dir), html);
        }
      },
    },
  };
}
