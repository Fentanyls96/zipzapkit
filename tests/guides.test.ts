import { describe, expect, it } from 'vitest';
import { toolRoutes } from '../apps/web/src/catalog';
import { guides, type Guide } from '../apps/web/src/guides/en';
import { guideGraph, guideTool, guidesText } from '../apps/web/src/guides/discovery';
import { guideContentProblems, guideEmbedProblems, guideGraphProblems, guideIndexProblems, guidePageProblems } from '../scripts/guide-checks';

const site = { name: 'Fixture tools', url: 'https://example.test', operator: 'Fixture operator', supportEmail: 'support@example.test' };
const date = '2026-11-10T12:00:00Z';
const sample: Guide = {
  slug: 'combine-tables', title: 'Combine tables', description: 'Combine tables by their headings.',
  answer: 'Choose the tables you want to combine and place them in the box. Columns are matched by heading so values stay under the right name. Read the preview, choose how to combine the files, and download the result to your device.',
  tool: 'merge-csv', steps: ['Choose the files.', 'Download the result.'],
  sections: [{ heading: 'Column order', body: 'Headings determine where values go.' }],
  faq: [{ q: 'Are the files uploaded?', a: 'No. They stay on your device.' }], related: ['csv-to-xlsx'],
};

describe('guide content checks', () => {
  it('accepts valid independent copy and resolves preset parameters exactly', () => {
    expect(guideContentProblems([sample], toolRoutes)).toEqual([]);
    const route = guideTool('merge-csv', toolRoutes);
    expect(route.manifest.id).toBe('sheet-kit');
    expect(route.preset?.params).toMatchObject({ mode: 'combine' });
    expect(guideTool('bank-pdf-to-excel', toolRoutes).preset).toBeNull();
    expect(() => guideTool('missing', toolRoutes)).toThrow('Unknown guide tool page');
  });
  it('validates all published guide text', () => {
    expect(guideContentProblems(guides, toolRoutes)).toEqual([]);
  });
  it('keeps published titles within the six-word H1 limit', () => {
    for (const guide of guides) expect(guide.title.trim().split(/\s+/).length, guide.slug).toBeLessThanOrEqual(6);
  });
  it('rejects duplicate and unsafe slugs, and references to absent pages', () => {
    expect(guideContentProblems([sample, sample], toolRoutes).join()).toContain('Duplicate slug');
    for (const slug of ['Bad', '../bad', 'has space', 'bad/', 'bad?x', '-bad', 'bad--slug']) {
      expect(guideContentProblems([{ ...sample, slug }], toolRoutes).join()).toContain('URL-safe');
    }
    expect(guideContentProblems([{ ...sample, tool: 'absent', related: ['also-absent'] }], toolRoutes).join()).toMatch(/Unknown tool page: absent.*Unknown tool page: also-absent/);
  });
  it('enforces both answer boundaries and the FAQ sentence limit', () => {
    for (const n of [39, 40, 60, 61]) {
      const problems = guideContentProblems([{ ...sample, answer: Array(n).fill('word').join(' ') }], toolRoutes);
      expect(problems.some(problem => problem.includes('40–60'))).toBe(n < 40 || n > 60);
    }
    expect(guideContentProblems([{ ...sample, faq: [{ q: 'Question?', a: 'One. Two. Three.' }] }], toolRoutes).join()).toContain('more than two sentences');
  });
  it('runs voice and truth gates on every text field, scoped to the embedded tool', () => {
    const mutations: Partial<Guide>[] = [
      { title: 'Simply combine' }, { description: 'Just combine' },
      { answer: sample.answer + ' Seamless.' }, { steps: ['Easily combine.'] },
      { sections: [{ heading: 'Powerful tables', body: 'Tables.' }] },
      { sections: [{ heading: 'Tables', body: 'Takes 7 ms.' }] },
      { faq: [{ q: 'Fastest?', a: 'Yes.' }] }, { faq: [{ q: 'Ready?', a: 'Done in 7 ms.' }] },
    ];
    for (const mutation of mutations) expect(guideContentProblems([{ ...sample, ...mutation }], toolRoutes).length).toBeGreaterThan(0);
  });
});

