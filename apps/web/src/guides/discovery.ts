import { resolveContent } from '@repo/core';
import type { ToolRoute } from '../catalog';
import { identityGraph, pageUrl, type SiteIdentity } from '../discovery';
import { englishCopy } from '../locale-copy';
import { localePath } from '../locale-path';
import type { Locale } from '@repo/core/contract';
import type { Guide } from './en';

export const guideSource = 'apps/web/src/guides/en.ts';
export const guidePath = (guide: Guide) => `guides/${guide.slug}`;

/** Resolve page slugs, including presets, without importing a tool runtime. */
export function guideTool(slug: string, routes: readonly ToolRoute[], locale: Locale = 'en'): ToolRoute {
  const route = routes.find(route => route.slug === localePath(locale, `/${slug}/`).replace(/^\/|\/$/g, '') && route.locale === locale);
  if (!route) throw new Error(`Unknown guide tool page: ${slug}`);
  return route;
}

export function guideLinks(slugs: readonly string[], routes: readonly ToolRoute[], locale: Locale = 'en') {
  return slugs.map(slug => {
    const route = guideTool(slug, routes, locale);
    const content = resolveContent(route.manifest, route.locale, route.preset);
    return { slug, title: content.title, description: content.description };
  });
}

export function guideGraph(guide: Guide, site: SiteIdentity, dateModified?: string, locale: Locale = 'en', m = englishCopy.messages) {
  const url = new URL(localePath(locale, `/${guidePath(guide)}/`), site.url).href;
  return { '@context': 'https://schema.org', '@graph': [
    ...identityGraph(site, locale),
    { '@type': 'Article', inLanguage: locale, '@id': `${url}#article`, url, headline: guide.title, description: guide.description,
      ...(dateModified ? { dateModified } : {}),
      publisher: { '@id': `${site.url}/#organization` }, isPartOf: { '@id': `${site.url}/#website` },
      mainEntityOfPage: { '@id': `${url}#page` } },
    { '@type': 'FAQPage', inLanguage: locale, '@id': `${url}#page`, url, name: guide.title,
      isPartOf: { '@id': `${site.url}/#website` }, about: { '@id': `${url}#article` },
      breadcrumb: { '@id': `${url}#breadcrumbs` },
      mainEntity: guide.faq.map((faq, index) => ({ '@type': 'Question', '@id': `${url}#question-${index + 1}`, name: faq.q, acceptedAnswer: { '@type': 'Answer', text: faq.a } })) },
    { '@type': 'BreadcrumbList', '@id': `${url}#breadcrumbs`, itemListElement: [
      { name: m.home, item: new URL(localePath(locale, '/'), site.url).href },
      { name: m.guides, item: new URL(localePath(locale, '/guides/'), site.url).href },
      { name: guide.title, item: url },
    ].map((crumb, index) => ({ '@type': 'ListItem', position: index + 1, ...crumb })) },
  ] };
}

export function guidesText(guides: readonly Guide[], site: SiteIdentity, full = false) {
  return guides.map(guide => [
    `## ${guide.title}`, pageUrl(guidePath(guide), site),
    ...(full ? [guide.description] : []), guide.answer,
    ...(full ? [pageUrl(guide.tool, site), ...guide.steps.map((step, i) => `${i + 1}. ${step}`),
      ...guide.sections.map(section => `### ${section.heading}\n${section.body}`),
      ...guide.faq.map(faq => `### ${faq.q}\n${faq.a}`),
      ...guide.related.map(slug => pageUrl(slug, site))] : []),
  ].join('\n\n')).join('\n\n') + '\n';
}
