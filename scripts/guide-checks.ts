import { createRequire } from 'node:module';
import type { Guide } from '../apps/web/src/guides/en';
import type { ToolRoute } from '../apps/web/src/catalog';
import { guidePath } from '../apps/web/src/guides/discovery';
import { pageUrl, type SiteIdentity } from '../apps/web/src/discovery';
import { voiceProblems, faqProblems } from './design-checks';
import { truthProblems } from './truth-gate';

const { JSDOM } = createRequire(import.meta.url)('jsdom') as { JSDOM: new (html: string) => { window: { document: Document; close(): void } } };

export function guideText(guide: Guide): string[] {
  return [guide.title, guide.description, guide.answer, ...guide.steps,
    ...guide.sections.flatMap(section => [section.heading, section.body]),
    ...guide.faq.flatMap(faq => [faq.q, faq.a])];
}

export function guideContentProblems(guides: readonly Guide[], routes: readonly ToolRoute[]): string[] {
  const slugs = new Set<string>();
  return guides.flatMap(guide => {
    const problems: string[] = [];
    if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(guide.slug)) problems.push('Slug must be URL-safe');
    if (slugs.has(guide.slug)) problems.push('Duplicate slug');
    slugs.add(guide.slug);
    const tool = routes.find(route => route.slug === guide.tool && route.locale === 'en');
    for (const slug of [guide.tool, ...guide.related]) {
      if (!routes.some(route => route.slug === slug && route.locale === 'en')) problems.push(`Unknown tool page: ${slug}`);
    }
    const words = guide.answer.trim().split(/\s+/).filter(Boolean).length;
    if (words < 40 || words > 60) problems.push(`Answer must be 40–60 words (got ${words})`);
    problems.push(...voiceProblems(guideText(guide)), ...faqProblems(guide.faq),
      ...truthProblems(guideText(guide).join('\n'), tool ? [tool.manifest] : []));
    return problems.map(problem => `${guide.slug}: ${problem}`);
  });
}

export function guidePageProblems(html: string, title: string, url: string, answer?: string): string[] {
  const dom = new JSDOM(html), doc = dom.window.document, problems: string[] = [];
  try {
    if (doc.querySelectorAll('link[rel="canonical"]').length !== 1 || doc.querySelector('link[rel="canonical"]')?.getAttribute('href') !== url) problems.push('Incorrect canonical URL');
    if (doc.querySelectorAll('h1').length !== 1) problems.push('Expected exactly one H1');
    if (doc.querySelector('h1')?.textContent !== title) problems.push('H1 must equal title');
    if (answer !== undefined) {
      if (doc.querySelectorAll('main [data-answer]').length !== 1 || doc.querySelector('main p')?.textContent !== answer || !doc.querySelector('main p')?.hasAttribute('data-answer')) problems.push('Direct answer must be the first paragraph');
    }
  } finally { dom.window.close(); }
  return problems;
}

/** Compare the actual hydrated props with the named tool page, including its preset. */
export function guideEmbedProblems(html: string, toolHtml: string): string[] {
  const guide = new JSDOM(html), tool = new JSDOM(toolHtml), problems: string[] = [];
  try {
    const selector = 'astro-island[component-url*="ToolIsland."]';
    const embedded = guide.window.document.querySelectorAll(selector);
    const reference = tool.window.document.querySelector(selector);
    if (embedded.length !== 1 || !reference) return ['Expected the named ToolIsland'];
    const props = JSON.parse(embedded[0]!.getAttribute('props')!);
    const expected = JSON.parse(reference.getAttribute('props')!);
    for (const key of ['manifest', 'locale', 'preset', 'presetParams']) {
      if (JSON.stringify(props[key]) !== JSON.stringify(expected[key])) problems.push(`Embedded tool ${key} differs from its page`);
    }
  } catch { problems.push('Invalid embedded tool props'); }
  finally { guide.window.close(); tool.window.close(); }
  return problems;
}

export interface GuideAsset { file: string; imports: string[]; dynamicImports: string[]; assets: string[]; modules: string[] }

/** Traverse the emitted graph, including deferred imports and worker URL assets. */
export function guideIndexProblems(html: string, assets: readonly GuideAsset[]): string[] {
  const dom = new JSDOM(html), problems: string[] = [], visited = new Set<string>();
  const byFile = new Map(assets.map(asset => [asset.file, asset]));
  function visit(file: string) {
    file = file.replace(/^\//, '');
    if (visited.has(file)) return;
    visited.add(file);
    const asset = byFile.get(file);
    if (!asset) { problems.push(`Missing index script in asset graph: ${file}`); return; }
    for (const module of asset.modules) {
      if (/(?:\/src\/engine\/|\/src\/workers\/|ToolIsland|Workspace)/.test(module)) problems.push(`Tool code in guides index: ${module}`);
    }
    [...asset.imports, ...asset.dynamicImports, ...asset.assets.filter(path => /\.m?js$/.test(path))].forEach(visit);
  }
  try {
    const doc = dom.window.document;
    if (doc.querySelector('astro-island')) problems.push('Guides index must not hydrate a tool');
    for (const node of doc.querySelectorAll('script[src], link[rel="modulepreload"]')) visit(node.getAttribute('src') ?? node.getAttribute('href')!);
  } finally { dom.window.close(); }
  return problems;
}

export function guideGraphProblems(html: string, guide: Guide, site: SiteIdentity, dateModified?: string): string[] {
  const dom = new JSDOM(html), problems: string[] = [], url = pageUrl(guidePath(guide), site);
  try {
    const scripts = dom.window.document.querySelectorAll('script[type="application/ld+json"]');
    if (scripts.length !== 1) return ['Expected one structured data graph'];
    const graph = JSON.parse(scripts[0]!.textContent!)['@graph'] as Record<string, any>[];
    for (const type of ['Organization', 'WebSite', 'Article', 'FAQPage', 'BreadcrumbList']) {
      if (graph.filter(node => node['@type'] === type).length !== 1) problems.push(`Expected one ${type}`);
    }
    const article = graph.find(node => node['@type'] === 'Article');
    if (article?.url !== url || article?.headline !== guide.title || article?.description !== guide.description || article?.dateModified !== dateModified) problems.push('Incorrect Article metadata');
    const faq = graph.find(node => node['@type'] === 'FAQPage');
    if (faq?.url !== url || JSON.stringify(faq?.mainEntity?.map((item: any) => ({ q: item.name, a: item.acceptedAnswer?.text }))) !== JSON.stringify(guide.faq)) problems.push('Incorrect FAQPage');
    const crumbs = graph.find(node => node['@type'] === 'BreadcrumbList');
    if (JSON.stringify(crumbs?.itemListElement?.map((item: any) => item.item)) !== JSON.stringify([pageUrl('', site), pageUrl('guides', site), url])) problems.push('Incorrect breadcrumb URLs');
  } catch { problems.push('Invalid guide structured data'); }
  finally { dom.window.close(); }
  return problems;
}
