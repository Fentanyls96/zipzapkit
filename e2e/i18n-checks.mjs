// Expected copy is read at test time, so these cases work with pseudo and final translations.
import assert from 'node:assert/strict';
import { readFile, readdir } from 'node:fs/promises';
import { JSDOM } from 'jsdom';

const enabled = ['en', 'es', 'fr', 'de', 'pt', 'it', 'ja', 'zh-CN'];
const json = async path => JSON.parse(await readFile(path, 'utf8'));
async function catalog(locale) {
  const shell = Object.fromEntries(await Promise.all(['messages','discovery','legal','guides'].map(async key => [key, await json(`i18n/${locale}/shell/${key}.json`)])));
  const tools = Object.fromEntries(await Promise.all((await readdir(`i18n/${locale}/tools`)).map(async file => [file.slice(0,-5), await json(`i18n/${locale}/tools/${file}`)])));
  return {...shell, tools};
}
const copy = Object.fromEntries(await Promise.all(enabled.map(async locale => [locale, await catalog(locale)])));
const strings = value => typeof value === 'string' ? [value] : value && typeof value === 'object' ? Object.values(value).flatMap(strings) : [];
const plain = value => value.replace(/\*\*/g, '').replace(/\s+/g, ' ').trim();
async function ready(page) {
  const inputs = page.getByTestId('file-input');
  if (await inputs.count()) await page.waitForFunction(() => !document.querySelector('[data-testid=file-input]')?.disabled);
}
async function goto(page, path) {
  const response = await page.goto(new URL(path, page.url()).href, {waitUntil:'load'});
  assert.equal(response.status(), 200, path);
  await ready(page);
}
export function noEnglish(text, locale) {
  // Strip complete translated phrases first: pseudo translations intentionally contain English.
  // An English fallback without its locale marker remains and fails the same check.
  let remainder = plain(text);
  for (const value of [...new Set(strings(copy[locale]).map(plain))].sort((a,b)=>b.length-a.length)) {
    if (!value || value.includes('{')) continue;
    remainder = remainder.split(value).join(' ');
  }
  for (const value of new Set(strings(copy.en).map(plain))) {
    if (value.split(/\s+/).length < 3 || value.includes('{') || /\.(?:pdf|png|jpe?g|csv|xlsx)\b/i.test(value)) continue;
    assert.ok(!remainder.includes(value), `Untranslated visible copy: ${value}`);
  }
}
export const i18nCases = [
  {
    id:'i18n-sitemap-pages', slug:'es', path:'/es/', downloads:false, until:async()=>true,
    check:async({page})=>{
      const response=await page.request.get(new URL('/sitemap.xml',page.url()).href);
      assert.equal(response.status(),200);
      const dom=new JSDOM(await response.text(),{contentType:'application/xml'});
      const entries=[...dom.window.document.querySelectorAll('url')];
      for(const locale of enabled) assert.ok(entries.some(entry=>new URL(entry.querySelector('loc').textContent).pathname=== (locale==='en'?'/':`/${locale}/`)));
      for(const entry of entries){
        const url=entry.querySelector('loc').textContent, path=new URL(url).pathname;
        const siblings=[...entry.getElementsByTagNameNS('http://www.w3.org/1999/xhtml','link')].map(link=>({locale:link.getAttribute('hreflang'),href:link.getAttribute('href')}));
        assert.deepEqual(siblings.map(link=>link.locale).sort(),[...enabled,'x-default'].sort());
        if(!/^\/(?:es|ja)\//.test(path))continue;
        const locale=path.split('/')[1];
        await goto(page,path);
        assert.equal(await page.locator('html').getAttribute('lang'),locale,path);
        assert.equal(await page.locator('link[rel=canonical]').getAttribute('href'),url,path);
        assert.deepEqual(await page.locator('link[hreflang]').evaluateAll(nodes=>nodes.map(node=>({locale:node.hreflang,href:node.href}))),siblings,path);
        assert.equal(await page.locator('meta[property="og:locale"]').getAttribute('content'),locale==='es'?'es_ES':'ja_JP');
        const graph=JSON.parse(await page.locator('script[type="application/ld+json"]').textContent())['@graph'];
        for(const node of graph.filter(node=>['WebPage','FAQPage','Article','SoftwareApplication'].includes(node['@type'])))assert.equal(node.inLanguage,locale,path);
      }
      dom.window.close();
    },
  },
  {
    id:'i18n-visible-copy', slug:'es', path:'/es/', downloads:false, until:async()=>true,
    check:async({page})=>{
      const t=copy.es, guide=t.guides[0];
      for(const [path,h1] of [['/es/',t.messages.homeTitle],['/es/pdf-kit/',t.tools['pdf-kit'].content.h1],['/es/bank-pdf-to-excel/',t.tools['bank-pdf-to-excel'].content.h1],[`/es/guides/${guide.slug}/`,guide.title],['/es/privacy/',t.legal.privacy.title]]){
        await goto(page,path);
        assert.equal(await page.locator('h1').textContent(),h1);
        noEnglish(await page.locator('body').innerText(),'es');
      }
      assert.equal(await page.locator('.translation-note a').getAttribute('href'),'/privacy/');
      assert.equal(await page.locator('.translation-note').innerText(),t.messages.legalTranslationNote);
      await goto(page,'/privacy/');
      assert.equal(await page.locator('.translation-note').count(),0);
    },
  },
  {
    id:'i18n-home-download', slug:'es', path:'/es/', downloads:false, until:async()=>true,
    check:async({page})=>{
      const t=copy.es, ui=t.tools['image-convert'].content.ui;
      assert.equal(await page.getByTestId('box-drop-target').getByRole('button').first().textContent(),t.messages.chooseMany);
      await page.getByTestId('file-input').setInputFiles('packages/tools/pdf-kit/fixtures/pixel.png');
      await page.getByRole('button',{name:ui['action.convert'],exact:true}).click();
      const convert=page.getByRole('button',{name:ui['button.convertOne'].replace('{n}','1'),exact:true});
      await convert.waitFor();
      await page.waitForFunction(label=>{const button=[...document.querySelectorAll('main button')].find(node=>node.textContent===label);return button&&!button.disabled;},ui['button.convertOne'].replace('{n}','1'));
      await convert.click();
      await page.waitForFunction(()=>document.querySelector('[data-testid=tool-island]')?.dataset.state==='done');
      assert.ok((await page.getByTestId('kit-status').textContent()).includes(t.messages.bubbles.done));
      assert.ok((await page.getByRole('status').allTextContents()).some(text=>text.includes(ui.complete.replace('{converted}','1').replace('{skipped}','0'))));
      const [download]=await Promise.all([page.waitForEvent('download'),page.getByRole('button',{name:ui.download,exact:true}).click()]);
      assert.equal(await download.failure(),null);
      const bytes=await readFile(await download.path());
      assert.ok(bytes.length>0);assert.deepEqual([...bytes.subarray(0,3)],[255,216,255]);
      assert.equal(new URL(page.url()).pathname,'/es/image-convert/');
    },
  },
  {
    id:'i18n-language-links-and-islands', slug:'es/pdf-kit', downloads:false, until:async()=>true,
    check:async({page})=>{
      const nav=page.getByRole('navigation',{name:copy.es.messages.languageNav,exact:true});
      assert.equal(await nav.locator('[aria-current=page]').textContent(),'Español');
      assert.deepEqual(await nav.locator('a').evaluateAll(nodes=>nodes.map(node=>({text:node.textContent,path:node.getAttribute('href')}))),[{text:'English',path:'/pdf-kit/'},{text:'Français',path:'/fr/pdf-kit/'},{text:'Deutsch',path:'/de/pdf-kit/'},{text:'Português',path:'/pt/pdf-kit/'},{text:'Italiano',path:'/it/pdf-kit/'},{text:'日本語',path:'/ja/pdf-kit/'},{text:'简体中文',path:'/zh-CN/pdf-kit/'}]);
      for(const locale of enabled){
        const path=locale==='en'?'/pdf-kit/':`/${locale}/pdf-kit/`;
        const response=await page.request.get(new URL(path,page.url()).href),html=await response.text();
        assert.equal(response.status(),200);
        for(const other of enabled.filter(other=>other!=='en'&&other!==locale))assert.ok(!html.includes(`⟦${other}⟧`));
        const doc=new JSDOM(html).window.document;
        const serialized=doc.querySelector('astro-island').getAttribute('props');
        if(locale!=='en')assert.ok(!serialized.includes(JSON.stringify(copy.en.tools['pdf-kit'].content.answer)));
      }
      for(const locale of enabled.filter(locale=>locale!=='en')){
        const html=await readFile(`dist/${locale}/404.html`,'utf8'),doc=new JSDOM(html).window.document;
        assert.equal(doc.documentElement.lang,locale);
        assert.equal(doc.querySelector('h1').textContent,copy[locale].messages.notFoundTitle);
        assert.equal(doc.querySelector('main a').getAttribute('href'),`/${locale}/`);
      }
    },
  },
  ...enabled.filter(locale=>locale!=='en').flatMap(locale=>['','pdf-kit/'].map(tool=>({
    id:`i18n-mobile-${locale}-${tool?'tool':'home'}`,slug:`${locale}/${tool}`.replace(/\/$/,''),path:`/${locale}/${tool}`,viewport:{width:375,height:812},downloads:false,until:async()=>true,
    check:async({page})=>{
      assert.equal(await page.locator('html').getAttribute('lang'),locale);
      if(locale==='ja'){
        assert.equal(await page.locator('link[rel=preload][as=font]').count(),0);
        assert.match(await page.locator('h1').evaluate(node=>getComputedStyle(node).fontFamily),/Hiragino|Yu Gothic|Noto Sans JP|Meiryo/);
      }
      if(locale==='zh-CN'){
        assert.equal(await page.locator('link[rel=preload][as=font]').count(),0);
        assert.match(await page.locator('h1').evaluate(node=>getComputedStyle(node).fontFamily),/PingFang SC|Hiragino Sans GB|Microsoft YaHei|Noto Sans CJK SC/);
      }
    },
  }))),
];
