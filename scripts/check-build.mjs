import { readFile, access, readdir } from 'node:fs/promises';
import { resolve, dirname, relative, sep } from 'node:path';
import { existsSync, readFileSync } from 'node:fs';
import assert from 'node:assert/strict';
import { gzipSync } from 'node:zlib';
import { loadEnv } from 'vite';
import { repeatedLargeModules } from './build-dependencies.mjs';
import { inlineScriptHashes } from './write-headers.mjs';
import { tsImport } from 'tsx/esm/api';
const { toolCatalog, toolRoutes } = await tsImport('../apps/web/src/catalog.ts', import.meta.url);
const { htmlTruthProblems, llmsTruthProblems, componentTruthProblems } = await tsImport('./truth-gate.ts', import.meta.url);
const { skus } = await tsImport('../workers/gateway/src/skus.ts', import.meta.url);
const { paymentConfiguration } = await tsImport('../apps/web/src/license.ts', import.meta.url);
const { site: siteConfig } = await tsImport('../apps/web/src/site.config.ts', import.meta.url);
const { alternateLinks, processingRows, toolGraph } = await tsImport('../apps/web/src/discovery.ts', import.meta.url);
const { resolveContent } = await tsImport('../packages/core/src/content.ts', import.meta.url);
const { JSDOM } = await import('jsdom');
const { firstScreenWords, voiceProblems, faqProblems, pageVoiceProblems } = await tsImport('./design-checks.ts', import.meta.url);
const { messages } = await tsImport('../apps/web/src/messages/en.ts', import.meta.url);
const { discovery } = await tsImport('../apps/web/src/messages/discovery/en.ts', import.meta.url);
const { sizes: headSizes, phoneSizes: phoneHeadSizes } = JSON.parse(await readFile('apps/web/src/brand/kitten-head.json', 'utf8'));
const { sizes: mascotSizes } = JSON.parse(await readFile('apps/web/src/brand/mascot.json', 'utf8'));
const { partSrcSet } = await tsImport('../apps/web/src/brand/part-media.ts', import.meta.url);
const { create: createFont } = await import('fontkitten');
const { legalPages } = await tsImport('../apps/web/src/messages/legal/en.ts', import.meta.url);
// Pages under dist/<locale>/ are checked against that locale's copy from i18n/<locale>/ (planner, 2026-11-19).
const pageLocales = ['es', 'fr', 'de', 'pt', 'it', 'ja', 'zh-CN'].filter(locale => existsSync(resolve('dist', locale, 'index.html')));
const shellCopy = { en: { messages, discovery, legalPages } };
for (const locale of pageLocales) {
  const read = name => JSON.parse(readFileSync(`i18n/${locale}/shell/${name}.json`, 'utf8'));
  shellCopy[locale] = { messages: read('messages'), discovery: read('discovery'), legalPages: read('legal') };
}
const pageLocale = path => { const first = relative(resolve('dist'), path).split(sep)[0]; return pageLocales.includes(first) ? first : 'en'; };
const localeHref = (locale, path) => locale === 'en' ? path : `/${locale}${path}`;
const spaced = locale => !['ja', 'zh-CN', 'zh-TW', 'ko'].includes(locale);
for (const [label, copy] of Object.entries({ messages, discovery, legalPages })) assert.deepEqual(voiceProblems(copy, label), []);
for (const { manifest } of toolCatalog) {
  for (const [locale, content] of Object.entries(manifest.content)) {
    assert.deepEqual(voiceProblems([content.ui, content.faq], `${manifest.id}.${locale}`), []);
    assert.deepEqual(faqProblems(content.faq ?? []), []);
  }
}

