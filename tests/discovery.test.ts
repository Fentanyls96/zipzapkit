import { describe, expect, it } from 'vitest';
import { manifest as bank } from '../packages/tools/bank-pdf-to-excel/src/manifest';
import { manifest as image } from '../packages/tools/image-convert/src/manifest';
import { validateManifest } from '../packages/core/src/validate-manifest';
import { resolveContent } from '../packages/core/src/content';
import { routesFor } from '../apps/web/src/catalog';
import { acceptingTools, alternateLinks, llmsText, processingRows, toolGraph } from '../apps/web/src/discovery';
import { htmlTruthProblems, llmsTruthProblems, truthProblems } from '../scripts/truth-gate';
import { site as siteConfig } from '../apps/web/src/site.config';
import { legalPages } from '../apps/web/src/messages/legal/en';

const site = { name: 'Fixture tools', operator: 'Fixture tools operator', url: 'https://example.test', supportEmail: 'support@example.test' };
const sku = { id: 'test-pass', nameKey: 'weekPass', currency: 'USD', priceMinor: 375, durationSeconds: 604800, features: ['export-all-pages'] };
const payment = { configured: true, skus: [sku] };

describe('manifest discovery validation', () => {
  it('checks answers in every locale and preset and validates forward related references', () => {
    const source = structuredClone(bank);
    source.related = [image.id];
    expect(validateManifest(source, [], [], [bank.id, image.id])).toEqual([]);
    expect(validateManifest(source, [], [], [bank.id]).join()).toContain('Unknown related');
    source.content.fr = { answer: 'Too short.' };
    source.presets = [{ id: 'bad', slug: 'bad', params: {}, content: { en: { answer: `${bank.content.en.answer} Instantly.` } } }];
    const problems = validateManifest(source, [], [], [bank.id, image.id]).join('\n');
    expect(problems).toContain('45–60 words');
    expect(problems).toContain('Banned word');
    expect(problems).toContain('presets.bad');
  });
  it('rejects promotional claims even in negations and only permits lossless with lossless outputs', () => {
    for (const word of ['best', 'fastest', 'instantly', 'guaranteed', 'military-grade', '100% accurate', 'lossless']) {
      const source = structuredClone(image); source.content.en.tagline = `Not ${word}.`;
      expect(validateManifest(source).join()).toContain('Banned word');
    }
    const source = structuredClone(image);
    source.operations = [{ id: 'png', input: ['image/png'], output: ['image/png'], params: {} }];
    source.content.en.tagline = 'Lossless PNG encoding.';
    expect(validateManifest(source).some(problem => problem.includes('Banned word'))).toBe(false);
  });
});

describe('manifest-derived discovery', () => {
  it('uses exact locale routes and preset answers without manufacturing translations', () => {
    const source = structuredClone(image);
    source.content.fr = { title: 'French tool' };
    source.presets[0]!.content.fr = { title: 'French preset', answer: bank.content.en.answer };
    const routes = routesFor([source]);
    const french = routes.find(route => route.slug === 'fr/png-to-jpg')!;
    expect(resolveContent(source, 'fr', french.preset).answer).toBe(bank.content.en.answer);
    expect(alternateLinks(french, routes, site).map(link => link.locale)).toEqual(['en', 'fr', 'x-default']);
    const untranslated = routes.find(route => route.slug === 'jpg-to-png')!;
    expect(alternateLinks(untranslated, routes, site).map(link => link.locale)).toEqual(['en', 'x-default']);
    expect(routes.some(route => route.locale === 'ja')).toBe(false);
  });
  it('produces linked graph identities, FAQ, breadcrumbs and gated SKU offers', () => {
    const route = routesFor([bank])[0]!;
    const graph = toolGraph(route, bank.content.en, site, payment)['@graph'];
    expect(graph.map(node => node['@type'])).toEqual(['Organization', 'WebSite', 'SoftwareApplication', 'FAQPage', 'BreadcrumbList']);
    const json = JSON.stringify(graph);
    expect(json).toContain('support@example.test'); expect(json).toContain('3.75');
    expect(json).not.toMatch(/"(?:Person|aggregateRating|reviewCount)"/);
    expect(JSON.stringify(toolGraph(route, bank.content.en, site, { ...payment, configured: false }))).not.toContain('3.75');
    expect(JSON.stringify(toolGraph(routesFor([image])[0]!, image.content.en, site, payment))).not.toContain('3.75');
  });
  it('publishes formats, limits, limitations, privacy and measured rows only when present', () => {
    const legal = [{ slug: 'privacy', title: 'Privacy Policy' }];
    const full = llmsText([bank, image], site, { ...payment, configured: false }, legal, true);
    for (const text of [bank.content.en.answer, image.content.en.answer, '52 MB per file', '42 MB per file', bank.content.en.limitLabels.exportPages!, image.content.en.limitLabels.maxPixels!, 'PDF (application/pdf)', 'Excel (XLSX) (application/vnd.openxmlformats-officedocument.spreadsheetml.sheet)', 'ZIP (application/zip)', 'Known limitations', '/privacy/', '/about/', 'OCR are not supported']) expect(full).toContain(text);
    expect(full).not.toMatch(/application\/x-|exportPages|maxPixels|52428800 bytes/);
    expect(full).not.toContain('Pricing'); expect(full).not.toContain('Measured benchmarks');
    expect(truthProblems(full, [bank, image])).toEqual([]);
    const measured = structuredClone(bank);
    measured.benchmarks = [{ label: 'Fixture parse', inputBytes: 4096, medianMs: 25, runs: 3, device: 'Fixture device', measuredAt: '2026-11-16' }];
    const measuredText=llmsText([measured], site, payment, legal, true);
    expect(measuredText).toContain('Fixture parse: 4.1 KB; median 25 ms');
    expect(llmsTruthProblems(measuredText,[measured],payment.skus)).toEqual([]);
    expect(truthProblems('4.1 KB/s',[measured]).length).toBeGreaterThan(0);
  });
  it('changes processing facts with the network policy and omits undeclared workspace facts', () => {
    expect(processingRows(bank)).toHaveLength(5);
    const source = structuredClone(bank); source.network = 'optional-cloud';
    delete source.content.en.ui.browserStorage; delete source.content.en.ui.accountRequirement;
    const rows = processingRows(source);
    expect(rows).toHaveLength(3); expect(rows[1]!.local).toMatch(/opt-in/);
    source.network = 'assets-only'; expect(processingRows(source)[2]!.local).toMatch(/assets/);
  });
  it('suggests other tools by actual output MIME and size without self recommendations', () => {
    const next = structuredClone(image); next.id = 'next-image'; next.accepts.maxBytes = 100;
    const output = { id: 'local', name: 'local.png', type: 'image/png', bytes: 90 };
    expect(acceptingTools(image.id, [output], [image, bank, next]).map(tool => tool.id)).toEqual(['next-image']);
    expect(acceptingTools(image.id, [{ ...output, bytes: 101 }], [next])).toEqual([]);
    expect(acceptingTools(image.id, [{ ...output, type: 'application/zip' }], [next])).toEqual([]);
  });
});

