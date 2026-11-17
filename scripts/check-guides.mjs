import assert from 'node:assert/strict';
import { readFile, readdir } from 'node:fs/promises';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { loadEnv } from 'vite';
import { tsImport } from 'tsx/esm/api';

export async function checkGuides() {
  const { guides } = await tsImport('../apps/web/src/guides/en.ts', import.meta.url);
  const { guidePath, guideSource } = await tsImport('../apps/web/src/guides/discovery.ts', import.meta.url);
  const { toolRoutes } = await tsImport('../apps/web/src/catalog.ts', import.meta.url);
  const { site: configuredSite } = await tsImport('../apps/web/src/site.config.ts', import.meta.url);
  const { gitLastModified, assertLastModifiedDates } = await tsImport('../apps/web/src/build/git-lastmod.ts', import.meta.url);
  const { guideContentProblems, guidePageProblems, guideEmbedProblems, guideIndexProblems, guideGraphProblems, guideText } = await tsImport('./guide-checks.ts', import.meta.url);
  const { messages } = await tsImport('../apps/web/src/messages/en.ts', import.meta.url);
  const env = loadEnv('production', resolve('apps/web'), 'PUBLIC_');
  const site = { ...configuredSite, url: (env.PUBLIC_SITE_URL || configuredSite.url).replace(/\/$/, '') };
  const contentProblems = guideContentProblems(guides, toolRoutes);
  const date = gitLastModified(guideSource);
  assertLastModifiedDates([date], gitLastModified());
  const index = await readFile('dist/guides/index.html', 'utf8');
  assert.deepEqual(guidePageProblems(index, messages.guides, `${site.url}/guides/`), []);
  const graphFiles = (await readdir('dist/_astro')).filter(name => /^asset-graph-.*\.json$/.test(name));
  assert.ok(graphFiles.length, 'Missing emitted asset graph');
  const assets = (await Promise.all(graphFiles.map(name => readFile(`dist/_astro/${name}`, 'utf8').then(JSON.parse)))).flat();
  assert.deepEqual(guideIndexProblems(index, assets), [], 'Tool-free guides index');
  const sitemap = await readFile('dist/sitemap.xml', 'utf8');
  const llms = await readFile('dist/llms.txt', 'utf8'), full = await readFile('dist/llms-full.txt', 'utf8');
  for (const guide of guides) {
    const path = guidePath(guide), url = `${site.url}/${path}/`;
    const html = await readFile(`dist/${path}/index.html`, 'utf8');
    assert.deepEqual(guidePageProblems(html, guide.title, url, guide.answer), [], path);
    assert.deepEqual(guideGraphProblems(html, guide, site, date), [], path);
    assert.deepEqual(guideEmbedProblems(html, await readFile(`dist/${guide.tool}/index.html`, 'utf8')), [], path);
    assert.ok(index.includes(`href="/${path}/"`), `Missing guide in index: ${path}`);
    assert.ok(sitemap.includes(`<loc>${url}</loc>${date ? `<lastmod>${date}</lastmod>` : ''}`), `Missing guide sitemap date: ${path}`);
    for (const text of [guide.title, url, guide.answer]) assert.ok(llms.includes(text), `Missing guide in llms.txt: ${path}`);
    for (const text of [...guideText(guide), url]) assert.ok(full.includes(text), `Missing full guide text: ${path}`);
    for (const slug of [guide.tool, ...guide.related]) {
      const tool = await readFile(`dist/${slug}/index.html`, 'utf8');
      assert.ok(tool.includes(`href="/${path}/"`), `Missing guide link on ${slug}`);
      assert.ok(tool.indexOf(`href="/${path}/"`) > tool.indexOf('class="below-section faq"'), `Guide link must follow FAQ: ${slug}`);
    }
  }
  assert.match(await readFile('dist/index.html', 'utf8'), /<footer\b[\s\S]*href="\/guides\/"/, 'Missing Guides footer link');
  assert.deepEqual(contentProblems, [], 'Guide content checks');
  console.log(`Guides verified: ${guides.length} pages, content gates, metadata, discovery and tool-free index`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) await checkGuides();