const page = await readFile('dist/bank-pdf-to-excel/index.html','utf8');
assert.match(page,/application\/ld\+json/); assert.match(page,/SoftwareApplication/);
assert.match(await readFile('dist/llms.txt','utf8'),/Bank statement to Excel/);
for (const path of ['dist/llms-full.txt','dist/robots.txt','dist/sitemap.xml','dist/samples/statement.pdf']) await access(path);
const home = await readFile('dist/index.html','utf8');
assert.match(home,/data-action-picker-slot/,'Home must include the picker slot');
for(const {manifest} of toolCatalog) for(const preset of manifest.presets) {
  const html=await readFile(`dist/${preset.slug}/index.html`,'utf8');
  assert.match(html,/data-action-picker-slot/);
  assert.ok(preset.content.en.title && preset.content.en.description);
}
const externalScripts = html => [...html.matchAll(/<script\b[^>]*\bsrc="([^"]+)"[^>]*>/gi)].map(match => match[1]);
const startupScripts = externalScripts(home);
assert.equal(startupScripts.length, 1, 'Home must run the shared menu and session cleanup script');
const legalRoutes = ['terms', 'privacy', 'refund'];
const sitemap = await readFile('dist/sitemap.xml', 'utf8');
function checkFooter(html, label, locale = 'en') {
  const messages = shellCopy[locale].messages;
  const footer = html.match(/<footer\b[^>]*>([\s\S]*?)<\/footer>/i)?.[1];
  assert.ok(footer, `Missing footer: ${label}`);
  assert.ok(footer.includes(`href="${localeHref(locale, '/about/')}"`), `Missing About footer link: ${label}`);
  const footerDom = new JSDOM(footer);
  try { assert.ok(footerDom.window.document.body.textContent.includes(messages.footer), `Missing footer line: ${label}`); } finally { footerDom.window.close(); }
  for (const route of legalRoutes) assert.ok(footer.includes(`href="${localeHref(locale, `/${route}/`)}"`), `Missing ${route} footer link: ${label}`);
  const support = footer.match(/href="mailto:([^"\s]+@[^"\s]+)"[^>]*>([^<]+)<\/a>/);
  assert.ok(support, `Missing support email: ${label}`);
  assert.equal(support[1], support[2], `Support email label differs from destination: ${label}`);
}
checkFooter(home, 'home');
checkFooter(page, 'tool');
for (const route of [...legalRoutes, 'about', '404']) {
  const html = await readFile(route === '404' ? 'dist/404.html' : `dist/${route}/index.html`, 'utf8');
  checkFooter(html, route);
  const dom = new JSDOM(html), doc = dom.window.document;
  try {
    if (route === 'about' || route === '404') {
      const text = selector => [...doc.querySelectorAll(`main ${selector}`)].map(node => node.textContent);
      assert.deepEqual(pageVoiceProblems({ headings: text(':is(h1,h2,h3)'), lines: text('p'), buttons: text(':is(button,.button)') }), [], `Page voice: ${route}`);
    }
    const scripts = [...doc.querySelectorAll('script')].filter(script => script.type !== 'application/ld+json');
    assert.equal(scripts.length, 1, `Static page must run only menu and session cleanup: ${route}`);
    assert.equal(scripts[0].type, 'module', `Cleanup must be a module: ${route}`);
    assert.deepEqual(externalScripts(html), startupScripts, `Unexpected static page script: ${route}`);
    assert.equal(doc.querySelectorAll('astro-island, link[rel="modulepreload"]').length, 0, `Framework JavaScript on static page: ${route}`);
    if (legalRoutes.includes(route)) {
      assert.equal(doc.querySelector('main picture, main .mascot, main .about-mascot'), null, `No illustration on legal page: ${route}`);
      assert.equal(doc.querySelector('link[rel=preload][as=image]'), null, `No image preload on legal page: ${route}`);
    }
    assert.match(html, /<title>[^<]+<\/title>/, `Missing title: ${route}`);
    assert.match(html, /<meta\b[^>]*name="description"[^>]*content="[^"]+"/, `Missing description: ${route}`);
    if (route !== '404') assert.ok(sitemap.includes(`/${route}/</loc>`), `Missing sitemap entry: ${route}`);
    if (route === 'refund' || route === 'terms') {
      const text = doc.body.textContent.replace(/\s+/g, ' ');
      assert.ok(text.includes(`Refunds can be requested within ${siteConfig.legal.refundDays} days of purchase.`), `Missing configured refund commitment: ${route}`);
    }
  } finally { dom.window.close(); }
}
const cleanupAssets = new Set();
async function inspectCleanup(path) {
  if (cleanupAssets.has(path)) return;
  cleanupAssets.add(path);
  const source = await readFile(path, 'utf8');
  assert.doesNotMatch(source, /react|astro-island|react-dom|node_modules/i, `Framework dependency in cleanup: ${path}`);
  for (const match of source.matchAll(/\b(?:from\s*|import\s*)(["'`])([^"'`]+\.m?js)\1/g)) {
    assert.ok(match[2].startsWith('.'), `External dependency in cleanup: ${match[2]}`);
    await inspectCleanup(resolve(dirname(path), match[2]));
  }
}
await inspectCleanup(resolve('dist', startupScripts[0].slice(1)));
const cleanupGzip = (await Promise.all([...cleanupAssets].map(async path => gzipSync(await readFile(path), { level: 9 }).length))).reduce((sum, bytes) => sum + bytes, 0);
// 3.5 KB since the header language menu (2026-11-20) joined the startup script; it was about 2.1 KB before.
assert.ok(cleanupGzip < 3500, `Session cleanup exceeds 3.5 KB gzip: ${cleanupGzip}`);
console.log(`Build verified: static pages have no framework JavaScript; cleanup ${cleanupGzip} bytes gzip; configured refund commitment preserved`);
// Follow only static imports, script tags and modulepreloads. Tool code loads after a route is chosen.
const visited = new Set();
async function inspect(path) {
  if (visited.has(path)) return;
  visited.add(path);
  const source = await readFile(path, 'utf8');
  assert.doesNotMatch(source,/pdfjs|pdf\.worker|pdfjs-dist/i,`PDF code reachable from home: ${path}`);
  assert.doesNotMatch(source,/exceljs/i,`Excel code reachable from home: ${path}`);
  for (const match of source.matchAll(/\b(?:from\s*|import\s*)(["'`])([^"'`]+\.m?js)\1/g)) {
    const specifier = match[2];
    if (specifier.startsWith('.')) await inspect(resolve(dirname(path),specifier));
    else if (specifier.startsWith('/')) await inspect(resolve('dist',specifier.slice(1)));
  }
}
assert.match(home,/HomeDropzone\./,'Home dropzone must hydrate');
assert.doesNotMatch(home,/component-url="[^"]*(?:ToolIsland|Workspace)\./,'Home must not hydrate a tool');
for (const match of home.matchAll(/(?:src|href|component-url|renderer-url)=["']([^"']+\.m?js)["']/g)) await inspect(resolve('dist', match[1].replace(/^\//,'')));
console.log('Build verified: tool page, JSON-LD, discovery files, sample and tool-free initial home');

const presetTitles=new Set(),presetDescriptions=new Set();
for(const slug of ['png-to-jpg','jpg-to-png','webp-to-jpg','jpg-to-webp','png-to-webp','compress-jpg','resize-image']) {
  const html=await readFile(`dist/${slug}/index.html`,'utf8');
  const title=html.match(/<title>([^<]+)<\/title>/)?.[1];
  const description=html.match(/name="description"[^>]*content="([^"]+)"/)?.[1];
  assert.ok(title && description,`Missing preset metadata: ${slug}`);
  assert.ok(!presetTitles.has(title),`Duplicate preset title: ${slug}`);presetTitles.add(title);
  assert.ok(!presetDescriptions.has(description),`Duplicate preset description: ${slug}`);presetDescriptions.add(description);
  assert.ok(sitemap.includes(`/${slug}/</loc>`),`Missing preset sitemap entry: ${slug}`);
}
await access('dist/image-convert/index.html');
console.log('Build verified: preset pages have distinct titles, descriptions and picker slots');

const paymentEnv = loadEnv('production', resolve('apps/web'), 'PUBLIC_');
const paymentConfigured = paymentConfiguration({ gatewayUrl: paymentEnv.PUBLIC_GATEWAY_URL, publicKey: paymentEnv.PUBLIC_LICENSE_PUBLIC_KEY, siteKey: paymentEnv.PUBLIC_TURNSTILE_SITE_KEY }) !== null;
const site = { ...siteConfig, url: (paymentEnv.PUBLIC_SITE_URL || siteConfig.url).replace(/\/$/, '') };
const configuredSkus = paymentConfigured ? skus.filter(sku => sku.priceMinor > 0) : [];
const manifests = toolCatalog.map(entry => entry.manifest);
const allTitles = new Set(), allDescriptions = new Set(), allCanonicals = new Set();
async function checkDiscovery(directory) {
  for (const entry of await readdir(directory, { withFileTypes: true })) {
    const path = resolve(directory, entry.name);
    if (entry.isDirectory()) { await checkDiscovery(path); continue; }
    if (!entry.name.endsWith('.html')) continue;
    const html = await readFile(path, 'utf8');
    const locale = pageLocale(path), messages = shellCopy[locale].messages, isHome = path === resolve('dist', locale === 'en' ? '' : locale, 'index.html');
    if (!paymentConfigured) {
      const header = html.match(/<header\b[^>]*class="site-header"[^>]*>([\s\S]*?)<\/header>/)?.[1] ?? '';
      assert.doesNotMatch(header, /\bpass\b|\blicen[cs]e\b|ManageLicense|astro-island/i, `Licence control in unconfigured header: ${path}`);
    }
    const route = toolRoutes.find(route => resolve('dist', route.slug, 'index.html') === path);
    const applicable = route ? [route.manifest] : manifests;
    assert.deepEqual(htmlTruthProblems(html, applicable, configuredSkus, site.legal), [], `Truth gate: ${path}`);
    const dom = new JSDOM(html), doc = dom.window.document;
    try {
      assert.equal(doc.querySelectorAll('h1').length, 1, `One H1: ${path}`);
      if (spaced(locale)) assert.ok(doc.querySelector('h1').textContent.trim().split(/\s+/).length <= (locale === 'en' ? 6 : 8), `H1 over six words: ${path}`);
      assert.doesNotMatch(doc.querySelector('h1').textContent, firstScreenWords, `Technical H1: ${path}`);
      const fonts = doc.querySelectorAll('link[rel=preload][as=font]');
      if (locale === 'en') {
        assert.equal(fonts.length, 1, `Preload only one heading font: ${path}`);
        assert.match(fonts[0].href, isHome ? /bricolage-grotesque-home\.woff2$/ : /bricolage-grotesque-latin-wght-normal.*\.woff2$/);
      } else assert.ok(fonts.length <= 1, `Preload at most one heading font: ${path}`);
      if (route || isHome) {
        const first = doc.querySelector('.first-screen');
        assert.ok(first, `Missing first screen: ${path}`);
        assert.deepEqual([...first.children].map(node => node.className), [route ? 'hero tool-hero' : 'hero index-hero', 'workspace-wrap']);
        assert.equal(first.querySelector('picture, .kitten-peek, .scene-bubble'), null, `No mascot in the drop box (brief v4.1): ${path}`);
        assert.equal(first.querySelector('.tool-island')?.getAttribute('data-state'), 'idle');
        assert.equal(first.querySelectorAll('[data-box-scene]').length, 1, `One box scene: ${path}`);
        assert.ok(first.querySelector('.box-target[role=region][tabindex="0"]'), `Keyboard box: ${path}`);
        assert.ok(first.querySelector('.box-label button'), `Real label button: ${path}`);
        assert.ok(first.querySelector('input[type=file]'), `Real file input: ${path}`);
        assert.equal(first.querySelector('.box-title')?.getAttribute('aria-hidden'), 'true');
        assert.ok(first.querySelector('.box-privacy')?.textContent.includes(messages.privacyTag));
        assert.equal(first.querySelector('.dropzone'), null);
        assert.doesNotMatch(first.querySelector('.tagline').textContent, firstScreenWords, `Technical first line: ${path}`);
        if (spaced(locale)) assert.ok(first.querySelector('.tagline').textContent.trim().split(/\s+/).length <= (locale === 'en' ? 12 : 16), `First line over twelve words: ${path}`);
        assert.doesNotMatch(first.querySelector('.box-target').textContent, firstScreenWords, `Technical box: ${path}`);
        assert.equal(first.querySelectorAll('[data-answer],.badges,.processing-table').length, 0);
      }
      const menu = doc.querySelector('[data-tools-menu]');
      assert.equal(doc.querySelectorAll('[data-tools-menu]').length, 1, `Missing unique menu: ${path}`);
      const trigger = menu.querySelector('button');
      assert.equal(trigger.textContent, messages.tools);
      assert.equal(trigger.getAttribute('aria-haspopup'), 'true');
      assert.equal(trigger.getAttribute('aria-expanded'), 'false');
      assert.equal(trigger.getAttribute('aria-controls'), menu.querySelector('.tools-panel').id);
      for (const tool of manifests) {
        const toolHref = localeHref(locale, `/${tool.id}/`), toolCopy = resolveContent(tool, locale);
        assert.equal(menu.querySelectorAll(`a[href="${toolHref}"]`).length, 1, `Menu tool: ${path} ${tool.id}`);
        const line = menu.querySelector(`a[href="${toolHref}"]`).nextElementSibling.textContent;
        assert.equal(line, toolCopy.ui.menuLine);
        if (spaced(locale)) assert.ok(line.trim().split(/\s+/).length <= (locale === 'en' ? 5 : 7), `Long menu line: ${tool.id}`);
        const toolItem=menu.querySelector(`[data-testid="tool-${tool.id}"]`).closest('li');
        const children=tool.actions.length ? tool.actions : tool.presets;
        assert.equal(toolItem.querySelectorAll('.directory-presets a').length,children.length);
        for(const action of tool.actions)assert.ok(toolItem.textContent.includes(toolCopy.ui[`action.${action.id}`]),`Missing action: ${action.id}`);
      }
      assert.deepEqual([...menu.querySelectorAll('[data-category]')].map(node => node.dataset.category), [...new Set(manifests.map(tool => tool.category))]);
      assert.equal(menu.querySelectorAll('a').length, manifests.reduce((count, tool) => count + 1 + (tool.actions.length || tool.presets.length), 1));
      assert.equal(menu.querySelector('.menu-home').textContent, messages.menuHome);
      assert.equal(menu.querySelector('.menu-home').getAttribute('href'), localeHref(locale, '/'));
      if (isHome) assert.equal(doc.querySelector('main .directory-columns').innerHTML, menu.querySelector('.directory-columns').innerHTML, 'Home and header must use the same directory');
      const metadata = [doc.title, doc.querySelector('meta[name="description"]').content, doc.querySelector('link[rel="canonical"]').href];
      // Titles and descriptions must be unique within a language (Spanish and Portuguese both say "Comprimir PDF"); canonicals site-wide.
      for (const [index, seen] of [allTitles, allDescriptions, allCanonicals].entries()) { const key = index < 2 ? `${locale}\u0000${metadata[index]}` : metadata[index]; assert.ok(metadata[index] && !seen.has(key), `Duplicate or empty page metadata: ${path}`); seen.add(key); }
      assert.ok(doc.querySelector('a.skip[href="#main"]') && doc.querySelector('main#main'), `Skip link: ${path}`);
      const fontStyles = [...doc.querySelectorAll('style')].map(style => style.textContent).join('');
      assert.match(fontStyles, /font-display:\s*swap/, `Font swap: ${path}`);
      for (const property of ['size-adjust', 'ascent-override', 'descent-override', 'line-gap-override']) assert.ok(fontStyles.includes(property), `Font metric fallback: ${path} ${property}`);
      checkFooter(html, path, locale);
      if (path.endsWith('/404.html')) assert.ok(doc.querySelector(`main a[href="${localeHref(locale, '/')}"]`), '404 must offer a link home');
      assert.equal(doc.querySelector('.privacy-chip'), null);
      assert.ok(doc.querySelector('.site-header .header-nav').textContent.includes(messages.tools), `Header must offer Tools: ${path}`); // the language button sits before it (2026-11-20)
      assert.equal(doc.querySelector('meta[property="og:image"]')?.getAttribute('content'), `${site.url}/assets/social-card.jpg`);
      assert.equal(doc.querySelector('meta[name="twitter:card"]')?.getAttribute('content'), 'summary_large_image');
      assert.equal(doc.querySelector('meta[name="twitter:image"]')?.getAttribute('content'), `${site.url}/assets/social-card.jpg`);
      const picture = doc.querySelector('picture.kitten-head, picture.about-mascot');
      const imagePreloads = doc.querySelectorAll('link[rel=preload][as=image]');
      assert.equal(imagePreloads.length, picture ? 1 : 0, `Preload only visible mascot: ${path}`);
      if (picture) {
        const image = picture.querySelector('img'), webp = picture.querySelector('source[type="image/webp"]:not([media])');
        assert.equal(picture.getAttribute('aria-hidden'), 'true');
        assert.equal(image.getAttribute('alt'), '');assert.equal(image.getAttribute('aria-hidden'), 'true');
        const isHead = picture.classList.contains('kitten-head');
        const dimensions = isHead ? phoneHeadSizes[0] : mascotSizes[0];
        assert.equal(image.getAttribute('width'), String(dimensions.width));assert.equal(image.getAttribute('height'), String(dimensions.height));
        const kind = picture.classList.contains('kitten-head') ? 'kitten-head' : 'mascot';
        const sizes = isHead ? phoneHeadSizes : mascotSizes;
        assert.equal(image.getAttribute('srcset'), partSrcSet(sizes, 'png'));
        assert.equal(webp.getAttribute('srcset'), partSrcSet(sizes, 'webp'));
        assert.equal(imagePreloads[0].getAttribute('imagesrcset'), partSrcSet(sizes, 'avif'));
        assert.equal(imagePreloads[0].getAttribute('type'), 'image/avif');
      }
      const graph = JSON.parse(doc.querySelector('script[type="application/ld+json"]')?.textContent || '{}');
      assert.ok(Array.isArray(graph['@graph']), `Missing JSON-LD graph: ${path}`);
      assert.ok(graph['@graph'].some(node => node['@type'] === 'Organization' && node.email === site.supportEmail), `Missing organization identity: ${path}`);
      assert.ok(graph['@graph'].some(node => node['@type'] === 'WebSite'), `Missing website: ${path}`);
      assert.ok(graph['@graph'].some(node => node['@type'] === 'BreadcrumbList'), `Missing breadcrumbs: ${path}`);
      assert.doesNotMatch(JSON.stringify(graph), /"(?:Person|aggregateRating|reviewCount|ratingValue)"/, `Unsupported identity or reviews: ${path}`);
      if (route) {
        const content = resolveContent(route.manifest, route.locale, route.preset);
        const islandProps = JSON.parse(doc.querySelector('astro-island').getAttribute('props'));
        const presetParams = Object.fromEntries(Object.entries(islandProps.presetParams[1]).map(([key, value]) => [key, value[1]]));
        assert.deepEqual(presetParams, route.preset?.params ?? {}, `Preset params in generated page: ${path}`);
        if (locale === 'en') assert.deepEqual(voiceProblems([content.ui,content.faq]), [], `Preset voice: ${path}`);
        assert.equal(doc.querySelector('.box-title')?.textContent, content.ui.bubbleIdle, `Tool title: ${path}`);
        const presetAccepts = route.manifest.actions.find(action => action.presetId === route.preset?.id)?.accepts;
        // The hint is the file kind plus the limit read from the manifest, so the words cannot drift from what the page takes.
        const typeHint = presetAccepts?.length === 1 ? content.ui[`dropHint.${presetAccepts[0]}`] ?? content.ui.dropHint : content.ui.dropHint;
        const fileLimit = route.manifest.actions.find(action => action.presetId === route.preset?.id)?.maxFiles ?? Math.max(1, ...route.manifest.actions.map(action => action.maxFiles));
        assert.equal(doc.querySelector('.box-label .label-hint')?.textContent, [typeHint?.replace(/\.$/, ''), fileLimit > 1 ? messages.dropLimitMany.replace('{n}', String(fileLimit)) : messages.dropLimitOne].filter(Boolean).join('. '), `Tool label: ${path}`);
        assert.deepEqual([...doc.querySelectorAll('.box-label button')].map(node => node.textContent), [fileLimit > 1 ? messages.chooseMany : messages.choose, ...route.manifest.samples.map(sample => content.sampleLabels[sample.id])], `Tool controls: ${path}`);
        assert.equal(doc.querySelector('.details > [data-answer]')?.textContent, content.answer, `Answer must be under The details after FAQ: ${path}`);
        assert.deepEqual(graph, toolGraph(route, content, site, { configured: paymentConfigured, skus }, shellCopy[locale]), `Graph differs from manifest: ${path}`);
        assert.equal(doc.querySelector('link[rel="canonical"]')?.getAttribute('href'), `${site.url}/${route.slug}/`, `Wrong canonical: ${path}`);
        assert.deepEqual([...doc.querySelectorAll('link[hreflang]')].map(node => ({ locale: node.getAttribute('hreflang'), href: node.getAttribute('href') })), alternateLinks(route, toolRoutes, site), `Wrong locale alternates: ${path}`);
        assert.deepEqual([...doc.querySelectorAll('.processing-table tbody tr')].map(row => [...row.children].map(cell => cell.textContent)), processingRows(route.manifest, locale, shellCopy[locale].discovery).map(row => [row.label, row.local, row.remote]), `Processing facts differ from manifest: ${path}`);
        assert.equal(!!doc.querySelector('.next-tools'), route.manifest.related.length > 0, `Only populated related navigation: ${path}`);
        const sections = [...doc.querySelectorAll('main > section')];
        assert.ok(sections.indexOf(doc.querySelector('.faq')) < sections.indexOf(doc.querySelector('.details')), `Details must follow FAQ: ${path}`);
        assert.equal(doc.querySelector('.details h2')?.textContent, messages.details);
        const answerWords = content.answer.trim().split(/\s+/).length;
        if (locale === 'en') assert.ok(answerWords >= 45 && answerWords <= 60, `Answer length: ${path}`);
        else if (spaced(locale)) assert.ok(answerWords >= 35 && answerWords <= 90, `Answer length: ${path}`);
      }
    } finally { dom.window.close(); }
  }
}
await checkDiscovery(resolve('dist'));
for (const name of ['llms.txt', 'llms-full.txt']) assert.deepEqual(llmsTruthProblems(await readFile(`dist/${name}`, 'utf8'), manifests, configuredSkus, site.legal), [], `Truth gate: ${name}`);
await access('dist/about/index.html');
assert.ok(sitemap.includes('/about/</loc>'), 'Missing About in sitemap');
const robots = await readFile('dist/robots.txt', 'utf8');
for (const agent of ['*', 'GPTBot', 'OAI-SearchBot', 'ClaudeBot', 'PerplexityBot', 'Google-Extended']) assert.ok(robots.includes(`User-agent: ${agent}\nAllow: /`), `Missing crawler allow: ${agent}`);
assert.ok(robots.includes(`Sitemap: ${site.url}/sitemap.xml`), 'Missing robots sitemap');
console.log('Build verified: truth gate, manifest answers, linked graphs, locale links, processing facts, Next, About and crawler discovery');
async function checkPaymentAssets(directory) {
  for (const entry of await readdir(directory, { withFileTypes: true })) {
    const path = resolve(directory, entry.name);
    if (entry.isDirectory()) { await checkPaymentAssets(path); continue; }
    if (!/\.(?:html|m?js|json)$/.test(entry.name)) continue;
    const source = await readFile(path, 'utf8');
    assert.doesNotMatch(source, /simulate-unlock/, `Development unlock in production: ${path}`);
    if (!paymentConfigured) {
      assert.doesNotMatch(source, /challenges\.cloudflare\.com\/turnstile|turnstile\/v0\/api\.js/, `Turnstile script in unconfigured build: ${path}`);
      if (paymentEnv.PUBLIC_GATEWAY_URL) assert.ok(!source.includes(paymentEnv.PUBLIC_GATEWAY_URL), `Gateway URL in unconfigured build: ${path}`);
      assert.doesNotMatch(source, /https?:\/\/gateway\.[^\s"'<>]+/, `Gateway URL in unconfigured build: ${path}`);
    }
  }
}
await checkPaymentAssets(resolve('dist'));
console.log(`Build verified: production unlock controls${paymentConfigured ? '' : ', no gateway URL or Turnstile script with payment unconfigured'}`);

// Rollup module metadata catches duplicates even when minification changes bytes.
// Include raw URL assets, which previously concealed the second ExcelJS copy.
const assets=await readdir('dist/_astro');
assert.ok(!assets.some(name=>/^LiberationSans.*\.ttf$/i.test(name)),'GPL PDF fallback fonts must not ship');
await access('dist/notices/pdf-kit.txt');
assert.ok(assets.some(name=>name.endsWith('.bcmap')),'PDF character maps must be emitted');
assert.ok(assets.some(name=>name.endsWith('.pfb')),'Permissive PDF fallback fonts must be emitted');
const reports=assets.filter(name=>/^dependency-report-.*\.json$/.test(name));
assert.ok(reports.length,'Missing dependency build reports');
const entries=(await Promise.all(reports.map(async name=>JSON.parse(await readFile(resolve('dist/_astro',name),'utf8'))))).flat();
for(const entry of entries.filter(entry=>['pdfjs-dist','@cantoo/pdf-lib','exceljs','fflate','mammoth','marked','htmlparser2','saxes'].includes(entry.dependency))) {
  for(const base of ['dist','dist/_astro']) assert.ok(!visited.has(resolve(base,entry.file)),`Tool engine dependency statically loaded by home: ${entry.file}`);
}
for(const path of visited) assert.doesNotMatch(path, /\/(?:bank|images|pdf|sheets|archives|documents)[.-][^/]+\.js$/, `Tool worker loaded by home: ${path}`);
console.log('Build verified: no tool engine chunks load on home');
const dependencies=new Map();
for(const entry of entries) {
  if(!dependencies.has(entry.dependency))dependencies.set(entry.dependency,new Map());
  const files=dependencies.get(entry.dependency);
  files.set(entry.file,Math.max(files.get(entry.file) ?? 0,entry.bytes));
}
assert.deepEqual(repeatedLargeModules(entries),[],'Large dependency module emitted more than once');
const excelFiles=[...(dependencies.get('exceljs') ?? new Map())].filter(([,bytes])=>bytes>=250_000).map(([file])=>file);
assert.ok(excelFiles.length<=1,'Expected at most one ExcelJS lazy module (zero once the in-house writer and reader replace it)');
for(const file of excelFiles)assert.ok(!page.includes(file),`ExcelJS referenced by initial tool HTML: ${file}`);
const initialVisited=new Set();
async function inspectInitial(path) {
  if(initialVisited.has(path))return;
  initialVisited.add(path);
  const source=await readFile(path,'utf8');
  for(const file of excelFiles)assert.notEqual(path,resolve('dist',file),'ExcelJS statically reachable from tool HTML');
  for(const match of source.matchAll(/(?:from\s*|import\s*)(["'`])([^"'`]+\.m?js)\1/g)) {
    if(match[2].startsWith('.'))await inspectInitial(resolve(dirname(path),match[2]));
    else if(match[2].startsWith('/'))await inspectInitial(resolve('dist',match[2].slice(1)));
  }
}
for(const match of page.matchAll(/(?:src|href)=["']([^"']+\.m?js)["']/g))await inspectInitial(resolve('dist',match[1].replace(/^\//,'')));
console.log('Build verified: one copy of each large dependency; ExcelJS excluded from initial tool HTML and static imports');

// Check emitted CSS declarations, including inline Astro styles. Minifiers may
// shorten hex values, so compare declarations rather than source spellings.
const { default: postcss } = await import('postcss');
const tokenSource = await readFile('apps/web/src/styles/tokens.css', 'utf8');
const tokens = Object.fromEntries([...tokenSource.matchAll(/(--[\w-]+):\s*(#[\da-f]+)/gi)].map(m=>[m[1],m[2].toLowerCase()]));
const normalizeHex = value => value.length === 4 ? '#' + [...value.slice(1)].map(c=>c+c).join('') : value.toLowerCase();
const seenTokens = new Set();
async function checkDesignAssets(directory) {
  for (const entry of await readdir(directory, { withFileTypes: true })) {
    const path = resolve(directory, entry.name);
    if (entry.isDirectory()) { await checkDesignAssets(path); continue; }
    if (!/\.(?:css|html|m?js|json|txt|webmanifest)$/.test(entry.name)) continue;
    const source = await readFile(path, 'utf8');
    assert.ok(!source.toLowerCase().includes(['man','rope'].join('')), `Retired font reference: ${path}`);
    const styles = entry.name.endsWith('.css') ? [source] : entry.name.endsWith('.html') ? [...source.matchAll(/<style\b[^>]*>([\s\S]*?)<\/style>/g)].map(m=>m[1]) : [];
    for (const css of styles) postcss.parse(css).walkDecls(decl => {
      const hex = decl.value.match(/#[\da-f]{3,8}\b/gi) ?? [];
      if (!hex.length) return;
      assert.ok(tokens[decl.prop], `Token-less hex in ${path}: ${decl.toString()}`);
      assert.equal(normalizeHex(decl.value), tokens[decl.prop], `Changed token ${decl.prop}`);
      seenTokens.add(decl.prop);
    });
  }
}
await checkDesignAssets(resolve('dist'));
assert.deepEqual([...seenTokens].sort(), Object.keys(tokens).sort(), 'All brief tokens emitted');
const { Resvg } = await import('@resvg/resvg-js');
const { iconSvg } = await import('./generate-icons.mjs');
await assert.rejects(access('dist/favicon.svg'), 'The retired bolt favicon must not ship');
for (const size of [16,32,180,512]) {
  const expected = new Resvg(iconSvg(size, size >= 180 ? '#FFFFFF' : ''), { fitTo: { mode: 'width', value: size } }).render().asPng();
  assert.deepEqual(await readFile(`dist/icon-${size}.png`), expected, `Icon must use the owner's kitten badge: ${size}`);
}
for (const [label, html] of [['home',home],['bank',page],['about',await readFile('dist/about/index.html','utf8')]]) {
  const dom = new JSDOM(html);
  try {
    const doc = dom.window.document;
    const headerLogo = doc.querySelector('.site-header .brand img.brand-logo');
    assert.match(headerLogo?.getAttribute('src') ?? '', /^\/assets\/logo-[0-9a-f]{8}-44\.png$/, `Header must use the owner's logo: ${label}`);
    assert.equal(headerLogo.getAttribute('alt'), '');
    assert.ok(doc.querySelector('.site-header .brand')?.getAttribute('aria-label')?.includes(site.name));
    if (label === 'about') assert.ok(doc.querySelector('picture.about-mascot[aria-hidden=true] img[alt=""]'));
    for (const status of doc.querySelectorAll('.tool-island [role=status]')) assert.ok(status.classList.contains('sr-only'),`Idle status must be hidden: ${label}`);
  } finally { dom.window.close(); }
}
const webmanifest = JSON.parse(await readFile('dist/site.webmanifest','utf8'));
assert.equal(webmanifest.name,site.name);
assert.deepEqual(webmanifest.icons.map(icon=>icon.sizes),['16x16','32x32','180x180','192x192','512x512']); // 192 px makes the site installable (offline-tools)
await access('dist/fonts/bricolage-grotesque-OFL.txt');
for (const path of ['apps/web/src/components','packages/tools/bank-pdf-to-excel/src/ui','packages/tools/image-convert/src/ui','packages/tools/zip-kit/src/ui','packages/tools/doc-text/src/ui']) {
  for (const name of await readdir(path)) if (name.endsWith('.tsx')) assert.deepEqual(componentTruthProblems(await readFile(resolve(path,name),'utf8'),manifests),[],`Static component truth: ${path}/${name}`);
}
console.log('Build verified: brief tokens, first screens, kitten, font, voice, icons and runtime duration boundary');

// Brief v4: the drop box is a plain dashed rectangle; the retired kraft scene must not return.
for (const file of await readdir('dist/_astro')) {
  if (!file.endsWith('.css')) continue;
  assert.doesNotMatch(await readFile(`dist/_astro/${file}`, 'utf8'), /\.kitten-|\.scene-bubble|\.label-tape|\.scene-bolts|--label-rotation/, `Retired scene styles: ${file}`);
}
console.log('Build verified: v4 drop box on every entry page');

// The design review sheet stays in the source (component and tests) but is not published.
await assert.rejects(access('dist/design'), 'The design review page must not be published');
for (const file of ['sitemap.xml', 'llms.txt', 'llms-full.txt']) assert.ok(!(await readFile(`dist/${file}`, 'utf8')).includes('/design/'), `Review page leaked to ${file}`);

// Security headers: one policy for every page, and every inline script on every page is allowed by hash.
const headers = await readFile('dist/_headers', 'utf8'), policy = /Content-Security-Policy: (.+)/.exec(headers)?.[1] ?? '';
for (const name of ['X-Content-Type-Options: nosniff', 'X-Frame-Options: DENY', 'Referrer-Policy: strict-origin-when-cross-origin', 'Strict-Transport-Security: ', 'Permissions-Policy: ', 'Cross-Origin-Opener-Policy: same-origin']) assert.ok(headers.includes(name), `Missing header: ${name}`);
for (const part of ["default-src 'self'", "object-src 'none'", "base-uri 'self'", "frame-ancestors 'none'", "form-action 'self'"]) assert.ok(policy.includes(part), `Policy lacks ${part}`);
const scriptPolicy = /script-src ([^;]+)/.exec(policy)?.[1] ?? '';
assert.ok(!/unsafe-inline|unsafe-eval(?!')|\*|https?:/.test(scriptPolicy.replace(/'wasm-unsafe-eval'/g, '')), 'Script policy must stay strict');
for (const line of headers.split('\n')) assert.ok(line.length <= 2000, 'Header line too long for the host');
async function checkInlineScripts(directory) {
  for (const entry of await readdir(directory, { withFileTypes: true })) {
    const path = resolve(directory, entry.name);
    if (entry.isDirectory()) { await checkInlineScripts(path); continue; }
    if (!entry.name.endsWith('.html')) continue;
    const html = await readFile(path, 'utf8');
    for (const hash of inlineScriptHashes(html)) assert.ok(scriptPolicy.includes(`'sha256-${hash}'`), `Inline script not allowed by the policy: ${path}`);
    assert.doesNotMatch(html, /\son[a-z]+="/, `Inline event handler: ${path}`);
  }
}
await checkInlineScripts(resolve('dist'));
console.log('Build verified: review page unpublished, security headers cover every inline script');
// Initial home Bricolage text must fit the subset, so no full-font request is hidden by the report.
const homeDom = new JSDOM(home), subset = createFont(await readFile('apps/web/public/fonts/bricolage-grotesque-home.woff2'));
assert.ok(!subset.isCollection);
for (const node of homeDom.window.document.querySelectorAll('h1,h2,h3,.box-title')) for (const char of node.textContent) {
  if (/[\n\r\t]/.test(char)) continue;
  assert.ok(subset.hasGlyphForCodePoint(char.codePointAt(0)), `Home font missing ${char}`);
}
assert.equal(subset.variationAxes.wght.min, 200); assert.equal(subset.variationAxes.wght.max, 800);
homeDom.window.close();
console.log('Build verified: tool-specific scene controls and complete home font subset');