describe('built guide checks', () => {
  const url = 'https://example.test/guides/combine-tables/';
  const html = `<link rel="canonical" href="${url}"><main><h1>Combine tables</h1><p data-answer>${sample.answer}</p></main>`;
  it('requires the exact canonical, title, one H1 and the answer first', () => {
    expect(guidePageProblems(html, sample.title, url, sample.answer)).toEqual([]);
    expect(guidePageProblems(html.replace(url, '/wrong/'), sample.title, url).join()).toContain('canonical');
    expect(guidePageProblems(html.replace('</main>', '<h1>Extra</h1></main>'), sample.title, url).join()).toContain('exactly one H1');
    expect(guidePageProblems(html.replace('<p data-answer>', '<p>Earlier</p><p data-answer>'), sample.title, url, sample.answer).join()).toContain('first paragraph');
    expect(guidePageProblems(html.replace('data-answer', ''), sample.title, url, sample.answer).join()).toContain('first paragraph');
  });
  it('checks Article dates, FAQ answers, breadcrumbs and unique shared identities', () => {
    const graph = guideGraph(sample, site, date);
    const source = `<script type="application/ld+json">${JSON.stringify(graph)}</script>`;
    expect(guideGraphProblems(source, sample, site, date)).toEqual([]);
    expect(guideGraphProblems(source.replace(date, '2026-10-01'), sample, site, date).join()).toContain('Article');
    expect(guideGraphProblems(source.replace('No. They stay', 'Yes. They stay'), sample, site, date).join()).toContain('FAQPage');
    expect(guideGraphProblems(source.replace('https://example.test/guides/"', 'https://example.test/wrong/"'), sample, site, date).join()).toContain('breadcrumb');
    expect(graph['@graph'].map(node => node['@type'])).toEqual(['Organization', 'WebSite', 'Article', 'FAQPage', 'BreadcrumbList']);
    expect(JSON.stringify(guideGraph(sample, site))).not.toContain('dateModified');
  });
  it('requires the exact tool and preset props used on the named page', () => {
    const props = { manifest: [0, { id: [0, 'sheet-kit'] }], locale: [0, 'en'], preset: [0, { id: [0, 'merge-csv'] }], presetParams: [0, { mode: [0, 'combine'] }] };
    const island = (value: object) => `<astro-island component-url="/_astro/ToolIsland.fixture.js" props='${JSON.stringify(value)}'></astro-island>`;
    expect(guideEmbedProblems(island(props), island(props))).toEqual([]);
    for (const key of ['manifest', 'locale', 'preset', 'presetParams']) {
      expect(guideEmbedProblems(island({ ...props, [key]: [0, 'wrong'] }), island(props)).join()).toContain(key);
    }
    expect(guideEmbedProblems('', island(props)).join()).toContain('ToolIsland');
  });
  it('rejects hydrated tools and engines reached indirectly, including deferred worker assets', () => {
    const source = '<script src="/_astro/menu.js"></script>';
    const asset = (file: string, modules: string[] = [], imports: string[] = [], dynamicImports: string[] = [], assets: string[] = []) => ({ file, modules, imports, dynamicImports, assets });
    expect(guideIndexProblems(source, [asset('_astro/menu.js')])).toEqual([]);
    expect(guideIndexProblems(source, []).join()).toContain('Missing index script');
    expect(guideIndexProblems('<astro-island></astro-island>', []).join()).toContain('hydrate');
    for (const kind of ['imports', 'dynamicImports', 'assets'] as const) {
      const entry = asset('_astro/menu.js'); entry[kind] = ['_astro/engine.js'];
      expect(guideIndexProblems(source, [entry, asset('_astro/engine.js', ['packages/tools/sheet-kit/src/engine/index.ts'])]).join()).toContain('Tool code');
    }
  });
  it('publishes each answer in short discovery text and all wording in full text', () => {
    const short = guidesText([sample], site), full = guidesText([sample], site, true);
    for (const value of [sample.title, sample.answer, url]) expect(short).toContain(value);
    for (const value of [sample.description, ...sample.steps, sample.sections[0]!.heading, sample.sections[0]!.body, sample.faq[0]!.q, sample.faq[0]!.a, 'https://example.test/merge-csv/', 'https://example.test/csv-to-xlsx/']) expect(full).toContain(value);
  });
});