describe('built-output truth gate', () => {
  it('accepts configured legal commitments without authorizing invented durations or prices', () => {
    for (const page of [legalPages.refund, legalPages.terms]) {
      const copy = page.sections.flatMap(section => section.paragraphs).join(' ');
      expect(copy).toContain(`Refunds can be requested within ${siteConfig.legal.refundDays} days of purchase.`);
      expect(truthProblems(copy, [bank], [], siteConfig.legal)).toEqual([]);
    }
    const legal = { ...siteConfig.legal, amounts: [{ currency: 'USD', amountMinor: 1250 }] };
    expect(htmlTruthProblems('<p>14 days; $12.50</p>', [], [], legal)).toEqual([]);
    expect(truthProblems('15 days; $12.51', [], [], legal)).toHaveLength(2);
    expect(truthProblems('14 days; $12.50', [])).toHaveLength(2);
  });
  it('accepts equivalent units from limits and rejects fabricated dimensions, times, speeds and prices', () => {
    expect(truthProblems('40 MiB; 40 million pixels.', [image])).toEqual([]);
    expect(truthProblems('What happens if one file fails?', [image])).toEqual([]);
    for (const claim of ['2 ms', '.5 seconds', '50 seconds', '-40 MiB', '12 MB', '1920 pixels', '200 MB/s', '50 files/s', '$4.99', 'USD 4.99', '4.99 EUR', 'CHF 4.99', '4.99 dollars', 'two seconds']) expect(truthProblems(claim, [image]).length, claim).toBeGreaterThan(0);
    expect(truthProblems('USD 3.75; 7 days.', [bank], [sku])).toEqual([]);
    const measured = structuredClone(bank); measured.benchmarks = [{ label: 'Fixture', inputBytes: 1000, medianMs: 10, runs: 3, device: 'Fixture', measuredAt: '2026-11-16' }];
    expect(truthProblems('10 ms; 100 KB/s; 0.8 Mbps', [measured])).toEqual([]);
  });
  it('checks visible HTML, metadata and JSON-LD without treating CSS or hydration data as claims', () => {
    const html = '<style>p{width:123px}</style><astro-island props="123 ms"><p>40 <b>MiB</b></p></astro-island>';
    expect(htmlTruthProblems(html, [image])).toEqual([]);
    expect(htmlTruthProblems('<p>2<span>ms</span></p><meta name="description" content="Fastest"><p>fast<b>est</b></p>', [image]).join()).toContain('Banned claim');
    expect(htmlTruthProblems('<script type="application/ld+json">{"@type":"Offer","price":"1.00","priceCurrency":"USD"}</script>', [image]).join()).toContain('Offer price');
    expect(htmlTruthProblems('<script type="application/ld+json">{"@type":"Offer","@id":"#free","price":"0","priceCurrency":"USD"}</script>', [image])).toEqual([]);
  });
  it('requires an unsupported disclaimer for scanned documents and OCR', () => {
    expect(truthProblems('Scanned statements and OCR are not supported.', [bank])).toEqual([]);
    expect(truthProblems('Does it read scanned statements? Scans without text are not supported. OCR is not included.', [bank])).toEqual([]);
    expect(truthProblems('OCR reads scanned statements.', [bank]).join()).toContain('Missing unsupported disclaimer');
  });
  it('scopes each discovery text section to its own tool facts', () => {
    const text = `## ${bank.content.en.title}\n40 MiB\n\n## ${image.content.en.title}\n40 MiB`;
    expect(llmsTruthProblems(text, [bank, image])).toEqual(['Unsupported quantity: 40 MiB']);
  });
});
