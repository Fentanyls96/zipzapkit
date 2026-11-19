import { toolRoutes } from '../catalog';
import { locales, localePath } from '../i18n';
import { unlocalizedPath } from '../locale-path';
import { site } from '../site.config';
import { legalPages } from '../messages/legal/en';
import { assertLastModifiedDates, gitLastModified } from '../build/git-lastmod';
import { guides } from '../guides/en';
import { guidePath, guideSource } from '../guides/discovery';
const escape = (value: string) => value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;');

export function GET() {
  const pages = [
    { path: '', source: 'apps/web/src/pages/index.astro' },
    { path: 'about/', source: 'apps/web/src/pages/about.astro' },
    { path: 'guides/', source: guideSource },
    ...guides.map(guide => ({ path: `${guidePath(guide)}/`, source: guideSource })),
    ...toolRoutes.filter(route=>route.locale === 'en').map(route => ({ path: `${route.slug}/`, source: `packages/tools/${route.manifest.id}/` })),
    ...Object.values(legalPages).map(page => ({ path: `${page.slug}/`, source: `apps/web/src/pages/${page.slug}.astro` })),
  ];
  // Presets share their tool's history; query each package only once per build.
  const dates = new Map([...new Set(pages.map(page => page.source))].map(source => [source, gitLastModified(source)]));
  assertLastModifiedDates(dates.values(), gitLastModified());
  const urls = pages.flatMap(({path,source}) => locales.map(locale=>({path:localePath(locale,`/${path}`),source}))).map(({ path, source }) => {
    const date = dates.get(source);
    return `<url><loc>${escape(`${site.url}${path}`)}</loc>${date === undefined ? '' : `<lastmod>${date}</lastmod>`}${[...locales.map(locale=>({locale,href:localePath(locale,unlocalizedPath(path))})),{locale:'x-default',href:unlocalizedPath(path)}].map(link=>`<xhtml:link rel="alternate" hreflang="${link.locale}" href="${escape(site.url+link.href)}"/>`).join('')}</url>`;
  }).join('');
  return new Response(`<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml">${urls}</urlset>`, { headers: { 'Content-Type': 'application/xml' } });
}
