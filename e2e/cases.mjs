// One entry per user journey: open the page, give it files, let it run, download, check the real output.
// Add a case for every new action, and for every defect that reached a reviewer or a user (see harness/escapes.json).
import assert from 'node:assert/strict';
import { i18nCases } from './i18n-checks.mjs';
import { unzipSync, strFromU8 } from 'fflate';
import { applyPatch } from 'diff';
import { readFile } from 'node:fs/promises';
import sharp from 'sharp';
import encodeQR from 'qr';
import { prepareZXingModule, readBarcodes } from 'zxing-wasm/reader';
import { archive, csvRows, pixels, near, readPdf, pdfPages, renderedPage, hasPicture, pickAction, movieInfo, waveInfo, flacInfo, playableMedia, mp4SampleEntries, mp4VideoPackets, webmVideoInfo, gifInfo } from './output-checks.mjs';

const fx = tool => name => `packages/tools/${tool}/fixtures/${name}`;
const pdf = fx('pdf-kit'), doc = fx('doc-text'), sheet = fx('sheet-kit'), zip = fx('zip-kit'), image = fx('image-convert'), real = name => doc('real-exports/' + name);
const statement = 'packages/tools/bank-pdf-to-excel/fixtures/statement.pdf';
// Distinctive upload names keep the runner's substring leak check meaningful:
// "statement" is a public action id and "location" occurs in a public page slug.
// The fixture bytes and the runner's file-name checks stay unchanged.
const usageStatement = { name: 'cedar-private-7b4f2.pdf', mimeType: 'application/pdf', buffer: await readFile(statement) };
const inline = (name, text, mimeType = 'text/plain') => ({ name, mimeType, buffer: Buffer.from(text) });
const starts = (bytes, text) => assert.equal(bytes.subarray(0, text.length).toString('latin1'), text, `expected a file starting with ${JSON.stringify(text)}`);
const textOf = download => download.bytes.toString('utf8');
const named = (downloads, pattern) => { const found = downloads.find(item => pattern.test(item.name)); assert.ok(found, `no download matching ${pattern}; got ${downloads.map(item => item.name).join(', ')}`); return found; };
const entries = download => Object.keys(unzipSync(new Uint8Array(download.bytes)));
const checkXlsxStyles = download => {
  const files = archive(download);
  const styles = files['xl/styles.xml'].toString('utf8');
  assert.match(styles, /<b\s*\/>/);
  assert.match(styles, /<fgColor rgb="FFFFD6D6"/);
  assert.match(styles, /<color rgb="FF9C0006"/);
  const worksheet = files['xl/worksheets/sheet1.xml'].toString('utf8');
  assert.match(worksheet, /<pane\b[^>]*ySplit="1"[^>]*state="frozen"/);
  assert.match(worksheet, /<autoFilter ref="A1:[A-Z]+1"/);
};

const fixturePages = [1, 2, 3, 4].map(n => `Fixture page ${n}`);
const csv = (name, text) => inline(name, text, 'text/csv');
const table = () => csv('items.csv', 'id,name,amount\n002,Tea,12\n001,Coffee,3\n003,Tea,20\n');
const csvDownload = downloads => csvRows(named(downloads, /\.csv$/).bytes);
const jsonDownload = downloads => {
  const value = textOf(named(downloads, /\.json$/));
  assert.match(value, /^\s*\[/, 'JSON array signature');
  return JSON.parse(value);
};
const imageCheck = (format, width, height, color) => async ({ downloads }) => {
  const bytes = named(downloads, new RegExp(`\\.${format === 'jpeg' ? 'jpe?g' : format}$`)).bytes;
  const data = await pixels(bytes, format, width, height);
  near([...data.subarray(0, 4)], color);
};
const checkPdf = (texts, rotations) => ({ downloads }) => pdfPages(named(downloads, /\.pdf$/).bytes, texts, rotations);
const withUsage = (tool, action, slug, check) => async result => {
  await check(result);
  assert.deepEqual(result.events.map(({ e, t, a, p }) => ({ e, t, a, p })),
    ['page_view', 'intake', 'operation_success', 'download'].map(e => ({ e, t: tool, a: action, p: slug })));
  for (const event of result.events) {
    assert.deepEqual(Object.keys(event).sort(), ['a', 'b', 'e', 'm', 'p', 'r', 't']);
    assert.equal(event.m, 'computer');
    assert.equal(event.r, '');
    assert.match(event.b, /^(?:dev|[a-f\d]{7,64})$/i);
  }
};
const pageCard = (page, index) => page.locator('.pdf-pages > li').nth(index);
const red = [254, 0, 0, 255];
// No existing WebP/GPS fixture fits these journeys. libwebp writes this inline
// WebP independently; the JPEG APP1 segment is hand-written synthetic XMP.
const redWebp = { name: 'red.webp', mimeType: 'image/webp', buffer: await sharp(await readFile(pdf('pixel.png'))).webp({ lossless: true }).toBuffer() };
const xmp = Buffer.from('http://ns.adobe.com/xap/1.0/\0<x:xmpmeta xmlns:x="adobe:ns:meta/"><rdf:RDF xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#"><rdf:Description xmlns:exif="http://ns.adobe.com/exif/1.0/" exif:GPSLatitude="1,0N" exif:GPSLongitude="2,0E"/></rdf:RDF></x:xmpmeta>');
const app1 = Buffer.alloc(4); app1[0] = 255; app1[1] = 225; app1.writeUInt16BE(xmp.length + 2, 2);
const jpeg = await readFile(pdf('pixel.jpg'));
const locatedPhoto = { name: 'cedar-private-8f2d4.jpg', mimeType: 'image/jpeg', buffer: Buffer.concat([jpeg.subarray(0, 2), app1, xmp, jpeg.subarray(2)]) };

async function solidPng(name, width, height, background) {
  return { name, mimeType: 'image/png', buffer: await sharp({ create: { width, height, channels: 4, background } }).png().toBuffer() };
}
const markPicture = await solidPng('cedar-mark-41.png', 360, 240, '#000000');
const redPicture = await solidPng('cedar-first-20.png', 200, 100, '#ff0000');
const bluePicture = await solidPng('cedar-second-15.png', 100, 150, '#0000ff');

async function markedRegions(downloads) {
  const data = await pixels(named(downloads, /\.png$/).bytes, 'png', 360, 240);
  const quadrants = [0, 0, 0, 0];
  for (let y = 0; y < 240; y++) for (let x = 0; x < 360; x++) {
    if (data[(y * 360 + x) * 4] > 0) quadrants[Number(x >= 180) + 2 * Number(y >= 120)]++;
  }
  return quadrants;
}

async function picturePdf({ downloads }) {
  await readPdf(named(downloads, /\.pdf$/).bytes, async document => {
    assert.equal(document.numPages, 1);
    const page = await document.getPage(1);
    assert.deepEqual(page.view, [0, 0, 1, 1]);
    await hasPicture(page);
    near([...(await renderedPage(page, 8)).data.subarray(0, 4)], red);
  });
}

async function toolLayout(page, phone = false) {
  const workspace = page.locator('.workspace-result.tool-layout');
  assert.equal(await workspace.locator('button.primary').count(), 1, 'one primary action');
  assert.equal(await workspace.locator('.tool-side-foot > button.pdf-primary.primary').count(), 1, 'the action stays in the panel foot');
  assert.equal((await workspace.locator('.tool-lock').innerText()).trim(), 'No upload, no account');
  if (phone) {
    // Look at the beginning of the files, without scrolling to the panel end.
    await workspace.evaluate(node => window.scrollTo(0, window.scrollY + node.getBoundingClientRect().top - 16));
    const foot = await workspace.locator('.tool-side-foot').evaluate(node => {
      const rect = node.getBoundingClientRect();
      return { top: rect.top, bottom: rect.bottom, position: getComputedStyle(node).position, viewport: innerHeight };
    });
    assert.equal(foot.position, 'sticky');
    assert.ok(foot.top >= 0 && foot.bottom <= foot.viewport + 1, 'the whole foot is in the viewport at the start of the files');
    const heights = await workspace.locator('button, .tool-option').evaluateAll(nodes => nodes.map(node => node.getBoundingClientRect().height));
    assert.ok(heights.every(height => height >= 40), `touch controls are at least 40px tall: ${heights}`);
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), 'no sideways scroll');
  }
}

async function loadedFilePictures(page) {
  const pictures = page.locator('.tool-file-card');
  for (let index = 0; index < await pictures.count(); index++) {
    await pictures.nth(index).scrollIntoViewIfNeeded();
    await page.waitForFunction(index => {
      const img = document.querySelectorAll('.tool-file-card')[index]?.querySelector('img');
      return img?.complete && img.naturalWidth > 0;
    }, index);
  }
}

const layoutMergeFiles = [
  { name: 'zebra.pdf', mimeType: 'application/pdf', buffer: await readFile(pdf('mixed.pdf')) },
  { name: 'alpha.pdf', mimeType: 'application/pdf', buffer: await readFile(pdf('blank.pdf')) },
  { name: 'middle.png', mimeType: 'image/png', buffer: await readFile(pdf('pixel.png')) },
];
// Legal trailing PDF whitespace, independent of the engine, makes a measurable
// saving possible without assuming any percentage or image recompression ratio.
const layoutCompressFile = { name: 'padded.pdf', mimeType: 'application/pdf', buffer: Buffer.concat([await readFile(pdf('blank.pdf')), Buffer.alloc(4096, 32)]) };

const offlineFailures = new WeakMap();
async function offlineReload(page, inspectCache) {
  await page.waitForSelector('html[data-offline=ready]', { timeout: 30000 });
  if (inspectCache) await inspectCache(page);
  const context = page.context();
  const probe = await context.newPage();
  await probe.goto(new URL('/', page.url()).href);
  try {
    await context.route('**/*', route => route.abort());
    await context.setOffline(true);
    assert.equal(await probe.evaluate(async () => {
      try { await fetch('/__offline-network-probe__/', { cache: 'no-store' }); return false; }
      catch { return true; }
    }), true, 'an uncached fetch must reject');
  } finally {
    await probe.close();
  }
  const failed = [];
  offlineFailures.set(page, failed);
  page.on('requestfailed', request => failed.push(request.url()));
  const response = await page.reload();
  assert.ok(response?.ok() && response.fromServiceWorker(), 'the worker served the reload');
  await page.waitForSelector('html[data-offline=ready]');
  await page.waitForSelector('[data-testid=file-input]:not([disabled])', { state: 'attached', timeout: 20000 });
}

function offlineDrop(fixtures, inspectCache) {
  return async page => {
    await offlineReload(page, inspectCache);
    const files = await Promise.all(fixtures.map(async ([path, type]) => ({
      name: path.split('/').at(-1), type, bytes: [...await readFile(path)],
    })));
    await page.getByTestId('box-drop-target').evaluate((target, files) => {
      const transfer = new DataTransfer();
      for (const file of files) transfer.items.add(new File([Uint8Array.from(file.bytes)], file.name, { type: file.type }));
      target.dispatchEvent(new DragEvent('drop', { bubbles: true, cancelable: true, dataTransfer: transfer }));
    }, files);
  };
}

async function bankCacheOnly(page) {
  const paths = await page.evaluate(async () => {
    const names = await caches.keys();
    if (names.length !== 1 || !/^zipzap-offline-[a-f\d]{64}$/.test(names[0])) throw new Error('expected one version cache');
    return (await (await caches.open(names[0])).keys()).map(key => new URL(key.url).pathname);
  });
  assert.deepEqual(paths.filter(path => path.endsWith('/')).sort(),
    ['/', '/bank-pdf-to-excel/', ...['es','fr','de','pt','it','ja','zh-CN'].flatMap(locale=>[`/${locale}/`,`/${locale}/offline/`]), '/offline/'].sort());
  assert.deepEqual(paths.filter(path => path.startsWith('/.offline/groups/')), ['/.offline/groups/bank-pdf-to-excel']);
  assert.ok(paths.includes('/site.webmanifest') && paths.includes('/samples/statement.pdf'));
  assert.equal(paths.filter(path => /\/_astro\/Workspace\./.test(path)).length, 1);
  assert.ok(paths.some(path => /\/_astro\/bank-.*\.js$/.test(path)));
  assert.ok(!paths.some(path => /\/_astro\/exceljs[.-]/i.test(path)));
  assert.ok(!paths.some(path => /\/_astro\/(?:archives|checksums|documents|images|pdf|sheets|text)-[^/]+\.js$/.test(path)));
}

const offlineCases = [
  {
    id: 'offline-statement', slug: 'bank-pdf-to-excel', before: offlineDrop([[statement, 'application/pdf']], bankCacheOnly),
    check: async ({ downloads, text, page }) => {
      assert.match(text, /Balances add up/);
      const workbook = archive(named(downloads, /\.xlsx$/));
      assert.match(workbook['xl/worksheets/sheet1.xml'].toString(), /<row\b/);
      assert.deepEqual(offlineFailures.get(page), []);
      const response = await page.goto(new URL('/merge-pdf/?action=merge', page.url()).href);
      assert.ok(response?.ok() && response.fromServiceWorker());
      assert.equal(await page.locator('h1').innerText(), "You're offline");
      assert.equal(await page.getByRole('link', { name: 'Go to the home page' }).getAttribute('href'), '/');
      assert.deepEqual(offlineFailures.get(page), []);
    },
  },
  {
    id: 'offline-pdf-merge', slug: 'merge-pdf',
    before: offlineDrop([[pdf('mixed.pdf'), 'application/pdf'], [pdf('blank.pdf'), 'application/pdf']]),
    check: async ({ downloads, page }) => {
      const count = async bytes => readPdf(bytes, doc => doc.numPages);
      const [mixed, blank] = await Promise.all([readFile(pdf('mixed.pdf')), readFile(pdf('blank.pdf'))]);
      assert.equal(await count(named(downloads, /\.pdf$/).bytes), await count(mixed) + await count(blank));
      assert.deepEqual(offlineFailures.get(page), []);
    },
  },
  {
    id: 'offline-excel-to-csv-real-export', slug: 'xlsx-to-csv',
    before: offlineDrop([[sheet('real-exports/libreoffice-mixed.xlsx'), 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet']]),
    check: async ({ downloads, page }) => {
      const csvs = archive(named(downloads, /\.zip$/));
      const names = ['sheet-1.csv', 'sheet-2.csv', 'sheet-3.csv'];
      assert.deepEqual(Object.keys(csvs).sort(), names);
      for (const name of names) {
        assert.deepEqual(csvs[name], await readFile(sheet('real-exports/expected/libreoffice-mixed/' + name)), name);
      }
      assert.deepEqual(offlineFailures.get(page), []);
    },
  },
  {
    id: 'offline-csv-to-excel', slug: 'csv-to-xlsx', before: offlineDrop([[sheet('bom.csv'), 'text/csv']]),
    check: ({ downloads, page }) => {
      const workbook = archive(named(downloads, /\.xlsx$/));
      assert.match(workbook['xl/worksheets/sheet1.xml'].toString(), /<row\b/);
      assert.match(Object.values(workbook).map(bytes => bytes.toString()).join(''), /Café/);
      assert.deepEqual(offlineFailures.get(page), []);
    },
  },
  {
    id: 'installable-home', slug: '', path: '/', downloads: false,
    until: page => page.evaluate(() => !!navigator.serviceWorker.controller),
    check: async ({ page }) => {
      const client = await page.context().newCDPSession(page);
      try {
        const { installabilityErrors } = await client.send('Page.getInstallabilityErrors');
        // Test contexts are incognito-like; Chrome reports that as an installability error. Every other error still fails.
        assert.deepEqual(installabilityErrors.filter(error => error.errorId !== 'in-incognito'), []);
      } finally {
        await client.detach();
      }
      const manifest = await page.evaluate(async () => (await fetch('/site.webmanifest')).json());
      assert.equal(manifest.id, '/');
      assert.equal(manifest.scope, '/');
      assert.equal(manifest.start_url, '/');
      assert.equal(manifest.display, 'standalone');
      for (const size of [192, 512]) assert.ok(manifest.icons.some(icon => icon.sizes === `${size}x${size}`));
    },
  },
];
const subtitleText = '\ufeff1\r\n00:00:01,000 --> 00:00:02,500\r\nFirst cue\r\n\r\n'
  + '2\r\n00:00:03.000 --> 00:00:04.000\r\nSecond cue\r\n\r\n'
  + '00:00:05,000 --> 00:00:06,000\r\nThird cue\r\n\r\n'
  + '4\r\n00:00:07,000 --> 00:00:08,000\r\nLast cue';
const subtitleFile = inline('cedar-scene-4d8.srt', subtitleText, 'application/x-subrip');
const gbkSource = '这是一个用于检测编码的中文样本文件，包含常见的汉字和标点符号。我们希望转换后的文字与原文完全一致，没有乱码。';
function gbkBytes(source) {
  // Use the platform decoder in reverse as an independent fixture generator.
  const decoder = new TextDecoder('gbk', { fatal: true }), bytes = new Map();
  for (let lead = 0x81; lead <= 0xfe; lead++) for (let trail = 0x40; trail <= 0xfe; trail++) {
    if (trail === 0x7f) continue;
    try { const char = decoder.decode(Uint8Array.of(lead, trail)); if (!bytes.has(char)) bytes.set(char, [lead, trail]); }
    catch { /* Unassigned GBK code point. */ }
  }
  return Buffer.from([...source].flatMap(char => char.charCodeAt(0) < 128 ? [char.charCodeAt(0)] : bytes.get(char) ?? assert.fail(char)));
}
const originalText = 'old line\n';
const revisedText = '<script>globalThis.reportRan = true</script><img src="https://example.invalid/report.png">\n';

const media = fx('media-kit');
const checkMovie = async (page, bytes, tracks, duration) => {
  const info = movieInfo(bytes);
  assert.deepEqual(info.tracks, tracks);
  assert.ok(Math.abs(info.duration - duration) <= 0.04);
  await playableMedia(page, bytes, 'video', duration);
};

// Capture a new input with the browser recorder, independent of the media engine.
async function recordWebm(page, { width, height, audio }) {
  if (audio) await page.locator('main h1').click();
  const data = await page.evaluate(async ({ width, height, audio }) => {
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const context = canvas.getContext('2d');
    const stream = canvas.captureStream(25);
    const audioContext = audio ? new AudioContext({ sampleRate: 48000 }) : null;
    const oscillator = audioContext?.createOscillator();
    if (oscillator) {
      const destination = audioContext.createMediaStreamDestination();
      oscillator.connect(destination);
      stream.addTrack(destination.stream.getAudioTracks()[0]);
      await audioContext.resume();
      oscillator.start();
    }
    const mimeType = audio ? 'video/webm;codecs=vp8,opus' : 'video/webm;codecs=vp8';
    const recorder = new MediaRecorder(stream, { mimeType });
    const chunks = [];
    const recorded = new Promise((resolve, reject) => {
      recorder.ondataavailable = event => chunks.push(event.data);
      recorder.onerror = event => reject(event.error);
      recorder.onstop = () => resolve(new Blob(chunks, { type: mimeType }));
    });
    let frame = 0;
    const timer = setInterval(() => {
      context.fillStyle = frame % 2 === 0 ? '#3355aa' : '#ea8855';
      context.fillRect(0, 0, width, height);
      context.fillStyle = '#ffffff';
      context.fillRect((frame++ * 13) % width, 20, 30, 30);
    }, 40);
    try {
      recorder.start();
      await new Promise(resolve => setTimeout(resolve, 2000));
      recorder.stop();
      return Array.from(new Uint8Array(await (await recorded).arrayBuffer()));
    } finally {
      clearInterval(timer);
      stream.getTracks().forEach(track => track.stop());
      if (oscillator) oscillator.stop();
      await audioContext?.close();
    }
  }, { width, height, audio });
  const file = { name: 'cedar-private-recording.webm', mimeType: 'video/webm', buffer: Buffer.from(data) };
  await page.getByTestId('file-input').setInputFiles(file);
}

async function refuseAacEncoding(page) {
  const mediaWorker = worker => /\/media-[^/]+\.js$/.test(worker.url());
  const worker = page.workers().find(mediaWorker) ?? await page.waitForEvent('worker', { predicate: mediaWorker });
  await worker.evaluate(() => {
    const support = AudioEncoder.isConfigSupported.bind(AudioEncoder);
    AudioEncoder.isConfigSupported = config => config.codec.startsWith('mp4a.')
      ? Promise.resolve({ supported: false, config }) : support(config);
  });
}

const offlineMedia = async page => {
  await page.waitForSelector('.tool-layout');
  await page.context().setOffline(true);
};


const codeFixtures = fx('qr-code');
const codeText = '二维码测试，文件留在设备上';
const codeLink = 'https://example.invalid/detail?from=qr&next=full';
const codeImage = async (name, text) => ({
  name, mimeType: 'image/png',
  buffer: await sharp(Buffer.from(encodeQR(text, 'svg', { border: 4 })), { density: 384 }).flatten({ background: '#fff' }).png().toBuffer(),
});
const cjkCode = await codeImage('chinese-picture-92b3.png', codeText);
const linkCode = await codeImage('address-picture-5dfc.png', codeLink);
const privateText = 'Cedar private QR example 42ba 中文';
let qrReader;
async function decodeCode(bytes) {
  qrReader ??= readFile(new URL(import.meta.resolve('zxing-wasm/reader/zxing_reader.wasm')))
    .then(wasmBinary => prepareZXingModule({ overrides: { wasmBinary, locateFile: () => '' }, fireImmediately: true }));
  await qrReader;
  const { data, info } = await sharp(bytes).toColourspace('srgb').ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  return (await readBarcodes({ data, width: info.width, height: info.height }, { formats: ['QRCode'], textMode: 'Plain' })).map(code => code.text);
}
const qrWorkspace = page => page.locator('.qr-workspace').waitFor();

// The runner creates a fresh context per case. Supply its browser preferences before the head runs.
const browserLanguages = locale => `Object.defineProperty(navigator, 'languages', { value: ${JSON.stringify([locale])} });`;
const mergePage = '/merge-pdf/';

export const cases = [
  {
    id: 'browser-language-spanish-and-manual-choice', slug: 'merge-pdf', path: '/ja/merge-pdf/',
    init: browserLanguages('es-ES'), viewport: { width: 375, height: 812 }, downloads: false, until: async () => true,
    check: async ({ page }) => {
      assert.equal(new URL(page.url()).pathname, '/ja/merge-pdf/');
      assert.equal(await page.locator('html').getAttribute('lang'), 'ja');

      const english = new URL(mergePage, page.url());
      await page.goto(new URL('/terms/', english).href, { waitUntil: 'commit' });
      await page.waitForURL(new URL('/es/terms/', english).href);
      assert.equal(await page.locator('html').getAttribute('lang'), 'es');

      await page.goto(new URL('?pages=1#faq', english).href, { waitUntil: 'commit' });
      await page.waitForURL(new URL('/es/merge-pdf/?pages=1#faq', english).href);
      assert.equal(await page.locator('html').getAttribute('lang'), 'es');
      assert.equal(await page.evaluate(() => localStorage.getItem('zz-locale')), null);

      const menu = page.locator('[data-language-menu][data-enhanced]');
      const trigger = menu.getByRole('button');
      await trigger.waitFor();
      assert.equal(await trigger.locator('.language-code').innerText(), 'ES');
      assert.equal(await trigger.locator('.language-name').isVisible(), false);
      await trigger.focus();
      assert.equal(await trigger.getAttribute('aria-expanded'), 'false');
      await trigger.press('Enter');
      assert.equal(await trigger.getAttribute('aria-expanded'), 'true');
      const links = menu.getByRole('link');
      assert.deepEqual(await links.evaluateAll(nodes => nodes.map(node => [node.textContent.trim(), node.getAttribute('href')])), [
        ['English', '/merge-pdf/'], ['Español', '/es/merge-pdf/'], ['Français', '/fr/merge-pdf/'], ['Deutsch', '/de/merge-pdf/'], ['Português', '/pt/merge-pdf/'], ['Italiano', '/it/merge-pdf/'], ['日本語', '/ja/merge-pdf/'], ['简体中文', '/zh-CN/merge-pdf/'],
      ]);
      assert.equal(await links.filter({ hasText: 'Español' }).getAttribute('aria-current'), 'page');
      assert.ok(await menu.evaluate(node => node.closest('header').scrollWidth <= innerWidth));
      await trigger.press('ArrowDown');
      await page.waitForFunction(() => document.activeElement?.getAttribute('data-locale') === 'en');
      await page.keyboard.press('ArrowDown');
      assert.equal(await page.locator(':focus').getAttribute('data-locale'), 'es');
      await page.keyboard.press('Escape');
      assert.equal(await trigger.getAttribute('aria-expanded'), 'false');
      assert.equal(await trigger.evaluate(node => node === document.activeElement), true);
      await trigger.press('Space');
      assert.equal(await trigger.getAttribute('aria-expanded'), 'true');
      // At phone width the open menu covers the heading; click an empty spot below it to test closing from outside.
      await page.mouse.click(8, 790);
      assert.equal(await trigger.getAttribute('aria-expanded'), 'false');
      await trigger.press('Space');
      await trigger.press('ArrowDown');
      await Promise.all([page.waitForURL(english.href), page.keyboard.press('Enter')]);
      assert.equal(await page.evaluate(() => localStorage.getItem('zz-locale')), 'en');
      await page.goto(english.href);
      assert.equal(await page.locator('html').getAttribute('lang'), 'en');

      await Promise.all([page.waitForURL('**/ja/merge-pdf/'), page.locator('[data-language-links] a[data-locale=ja]').click()]);
      assert.equal(await page.evaluate(() => localStorage.getItem('zz-locale')), 'ja');
      await page.goto(english.href, { waitUntil: 'commit' });
      await page.waitForURL('**/ja/merge-pdf/');
    },
  },
  ...['en-US', 'zh-TW'].map(locale => ({
    id: `browser-language-stays-english-${locale}`, slug: 'merge-pdf', init: browserLanguages(locale), downloads: false, until: async () => true,
    check: async ({ page }) => {
      assert.equal(new URL(page.url()).pathname, mergePage);
      assert.equal(await page.locator('html').getAttribute('lang'), 'en');
      assert.equal(await page.locator('[data-language-menu] .language-name').innerText(), 'English');
    },
  })),
  { id: 'read-qr-cjk', slug: 'qr-code-reader', files: [cjkCode, linkCode], before: qrWorkspace,
    check: async ({ downloads, text, page }) => {
      assert.ok(text.includes(codeText));
      assert.ok(text.includes(codeLink));
      assert.ok(text.includes('Check the address before you open it.'));
      assert.equal(await page.locator('.qr-readout a').count(), 0);
      assert.deepEqual(csvRows(named(downloads, /^codes\.csv$/).bytes), [
        ['file', 'format', 'text'],
        [cjkCode.name, 'QRCode', codeText],
        [linkCode.name, 'QRCode', codeLink],
      ]);
    } },
  { id: 'read-barcode-ean13', slug: 'barcode-reader', files: [codeFixtures('ean13.png')], before: qrWorkspace,
    check: ({ downloads }) => assert.deepEqual(csvDownload(downloads)[1], ['ean13.png', 'EAN13', '4006381333931']) },
  { id: 'make-qr-png', slug: 'qr-code-generator',
    before: async page => {
      const input = page.getByLabel('Text or link');
      assert.equal(await input.inputValue(), '');
      assert.equal(await page.getByRole('button', { name: 'Download', exact: true }).isDisabled(), true);
      await input.fill(privateText);
      await page.getByRole('img', { name: 'QR code preview' }).waitFor();
    },
    check: async ({ downloads, page, events }) => {
      assert.equal(new URL(page.url()).search, '');
      assert.equal(new URL(page.url()).hash, '');
      assert.doesNotMatch(JSON.stringify(await page.evaluate(() => history.state)), /42ba/);
      assert.doesNotMatch(JSON.stringify(events), /42ba/);
      assert.deepEqual(await decodeCode(named(downloads, /^qr-code\.png$/).bytes), [privateText]);
    } },
  { id: 'make-bulk-qr', slug: 'bulk-qr-code-generator', files: [codeFixtures('list.txt')], before: qrWorkspace,
    check: async ({ downloads, text }) => {
      assert.match(text, /1 blank line skipped/);
      const images = archive(named(downloads, /\.zip$/));
      assert.deepEqual(Object.keys(images), ['qr-code-001.png', 'qr-code-002.png']);
      assert.deepEqual(await decodeCode(images['qr-code-001.png']), ['First workshop']);
      assert.deepEqual(await decodeCode(images['qr-code-002.png']), ['Second workshop']);
    } },
  { id: 'read-from-code-tool', slug: 'qr-code', files: [cjkCode],
    before: async page => { await pickAction(page, 'Read QR codes'); await qrWorkspace(page); },
    check: ({ downloads }) => assert.equal(csvDownload(downloads)[1][2], codeText) },
  { id: 'media:batch', slug: 'media-kit', files: [media('tone.wav'), media('gop-av.mov')],
    before: async page => { await pickAction(page, 'Extract audio'); },
    check: async ({ downloads }) => {
      assert.equal(downloads.length, 2);
      for (const download of downloads) assert.equal(waveInfo(download.bytes).frames, 96000);
    } },
  { id: 'media:home-trim', slug: 'media-kit', path: '/', files: [media('gop.mp4')],
    before: async page => {
      await pickAction(page, 'Trim video');
      await page.getByLabel('Start time').fill('00:01.5');
      await page.getByLabel('End time').fill('00:03.0');
    },
    check: async ({ downloads, page }) => {
      await checkMovie(page, named(downloads, /\.mp4$/).bytes, ['vide'], 2);
    } },
  { id: 'media:mov-to-mp4', slug: 'mov-to-mp4',
    before: async page => {
      // Exercise the existing PCM fallback with the media worker's AAC probe disabled.
      await refuseAacEncoding(page);
      await page.getByTestId('file-input').setInputFiles(media('gop-av.mov'));
    },
    check: withUsage('media-kit', 'remux', 'mov-to-mp4', async ({ downloads, page, text, events }) => {
      assert.doesNotMatch(JSON.stringify(events), /gop-av/);
      assert.match(text, /Some players cannot play the PCM audio/);
      const { bytes } = named(downloads, /\.mp4$/);
      await checkMovie(page, bytes, ['vide', 'soun'], 4);
      for (const tag of ['Private fixture title', 'com.apple.quicktime.location.ISO6709']) assert.ok(!bytes.includes(tag));
    }) },
  { id: 'media:trim-video', slug: 'trim-video', files: [media('gop.mp4')],
    before: async page => {
      await page.getByLabel('Start time').fill('00:01.5');
      await page.getByLabel('End time').fill('00:03.0');
      await page.context().setOffline(true);
    },
    check: async ({ downloads, page, text }) => {
      assert.match(text, /Actual clip 00:01\.000 to 00:03\.000/);
      await checkMovie(page, named(downloads, /\.mp4$/).bytes, ['vide'], 2);
      await playableMedia(page, await readFile(media('gop.mp4')), 'video', 4);
    } },
  { id: 'media:remove-audio', slug: 'remove-audio-from-video', files: [media('gop-av.mov')],
    check: async ({ downloads, page }) => {
      await checkMovie(page, named(downloads, /\.mov$/).bytes, ['vide'], 4);
      await playableMedia(page, await readFile(media('gop-av.mov')), 'video', 4);
    } },
  { id: 'media:extract-audio', slug: 'extract-audio', files: [media('gop-av.mov')],
    check: async ({ downloads, page }) => {
      const { bytes } = named(downloads, /\.wav$/);
      const info = waveInfo(bytes);
      assert.equal(info.frames, 96000);
      assert.equal(info.rate, 48000);
      assert.equal(info.channels, 2);
      assert.deepEqual(info.data, waveInfo(await readFile(media('tone.wav'))).data);
      await playableMedia(page, bytes, 'audio', 2);
      await playableMedia(page, await readFile(media('tone.wav')), 'audio', 2);
    } },
  { id: 'media:wav-to-flac', slug: 'wav-to-flac',
    before: async page => {
      // Let page-load requests finish before testing intake and conversion offline.
      await page.waitForLoadState('networkidle');
      await page.context().setOffline(true);
      await page.waitForFunction(() => navigator.onLine === false);
      await page.getByTestId('file-input').setInputFiles(media('tone.wav'));
    },
    check: async ({ downloads, page, events }) => {
      assert.deepEqual(events.map(({ e }) => e), ['page_view']);
      assert.doesNotMatch(JSON.stringify(events), /tone\.wav/);
      const { bytes } = named(downloads, /\.flac$/);
      assert.deepEqual(flacInfo(bytes), { rate: 48000, channels: 2, bits: 16, samples: 96000 });
      await playableMedia(page, bytes, 'audio', 2);
    } },
  { id: 'media:mov-to-mp4-aac', slug: 'mov-to-mp4', files: [media('gop-av.mov')],
    check: async ({ downloads, page, text }) => {
      assert.doesNotMatch(text, /Some players cannot play the PCM audio/);
      const { bytes } = named(downloads, /\.mp4$/);
      assert.deepEqual(mp4SampleEntries(bytes), [['avc1'], ['mp4a']]);
      assert.deepEqual(mp4VideoPackets(bytes), mp4VideoPackets(await readFile(media('gop-av.mov'))));
      await checkMovie(page, bytes, ['vide', 'soun'], 4);
    } },
  { id: 'media:convert-mp4', slug: 'convert-video-to-mp4',
    before: async page => {
      await recordWebm(page, { width: 160, height: 120, audio: true });
      await offlineMedia(page);
    },
    check: async ({ downloads, page, events }) => {
      const { bytes } = named(downloads, /\.mp4$/);
      assert.deepEqual(mp4SampleEntries(bytes), [['avc1'], ['mp4a']]);
      const { duration, tracks } = movieInfo(bytes);
      assert.deepEqual(tracks, ['vide', 'soun']);
      assert.ok(Math.abs(duration - 2) < 0.25, `Expected a two second recording, got ${duration} s`);
      await playableMedia(page, bytes, 'video', duration);
      assert.doesNotMatch(JSON.stringify(events), /cedar-private-recording/);
    } },
  { id: 'media:convert-mp4-copy-aac', slug: 'convert-video-to-mp4',
    before: async page => {
      await refuseAacEncoding(page);
      // FFmpeg encoded the AAC in gop-av.mov independently of this tool.
      await page.getByTestId('file-input').setInputFiles(media('gop-aac.mp4'));
      await offlineMedia(page);
    },
    check: async ({ downloads, page, text }) => {
      assert.doesNotMatch(text, /MP4 needs an AAC encoder/);
      const { bytes } = named(downloads, /\.mp4$/);
      assert.deepEqual(mp4SampleEntries(bytes), [['avc1'], ['mp4a']]);
      await checkMovie(page, bytes, ['vide', 'soun'], 4);
    } },
  { id: 'media:convert-webm', slug: 'convert-video-to-webm', files: [media('gop.mp4')],
    before: offlineMedia,
    check: async ({ downloads, page }) => {
      const { bytes } = named(downloads, /\.webm$/);
      assert.deepEqual(webmVideoInfo(bytes), { codec: 'V_VP9', width: 64, height: 64 });
      await playableMedia(page, bytes, 'video', 4);
    } },
  { id: 'media:compress', slug: 'compress-video',
    before: async page => {
      await recordWebm(page, { width: 640, height: 540, audio: false });
      await page.getByRole('radio', { name: /^480 px/ }).check();
      await offlineMedia(page);
    },
    check: ({ downloads, text }) => {
      const { bytes } = named(downloads, /\.webm$/);
      const info = webmVideoInfo(bytes);
      assert.equal(info.codec, 'V_VP9');
      assert.equal(info.height, 480);
      assert.match(text, /Before [\d,]+ byte[s]? · After [\d,]+ byte[s]?/);
      assert.ok(text.includes(new Intl.NumberFormat('en', { style: 'unit', unit: 'byte' }).format(bytes.length)));
    } },
  { id: 'media:trim-exact', slug: 'trim-video', files: [media('gop.mp4')],
    before: async page => {
      await page.getByRole('radio', { name: /^Exact trim/ }).check();
      await page.getByLabel('Start time').fill('00:01.53');
      await page.getByLabel('End time').fill('00:02.71');
      await offlineMedia(page);
    },
    check: async ({ downloads, page, text }) => {
      const actual = /Actual clip 00:([\d.]+) to 00:([\d.]+)/.exec(text);
      assert.ok(actual);
      assert.ok(Math.abs(Number(actual[1]) - 1.53) <= 0.04);
      assert.ok(Math.abs(Number(actual[2]) - 2.71) <= 0.04);
      await checkMovie(page, named(downloads, /\.mp4$/).bytes, ['vide'], 2.71 - 1.53);
    } },
  { id: 'media:video-to-gif', slug: 'video-to-gif', files: [media('gop.mp4')],
    before: async page => {
      await page.getByLabel('Start time').fill('00:00.4');
      await page.getByLabel('End time').fill('00:02.4');
      await page.getByLabel('Width in pixels').fill('160');
      await page.getByLabel('Frames per second').fill('12');
      await offlineMedia(page);
    },
    check: ({ downloads }) => {
      assert.deepEqual(gifInfo(named(downloads, /\.gif$/).bytes), {
        width: 160, height: 160, frames: 24, delayMs: 2000, loops: 0,
      });
    } },
  { id: 'media:audio-convert-aac', slug: 'wav-to-flac', files: [media('tone.wav')],
    before: async page => {
      await page.getByRole('radio', { name: /^AAC/ }).check();
      await offlineMedia(page);
    },
    check: async ({ downloads, page }) => {
      const { bytes } = named(downloads, /\.m4a$/);
      assert.deepEqual(mp4SampleEntries(bytes), [['mp4a']]);
      await playableMedia(page, bytes, 'audio', 2);
    } },
  { id: 'media:extract-opus', slug: 'extract-audio', files: [media('gop-av.mov')],
    before: async page => {
      await page.getByRole('radio', { name: /^Opus/ }).check();
      await offlineMedia(page);
    },
    check: async ({ downloads, page }) => {
      const { bytes } = named(downloads, /\.ogg$/);
      starts(bytes, 'OggS');
      assert.ok(bytes.includes('OpusHead'));
      await playableMedia(page, bytes, 'audio', 2);
    } },
  ...offlineCases,
  {
    id: 'srt-to-vtt', slug: 'srt-to-vtt', files: [subtitleFile],
    before: async page => { await page.waitForSelector('.tool-layout'); await page.context().setOffline(true); },
    check: ({ downloads }) => {
      const text = textOf(named(downloads, /\.vtt$/));
      assert.match(text, /^WEBVTT\n\n/);
      assert.equal([...text.matchAll(/-->/g)].length, 4);
      for (const cue of ['First cue', 'Second cue', 'Third cue', 'Last cue']) assert.ok(text.includes(cue), cue);
    },
  },
  {
    id: 'vtt-to-srt', slug: 'vtt-to-srt',
    files: [inline('cedar-cue-c14.vtt', 'WEBVTT\n\n00:01.200 --> 00:02.500\n<i>Bonjour</i>\n', 'text/vtt')],
    check: ({ downloads }) => assert.equal(textOf(named(downloads, /\.srt$/)), '1\n00:00:01,200 --> 00:00:02,500\n<i>Bonjour</i>\n'),
  },
  {
    id: 'shift-subtitles', slug: 'shift-subtitle-timing', files: [subtitleFile],
    before: async page => {
      const shift = page.getByRole('spinbutton', { name: 'Shift in milliseconds' });
      await shift.fill('1000');
      await shift.press('Tab');
      const from = page.getByRole('spinbutton', { name: 'Start at cue' });
      await from.fill('3');
      await from.press('Tab');
    },
    check: ({ downloads }) => {
      const text = textOf(named(downloads, /\.srt$/));
      assert.match(text, /00:00:03,000 --> 00:00:04,000\nSecond cue/);
      assert.match(text, /00:00:06,000 --> 00:00:07,000\nThird cue/);
      assert.match(text, /00:00:08,000 --> 00:00:09,000\nLast cue/);
    },
  },
  {
    id: 'gbk-to-utf8', slug: 'convert-to-utf8', files: [{ name: 'cedar-legacy-j73.txt', mimeType: 'text/plain', buffer: gbkBytes(gbkSource) }],
    check: ({ downloads, text }) => {
      assert.match(text, /Source encoding: gb(?:18030|k)/i);
      assert.ok(text.includes(gbkSource));
      assert.equal(textOf(named(downloads, /\.txt$/)), gbkSource);
    },
  },
  {
    id: 'csv-utf8-for-excel', slug: 'csv-utf8-for-excel',
    files: [csv('cedar-excel-c73.csv', 'city\nMálaga\n北京\n')],
    check: ({ downloads }) => {
      const { bytes } = named(downloads, /\.csv$/);
      assert.deepEqual([...bytes.subarray(0, 3)], [0xef, 0xbb, 0xbf]);
      assert.equal(bytes.toString('utf8', 3), 'city\nMálaga\n北京\n');
    },
  },
  {
    id: 'compare-two-files', slug: 'compare-text-files',
    files: [inline('cedar-original-d73.txt', originalText), inline('cedar-revised-p06.txt', revisedText)],
    before: async page => {
      assert.match(await page.locator('.tool-file-card').first().innerText(), /Original/);
      assert.match(await page.locator('.tool-file-card').nth(1).innerText(), /Revised/);
    },
    check: async ({ downloads, page }) => {
      const patch = named(downloads, /\.patch$/), html = named(downloads, /\.html$/);
      assert.equal(applyPatch(originalText, textOf(patch)), revisedText);
      const report = await page.context().newPage(), requests = [];
      report.on('request', request => { if (!request.isNavigationRequest()) requests.push(request.url()); });
      try {
        await report.goto('data:text/html;base64,' + html.bytes.toString('base64'));
        assert.match(await report.locator('pre').innerText(), /<script>/);
        assert.equal(await report.locator('img, script').count(), 0);
        assert.equal(await report.locator('meta[http-equiv="Content-Security-Policy"]').getAttribute('content'),
          "default-src 'none'; style-src 'unsafe-inline'");
        assert.equal(await report.evaluate(() => globalThis.reportRan), undefined);
        assert.deepEqual(requests, []);
      } finally { await report.close(); }
    },
  },
  {
    id:'text-json-format-literals',slug:'json-formatter',
    files:[inline('cedar-config-a81.json','{"id":12345678901234567890,"price":1.10,"label":"\\u4e2d"}','application/json')],
    before:async page=>{await page.waitForSelector('.tool-option');await toolLayout(page);await page.context().setOffline(true);},
    check:({downloads})=>{const text=textOf(named(downloads,/\.json$/));assert.match(text,/12345678901234567890/);assert.match(text,/1\.10/);assert.match(text,/\\u4e2d/);assert.match(text,/\n  "id":/);},
  },
  {
    id:'text-json-validation-location',slug:'json-validator',downloads:false,expectError:true,
    files:[inline('cedar-invalid-b92.json','{\n  "a": 1\n  "b": 2\n}','application/json')],
    check:async({page,text,downloads})=>{assert.match(text,/Line 3, column 3/);assert.equal(downloads.length,0);assert.equal(await page.getByRole('button',{name:/^Download/}).count(),0);},
  },
  {id:'text-json-validation-valid',slug:'json-validator',downloads:false,files:[inline('cedar-valid-c43.json','{"id":12345678901234567890}','application/json')],check:async({page,text})=>{assert.match(text,/Valid\./);assert.equal(await page.getByRole('button',{name:/^Download/}).count(),0);}},
  {id:'text-json-minify',slug:'minify-json',files:[inline('cedar-compact-d04.json','{ "n": 1.10, "text": "two  spaces" }','application/json')],check:({downloads})=>assert.equal(textOf(named(downloads,/\.json$/)),'{"n":1.10,"text":"two  spaces"}')},
  {id:'text-yaml-country',slug:'yaml-to-json',files:[inline('cedar-country-e55.yaml','country: NO\nid: 12345678901234567890\n','application/yaml')],check:({downloads})=>{const text=textOf(named(downloads,/\.json$/));assert.equal(JSON.parse(text).country,'NO');assert.match(text,/12345678901234567890/);}},
  {id:'text-json-yaml-strings',slug:'json-to-yaml',files:[inline('cedar-strings-f16.json','{"answer":"yes","id":12345678901234567890}','application/json')],check:({downloads})=>{const text=textOf(named(downloads,/\.yaml$/));assert.match(text,/answer: ["']yes["']/);assert.match(text,/id: 12345678901234567890/);}},
  {id:'text-xml-format-mixed',slug:'xml-formatter',files:[inline('cedar-markup-g77.xml','<doc><p>one <b>two</b> three</p><item id="1"/></doc>','application/xml')],check:({downloads})=>{const text=textOf(named(downloads,/\.xml$/));assert.match(text,/<p>one <b>two<\/b> three<\/p>/);assert.match(text,/\n  <item id="1"\/>/);}},
  {id:'text-xml-validation-location',slug:'xml-formatter',downloads:false,expectError:true,files:[inline('cedar-broken-h38.xml','<a>\n<b></a>','application/xml')],before:page=>page.getByRole('radio',{name:'Validate',exact:true}).check(),check:async({page,text})=>{assert.match(text,/Line 2, column \d+/);assert.equal(await page.getByRole('button',{name:/^Download/}).count(),0);}},
  {id:'text-xml-json-attributes',slug:'xml-to-json',files:[inline('cedar-attributes-i99.xml','<r id="1"><n>007</n><i>a</i><i>b</i></r>','application/xml')],check:({downloads})=>assert.deepEqual(JSON.parse(textOf(named(downloads,/\.json$/))),{r:{'@id':'1',n:'007',i:['a','b']}})},
  {id:'text-json-xml-wrapper',slug:'json-to-xml',files:[inline('cedar-wrapper-j50.json','{"a":{"@id":"1","#text":"x & y"},"b":"007"}','application/json')],check:({downloads})=>assert.equal(textOf(named(downloads,/\.xml$/)),'<root><a id="1">x &amp; y</a><b>007</b></root>')},
  {id:'text-kit-action-picker',slug:'text-kit',files:[inline('cedar-picker-k01.json','{"n":1.10}','application/json')],before:page=>pickAction(page,'Format JSON'),check:({downloads})=>assert.match(textOf(named(downloads,/\.json$/)),/1\.10/)},
  {
    id:'text-json-phone-layout',slug:'json-formatter',viewport:{width:375,height:812},
    files:[inline('cedar-phone-p46.json','{"n":1.10}','application/json')],
    before:async page=>{
      await page.waitForSelector('.workspace-result.tool-layout .tool-file-card');
      await toolLayout(page,true);
    },
    check:async({downloads,page})=>{assert.match(textOf(named(downloads,/\.json$/)),/1\.10/);await toolLayout(page,true);},
  },
  {
    id:'text-json-add-files',slug:'json-formatter',files:[inline('cedar-add-q07.json','{"a":1}','application/json')],
    before:async page=>{const [picker]=await Promise.all([page.waitForEvent('filechooser'),page.locator('.tool-file-add').click()]);await picker.setFiles(inline('cedar-added-r68.json','{"a":2}','application/json'));},
    until:async page=>(await page.getByRole('button',{name:/^Download/}).count())===3,
    check:({downloads})=>assert.deepEqual(entries(named(downloads,/\.zip$/)).sort(),['cedar-add-q07.json','cedar-added-r68.json']),
  },
  {
    id:'text-json-batch-isolates-failure',slug:'json-formatter',
    files:[inline('cedar-first-l62.json','{"n":12345678901234567890}','application/json'),inline('cedar-bad-m23.json','{broken','application/json'),inline('cedar-last-n84.json','{"n":1.10}','application/json')],
    until:async page=>(await page.getByRole('button',{name:/^Download/}).count())===3,
    check:({downloads,text})=>{assert.equal(downloads.filter(file=>/\.json$/.test(file.name)).length,2);assert.match(text,/cedar-bad-m23\.json/);assert.match(text,/JSON syntax could not be read/);const zip=named(downloads,/\.zip$/);assert.deepEqual(entries(zip).sort(),['cedar-first-l62.json','cedar-last-n84.json']);assert.match(textOf(named(downloads,/cedar-first-l62\.json$/)),/12345678901234567890/);assert.match(textOf(named(downloads,/cedar-last-n84\.json$/)),/1\.10/);},
  },
  ...i18nCases,
  ...[false, true].map(phone => ({
    id: `pdf-layout-merge${phone ? '-phone' : ''}`, slug: 'merge-pdf-and-images',
    ...(phone ? { viewport: { width: 375, height: 812 } } : {}), files: layoutMergeFiles,
    before: async page => {
      await page.waitForSelector('.tool-file-card');
      await page.waitForFunction(() => document.querySelector('.step-outcome')?.textContent.includes('6 pages'));
      assert.equal(await page.locator('.tool-file-card').count(), 3);
      await loadedFilePictures(page);
      assert.deepEqual(await page.locator('.tool-num').allTextContents(), ['1', '2', '3']);
      await toolLayout(page, phone);
      await page.getByRole('button', { name: 'Sort by name', exact: true }).click();
      assert.deepEqual(await page.locator('.tool-file-name').allTextContents(), ['alpha.pdf', 'middle.png', 'zebra.pdf']);
      await page.getByRole('button', { name: 'Remove zebra.pdf', exact: true }).click();
      assert.equal(await page.locator('.tool-file-card').count(), 2);
      await page.waitForFunction(() => document.querySelector('.step-outcome')?.textContent.includes('2 pages'));
      const [picker] = await Promise.all([page.waitForEvent('filechooser'), page.locator('.tool-file-add').click()]);
      await picker.setFiles({ name: 'beta.pdf', mimeType: 'application/pdf', buffer: await readFile(pdf('mixed.pdf')) });
      await page.waitForFunction(() => document.querySelectorAll('.tool-file-card').length === 3 && document.querySelector('.step-outcome')?.textContent.includes('6 pages'));
      assert.deepEqual(await page.locator('.tool-file-name').allTextContents(), ['alpha.pdf', 'middle.png', 'beta.pdf']);
      assert.deepEqual(await page.locator('.tool-num').allTextContents(), ['1', '2', '3']);
      await toolLayout(page, phone);
    },
    check: async ({ page, downloads }) => {
      await toolLayout(page, phone);
      await pdfPages(named(downloads, /\.pdf$/).bytes, ['', '', ...fixturePages], [0, 0, 0, 90, 0, 0]);
    },
  })),
  ...[false, true].map(phone => ({
    id: `pdf-layout-compress${phone ? '-phone' : ''}`, slug: 'compress-pdf',
    ...(phone ? { viewport: { width: 375, height: 812 } } : {}), files: [layoutCompressFile],
    before: async page => {
      await page.waitForSelector('.tool-option');
      const group = page.getByRole('group', { name: 'Compression', exact: true });
      assert.equal(await group.getByRole('radio').count(), 3);
      for (const text of ['Keeps the most picture detail. Smallest saving.', 'Good for sharing and email.', 'Smallest file. Pictures lose visible detail.']) assert.ok((await group.innerText()).includes(text));
      await group.getByRole('radio', { name: 'Balanced', exact: true }).focus();
      await page.keyboard.press('ArrowRight');
      assert.ok(await group.getByRole('radio', { name: 'Strong', exact: true }).isChecked(), 'native keyboard navigation selects the next card');
      await toolLayout(page, phone);
    },
    check: async ({ page, downloads }) => {
      const copy = named(downloads, /\.pdf$/);
      const smaller = copy.bytes.length < layoutCompressFile.buffer.length;
      assert.ok(smaller, 'the independently padded input yields a smaller copy');
      assert.equal(await page.locator('.tool-headline').count(), smaller ? 1 : 0);
      if (smaller) assert.match(await page.locator('.tool-headline').innerText(), /\d+% smaller/);
      await toolLayout(page, phone);
      assert.equal((await page.locator('.tool-side-foot .primary').innerText()).trim(), 'Download');
      await page.getByRole('radio', { name: 'Light', exact: true }).check();
      assert.equal(await page.locator('.tool-headline').count(), 0, 'a changed option clears the measured result');
      assert.equal((await page.locator('.tool-side-foot .primary').innerText()).trim(), 'Compress PDF');
      await toolLayout(page, phone);
    },
  })),
  // Guides run the same embedded workspaces and assert the downloaded content.
  // The free export covers the first page, so this case uses the bundled sample, whose first page has rows.
  { id: 'guide-bank-statement', slug: 'guides/bank-statement-pdf-to-excel', files: [usageStatement], before: page => page.getByTestId('export-format').selectOption('csv'), check: withUsage('bank-pdf-to-excel', 'statement', 'guides', ({ downloads, text }) => {
    assert.match(text, /Balances add up/);
    const rows = textOf(named(downloads, /\.csv$/)).trim().split(/\r?\n/);
    assert.equal(rows[0], 'Date,Description,Debit,Credit,Balance,Source page,Check'); assert.ok(rows.length >= 2, 'the first page exports with its rows'); assert.match(rows[1], /^2026-01-02,Cedar market 1,/);
  }) },
  { id: 'guide-merge-pdf', slug: 'guides/merge-pdf-without-uploading', files: [pdf('mixed.pdf'), pdf('pixel.png')], check: async ({ downloads }) => {
    await readPdf(named(downloads, /\.pdf$/).bytes, async document => {
      assert.equal(document.numPages, 5);
      for (let i = 1; i <= 4; i++) {
        const page = await document.getPage(i);
        assert.equal((await page.getTextContent()).items.filter(item => 'str' in item).map(item => item.str).join(' '), fixturePages[i - 1]);
      }
      const picture = await document.getPage(5);
      await hasPicture(picture);
      near([...(await renderedPage(picture, 8)).data.subarray(0, 4)], red);
    });
  } },
  { id: 'guide-merge-csv', slug: 'guides/merge-csv-files-different-columns', files: [csv('orders.csv', 'id,name,amount\n001,Tea,12\n'), csv('extra.csv', 'amount;id\n3;002\n')], check: ({ downloads }) => {
    assert.deepEqual(csvDownload(downloads), [['id', 'name', 'amount'], ['001', 'Tea', '12'], ['002', '', '3']]);
  } },
  // The check-it-yourself guide: its tool works with the network cut after the page has loaded (AGENTS.md rule 4).
  { id: 'guide-check-not-uploaded-offline', slug: 'guides/check-files-are-not-uploaded', before: offlineDrop([[pdf('pixel.jpg'), 'image/jpeg']]), check: async ({ downloads, page }) => {
    await imageCheck('jpeg', 1, 1, red)({ downloads });
    assert.deepEqual(offlineFailures.get(page), []);
  } },
  { id: 'text-to-markdown', slug: 'text-to-markdown', files: [inline('settings.json', '{\r\n  "name": "Field notes",\r\n  "ticks": "```"\r\n}\r\n', 'application/json')], check: ({ downloads }) => {
    assert.equal(textOf(named(downloads, /^settings\.md$/)), '````json\n{\n  "name": "Field notes",\n  "ticks": "```"\n}\n````\n');
  } },
  ...['text-to-markdown', 'convert-to-markdown'].map(slug => ({ id: slug + '-mixed-text-code', slug, files: [inline('notes.txt', 'First paragraph.\r\n\r\n\r\n  Second paragraph.\r\n'), inline('script.py', 'print("````")\r\n', 'text/x-python')], check: ({ downloads }) => {
    const expected = { 'notes.md': 'First paragraph.\n\n\n  Second paragraph.\n', 'script.md': '`````python\nprint("````")\n`````\n' };
    const zipped = unzipSync(new Uint8Array(named(downloads, /\.zip$/).bytes));
    assert.deepEqual(Object.keys(zipped).sort(), Object.keys(expected).sort());
    for (const [name, text] of Object.entries(expected)) {
      assert.equal(textOf(named(downloads, new RegExp('^' + name.replace('.', '\\.') + '$'))), text);
      assert.equal(strFromU8(zipped[name]), text);
    }
  } })),
  // Home first screen: the agreed wording, in its three layers, on desktop and phone (owner decision 2026-11-17).
  ...[['home-first-screen', undefined], ['home-first-screen-phone', { width: 375, height: 812 }]].map(([id, viewport]) => ({ id, slug: '', path: '/', viewport, downloads: false, until: async page => (await page.locator('h1').count()) > 0, check: async ({ page }) => {
    assert.equal((await page.locator('h1').innerText()).trim(), 'Zip-zap your files, on your device');
    assert.equal((await page.locator('.tagline').innerText()).trim(), 'Convert, merge, compress and more — your files are never uploaded');
    assert.equal((await page.locator('.box-title').innerText()).trim(), 'Drop files here');
    assert.equal((await page.locator('.label-hint').innerText()).trim(), "One or many — we'll suggest the next step");
    assert.equal((await page.locator('.box-label button').first().innerText()).trim(), 'Choose files');
    assert.equal((await page.locator('.box-privacy').innerText()).trim(), 'No upload, no account');
    assert.ok(await page.locator('.box-privacy').isVisible(), 'the lock line is visible');
  } })),
  // Design round of 2026-11-17: tool search, drag summary, statement example, next-step cards.
  { id: 'home-search-filters-tools', slug: '', path: '/', downloads: false, until: async page => (await page.locator('#tool-search').count()) > 0, check: async ({ page }) => {
    const shown = () => page.locator('.tool-directory .directory-tool:visible').count(), all = await shown();
    await page.fill('#tool-search', 'merge'); const some = await shown();
    assert.ok(some > 0 && some < all, `"merge" narrows the list (${some} of ${all})`);
    assert.match(await page.locator('.tool-directory .directory-presets li:visible').allInnerTexts().then(items => items.join(' ')), /Merge/);
    await page.fill('#tool-search', 'zzzz'); assert.equal(await shown(), 0); assert.ok(await page.locator('#tool-search-empty').isVisible(), 'the empty note shows');
    await page.fill('#tool-search', ''); assert.equal(await shown(), all); assert.ok(await page.locator('#tool-search-empty').isHidden());
  } },
  // Home and Tools menu by kind (brief 2026-11-28, frames 6-8): search under the box, Start here, one card per kind,
  // every action link still in the page, a quiet strip linking the check-it-yourself guide.
  { id: 'home-kinds-desktop', slug: '', path: '/', downloads: false, until: async page => (await page.locator('#tool-search').count()) > 0, check: async ({ page }) => {
    const box = await page.locator('.box-face').boundingBox(), search = await page.locator('#tool-search').boundingBox();
    assert.ok(search.y > box.y + box.height && search.y - (box.y + box.height) < 160, 'the search sits directly under the box');
    assert.ok(search.width > box.width * .9, 'the search is full width');
    assert.deepEqual(await page.locator('.start-here a').evaluateAll(links => links.map(link => link.getAttribute('href'))),
      ['/merge-pdf/', '/compress-pdf/', '/pdf-to-jpg/', '/image-convert/', '/compress-jpg/', '/docx-to-markdown/', '/xlsx-to-csv/', '/qr-code-generator/', '/bank-pdf-to-excel/']);
    const cards = page.locator('.tool-directory .directory-tool');
    assert.equal(await cards.count(), 10);
    for (let index = 0; index < 10; index++) {
      const card = cards.nth(index);
      assert.ok(await card.locator('.directory-presets a:visible').count() <= 4, 'at most four actions show on a card');
      assert.equal(await card.locator('.directory-more[open]').count(), 0, 'the rest stays folded');
    }
    // No link disappears: the home page holds every kind and action link the menu holds.
    const hrefs = selector => page.locator(selector).evaluateAll(links => [...new Set(links.map(link => link.getAttribute('href')))].sort());
    assert.deepEqual(await hrefs('.tool-directory .directory-columns a'), await hrefs('[data-tools-menu] .directory-columns a'));
    const pdf = page.locator('.tool-directory .directory-tool').filter({ has: page.getByTestId('tool-pdf-kit') });
    await pdf.locator('.directory-more > summary').click();
    assert.ok(await pdf.locator('.directory-presets a:visible').count() > 4, 'All actions shows the rest in place');
    assert.equal(await page.locator('.home-trust a').getAttribute('href'), '/guides/check-files-are-not-uploaded/');
    assert.equal((await page.locator('.home-trust a').innerText()).trim(), 'How to check this yourself');
  } },
  { id: 'home-kinds-phone', slug: '', path: '/', viewport: { width: 375, height: 812 }, downloads: false, until: async page => (await page.locator('#tool-search').count()) > 0, check: async ({ page }) => {
    const kinds = page.locator('.tool-directory .tool-actions');
    await page.waitForFunction(() => document.querySelectorAll('.tool-directory .tool-actions[open]').length === 1);
    assert.equal(await kinds.first().getAttribute('open'), '', 'the first kind is open');
    const second = page.locator('.tool-directory .directory-tool').nth(1);
    assert.equal(await second.locator('.directory-presets a:visible').count(), 0, 'other kinds are folded');
    const summary = second.locator('.tool-actions > summary'), size = await summary.boundingBox();
    await summary.click({ position: { x: size.width - 16, y: size.height / 2 } }); // the chevron end of the row; the name opens the kind's page
    assert.ok(await second.locator('.directory-presets a:visible').count() > 0, 'tapping a kind opens it');
    for (const selector of ['#tool-search', '.start-here a', '.tool-directory .tool-name', '.tool-directory .tool-actions > summary', '.home-trust a']) {
      for (const height of await page.locator(selector).evaluateAll(nodes => nodes.filter(node => node.getClientRects().length).map(node => node.getBoundingClientRect().height))) assert.ok(height >= 40, `${selector} is ${height}px tall`);
    }
  } },
  { id: 'menu-two-panes', slug: '', path: '/pdf-kit/', viewport: { width: 1280, height: 600 }, downloads: false, until: async page => (await page.locator('[data-tools-menu][data-enhanced]').count()) > 0, check: async ({ page }) => {
    const menu = page.locator('[data-tools-menu]'), panel = menu.locator('.tools-panel');
    await menu.getByRole('button', { name: 'Tools', exact: true }).hover();
    await page.waitForFunction(() => document.querySelector('[data-tools-menu]').dataset.open === 'true');
    const rect = await panel.boundingBox();
    assert.ok(rect.y + rect.height <= 600, 'the menu is never taller than the viewport');
    const pane = kind => menu.locator('.directory-tool').filter({ has: page.getByTestId(`tool-${kind}`) }).locator('.tool-actions');
    assert.ok(await pane('pdf-kit').isVisible(), 'the current page’s kind is shown first');
    assert.equal(await pane('pdf-kit').locator('.directory-presets a:visible').count(), 16, 'the right pane lists all its actions');
    const right = await pane('pdf-kit').boundingBox();
    assert.ok(right.x >= rect.x + 260 && right.width > 400 && Math.abs(right.x + right.width - (rect.x + rect.width)) < 4, 'the actions fill the right of the panel');
    const first = await pane('pdf-kit').locator('.directory-presets a').first().boundingBox();
    assert.ok(first.x >= right.x && first.x + first.width <= right.x + right.width && first.y >= rect.y && first.y < rect.y + rect.height, 'an action sits inside the right pane');
    await menu.getByTestId('tool-image-convert').hover();
    await page.waitForFunction(() => document.querySelector('[data-testid=tool-image-convert]').closest('.directory-tool').hasAttribute('data-active'));
    assert.ok(await pane('image-convert').isVisible() && !(await pane('pdf-kit').isVisible()), 'pointing at a kind shows its actions');
    const line = await pane('image-convert').locator('.item-hint').first().innerText();
    assert.ok(line.length > 0);
    await menu.locator('input[type=search]').fill('json');
    const shown = await menu.locator('.directory-tool:visible').count();
    assert.ok(shown > 0 && shown < 10, `search narrows the kinds (${shown})`);
    for (const text of await menu.locator('.tool-actions:visible .directory-presets li:visible').allInnerTexts()) assert.match(text, /json/i);
    await page.keyboard.press('Escape');
    assert.equal(await menu.getByRole('button', { name: 'Tools', exact: true }).evaluate(node => node === document.activeElement), true, 'Escape returns focus');
    assert.equal(await menu.getAttribute('data-open'), 'false');
  } },
  { id: 'menu-phone-accordion', slug: '', path: '/', viewport: { width: 375, height: 812 }, downloads: false, until: async page => (await page.locator('[data-tools-menu][data-enhanced]').count()) > 0, check: async ({ page }) => {
    const menu = page.locator('[data-tools-menu]');
    await menu.getByRole('button', { name: 'Tools', exact: true }).click();
    await page.waitForFunction(() => document.querySelector('[data-tools-menu]').dataset.open === 'true');
    assert.equal(await menu.locator('.tool-actions[open]').count(), 1, 'one kind open, as on the home page');
    const rect = await menu.locator('.tools-panel').boundingBox();
    assert.ok(rect.x >= 0 && rect.x + rect.width <= 375, 'the menu fits the phone width');
    for (const height of await menu.locator('.tool-name, .tool-actions[open] .directory-presets a').evaluateAll(nodes => nodes.filter(node => node.getClientRects().length).map(node => node.getBoundingClientRect().height))) assert.ok(height >= 40, `menu control is ${height}px tall`);
  } },
  { id: 'home-drag-shows-count-and-kinds', slug: '', path: '/', downloads: false, until: async page => !(await page.locator('[data-testid=file-input]').isDisabled()), check: async ({ page }) => {
    await page.evaluate(() => { const data = new DataTransfer(); data.items.add(new File(['%PDF-1.7'], 'a.pdf', { type: 'application/pdf' })); data.items.add(new File(['x'], 'b.png', { type: 'image/png' })); data.items.add(new File(['a,b'], 'c.csv', { type: 'text/csv' })); document.querySelector('[data-testid=box-drop-target]').dispatchEvent(new DragEvent('dragover', { bubbles: true, cancelable: true, dataTransfer: data })); });
    await page.waitForFunction(() => /3 files/.test(document.querySelector('.label-hint')?.textContent ?? ''), null, { timeout: 5000 });
    assert.equal((await page.locator('.label-hint').innerText()).trim(), '3 files · PDF, image, table');
  } },
  { id: 'statement-example-before-drop', slug: 'bank-pdf-to-excel', downloads: false, until: async page => !(await page.locator('[data-testid=file-input]').isDisabled()), check: async ({ page }) => {
    assert.ok(await page.locator('.tool-example').isVisible(), 'the example shows before a file is dropped');
    assert.match(await page.locator('.example-after').innerText(), /2026-01-02\s+Cedar market 1\s+98\.02/);
    await page.locator('[data-testid=file-input]').setInputFiles([statement]);
    await page.waitForSelector('.workspace-result', { timeout: 20000 });
    assert.ok(await page.locator('.tool-example').isHidden(), 'the example leaves once the workspace is open');
  } },
  { id: 'result-offers-next-tools', slug: 'merge-pdf', files: [
    { name: 'mixed.pdf', mimeType: 'application/pdf', buffer: await readFile(pdf('mixed.pdf')) },
    usageStatement,
  ], check: async ({ page }) => {
    const cards = page.locator('.result-next .next-card'); assert.ok(await cards.count() >= 1, 'next-step cards appear after a result');
    assert.match(await page.locator('.result-next h2').innerText(), /Do more with this file/);
    assert.match(await cards.first().getAttribute('href'), /^\/[a-z-]+\/$/);
  } },
  { id: 'home-mixed-drop-offers-actions', slug: '', path: '/', files: [statement, image('rgba-metadata.png'), sheet('bom.csv')], downloads: false, until: async page => /What would you like to do\?/.test(await page.locator('main').innerText()), check: ({ text }) => { assert.match(text, /PDF/); assert.match(text, /image/i); } },
  { id: 'home-appends-drop-and-paste', slug: '', path: '/', files: [statement], downloads: false, until: async page => (await page.getByRole('button', { name: 'Split PDF', exact: true }).count()) > 0, check: async ({ page }) => {
    const bytes = [...await readFile(image('rgba-metadata.png'))];
    await page.evaluate(bytes => {
      const data = new DataTransfer(); data.items.add(new File([new Uint8Array(bytes)], 'clipboard.png', { type: 'image/png', lastModified: 1 }));
      document.dispatchEvent(new ClipboardEvent('paste', { bubbles: true, cancelable: true, clipboardData: data }));
    }, bytes);
    await page.getByRole('button', { name: 'All 2 files', exact: true }).waitFor();
    await page.evaluate(bytes => {
      const data = new DataTransfer(); data.items.add(new File([new Uint8Array(bytes)], 'dropped.png', { type: 'image/png', lastModified: 2 }));
      document.dispatchEvent(new DragEvent('drop', { bubbles: true, cancelable: true, dataTransfer: data }));
    }, bytes);
    await page.getByRole('button', { name: 'All 3 files', exact: true }).waitFor();
    await page.evaluate(bytes => {
      const data = new DataTransfer(); data.items.add(new File([new Uint8Array(bytes)], 'dropped.png', { type: 'image/png', lastModified: 2 }));
      document.dispatchEvent(new ClipboardEvent('paste', { bubbles: true, cancelable: true, clipboardData: data }));
    }, bytes);
    await page.waitForFunction(() => !document.querySelector('[data-testid=file-input]').disabled);
    assert.equal(await page.getByRole('button', { name: 'All 3 files', exact: true }).count(), 1);
    await page.getByRole('button', { name: '2 images', exact: true }).click();
    assert.ok(await page.getByRole('button', { name: 'Convert images', exact: true }).isVisible());
    assert.equal(await page.getByRole('button', { name: '1 PDF', exact: true }).count(), 1);
  } },

  { id: 'statement-excel', slug: 'bank-pdf-to-excel', files: [usageStatement], check: withUsage('bank-pdf-to-excel', 'statement', 'bank-pdf-to-excel', ({ downloads, text }) => { assert.match(text, /Balances add up/); const workbook = named(downloads, /\.xlsx$/); starts(workbook.bytes, 'PK'); assert.ok(entries(workbook).includes('xl/worksheets/sheet1.xml'), 'complete workbook contains its worksheet'); checkXlsxStyles(workbook); }) },
  { id: 'statement-password', slug: 'bank-pdf-to-excel',
    files: [{ name: 'cedar-private-locked-4c8a.pdf', mimeType: 'application/pdf', buffer: await readFile('packages/tools/bank-pdf-to-excel/fixtures/layouts/locked/aes256.pdf') }],
    before: async page => {
      let downloads = 0;
      page.on('download', () => downloads++);
      const field = page.getByLabel('PDF password', { exact: true });
      await field.waitFor({ state: 'visible' });
      assert.equal(await field.getAttribute('type'), 'password');
      assert.equal(await field.getAttribute('autocomplete'), 'off');
      assert.equal(await page.getByTestId('download-result').count(), 0);
      assert.equal(downloads, 0, 'no download before a password');
      await page.waitForFunction(() => document.querySelector('[data-testid=tool-island]').dataset.state === 'idle');
      await field.fill('wrong-local-password');
      await field.press('Enter');
      await page.getByRole('alert').filter({ hasText: 'That password did not open the PDF. Try again.' }).waitFor();
      await page.waitForFunction(() => document.querySelector('[data-testid=pdf-password]') === document.activeElement);
      assert.equal(downloads, 0, 'a wrong password does not download anything');
      await field.fill('Fixture-2026');
      await field.press('Enter');
      await page.getByTestId('statement-grid').waitFor();
      assert.equal(downloads, 0, 'opening a statement does not export it');
    },
    check: async ({ page, downloads, events }) => {
      // The browser can finish downloading while the workspace is still cleaning up the export.
      await page.locator('button[data-testid="download-result"]:enabled').waitFor();
      assert.match(await page.getByTestId('check-status').innerText(), /Balances add up/);
      assert.equal(await page.getByTestId('statement-grid').getAttribute('aria-rowcount'), '13');
      const workbook = named(downloads, /\.xlsx$/);
      starts(workbook.bytes, 'PK');
      assert.ok(entries(workbook).includes('xl/worksheets/sheet1.xml'));
      const storage = await page.evaluate(() => JSON.stringify({ local: { ...localStorage }, session: { ...sessionStorage } }));
      for (const secret of ['Fixture-2026', 'wrong-local-password']) {
        assert.ok(!page.url().includes(secret), 'the page URL contains no password');
        assert.ok(!JSON.stringify(events).includes(secret), 'usage events contain no password');
        assert.ok(!storage.includes(secret), 'browser storage contains no password');
      }
    },
  },
  ...[
    ['bsb-001',12,'2025-01-01','1902.69','passed'],
    ['bsb-002',15,'2025-09-01','531.56','totals'],
    ['bsb-003',22,'2025-05-01','114,83','totals'],
    ['bsb-004',25,'2025-09-01','153.01','passed'],
    ['bsb-005',25,'2025-01-02','151,30','passed'],
  ].map(([id,count,date,amount,status])=>({
    id:`statement-open-${id}`,slug:'bank-pdf-to-excel',
    files:[`packages/tools/bank-pdf-to-excel/fixtures/open-benchmark/${id}/${id}-statement.pdf`],
    downloads:false,until:async page=>(await page.getByTestId('statement-grid').count())>0,
    check:async({page,text})=>{
      assert.equal(await page.getByTestId('statement-grid').getAttribute('aria-rowcount'),String(count+1));
      const first=page.locator('.grid-data').first();
      assert.match(await first.innerText(),new RegExp(date));
      assert.ok((await first.innerText()).includes(amount),'first amount retains its decimal format');
      if(status==='passed')assert.match(text,/Balances add up/);
      if(status==='totals')assert.match(text,/Totals add up/);
      if(status==='unchecked')assert.match(text,/No balances to check/);
    },
  })),
  { id: 'statement-two-accounts', slug: 'bank-pdf-to-excel',
    files: [{ name: 'cedar-private-accounts-2f9a.pdf', mimeType: 'application/pdf', buffer: await readFile('packages/tools/bank-pdf-to-excel/fixtures/layouts/two-accounts/statement.pdf') }],
    check: async ({ page, downloads }) => {
      const titles=['USD Checking Account 004271','EUR Savings Account 009183'];
      assert.deepEqual(await page.getByTestId('account-title').allTextContents(),titles);
      for(const title of titles)assert.ok(await page.getByRole('heading',{name:title,exact:true}).isVisible());
      const files=archive(named(downloads,/\.xlsx$/));
      const xml=files['xl/worksheets/sheet1.xml'].toString('utf8');
      for(const [cell,value] of [['A1','Account'],['A2',titles[0]],['A3',titles[0]],['A4',titles[1]],['A5',titles[1]]]) {
        const text=new RegExp(`<c r="${cell}"[^>]* t="inlineStr"><is><t[^>]*>(.*?)</t></is></c>`).exec(xml)?.[1];
        assert.equal(text,value,`${cell} holds the full printed account heading`);
      }
    },
  },
  { id: 'statement-csv', slug: 'bank-pdf-to-excel', files: [usageStatement], before: page => page.getByTestId('export-format').selectOption('csv'), check: withUsage('bank-pdf-to-excel', 'statement', 'bank-pdf-to-excel', ({ downloads }) => { const rows = textOf(named(downloads, /\.csv$/)).trim().split(/\r?\n/); assert.equal(rows[0], 'Date,Description,Debit,Credit,Balance,Source page,Check'); assert.ok(rows.length >= 2, 'CSV contains a header and a data row'); assert.match(rows[1], /^2026-01-02,Cedar market 1,/); }) },
  { id: 'statement-signed-bilingual-csv', slug: 'bank-pdf-to-excel',
    // Keep the upload name distinct from the public "statement" action ID.
    files: [{ name: 'cedar-private-9c6e1.pdf', mimeType: 'application/pdf', buffer: await readFile('packages/tools/bank-pdf-to-excel/fixtures/layouts/cn-signed-bilingual/statement.pdf') }],
    before: page => page.getByTestId('export-format').selectOption('csv'),
    check: withUsage('bank-pdf-to-excel', 'statement', 'bank-pdf-to-excel', async ({ downloads, page }) => {
      await page.getByRole('button', { name: 'Download CSV', exact: true }).waitFor();
      assert.match(await page.getByTestId('check-status').innerText(), /Balances add up/);
      const expected = JSON.parse(await readFile('packages/tools/bank-pdf-to-excel/fixtures/layouts/cn-signed-bilingual/expected.json', 'utf8'));
      assert.equal(await page.getByTestId('statement-grid').getAttribute('aria-rowcount'), String(expected.rows.length + 1));
      const rows = csvDownload(downloads);
      assert.deepEqual(rows[0], ['Date', 'Description', 'Debit', 'Credit', 'Balance', 'Source page', 'Check']);
      // The free journey exports page one; the grid/check covers the full PDF.
      assert.equal(rows.length, 18);
      for (const [index, row] of expected.rows.slice(0, 17).entries()) {
        const actual = rows[index + 1];
        assert.equal(actual[0], row.date);
        assert.equal(actual[1], row.summary);
        assert.equal(actual[2], row.amount < 0 ? (-row.amount / 100).toFixed(2) : '');
        assert.equal(actual[3], row.amount >= 0 ? (row.amount / 100).toFixed(2) : '');
        assert.equal(actual[4], (row.balance / 100).toFixed(2));
        assert.notEqual(actual[6], 'mismatch');
      }
    }),
  },
  { id: 'csv-to-excel', slug: 'csv-to-xlsx', files: [sheet('bom.csv')], check: ({ downloads }) => {
    const workbook = named(downloads, /\.xlsx$/);
    starts(workbook.bytes, 'PK');
    checkXlsxStyles(workbook);
  } },
  { id: 'excel-to-csv', slug: 'xlsx-to-csv', files: [sheet('sheets.xlsx')], check: ({ downloads }) => assert.ok(downloads.length >= 1) },
  { id: 'excel-to-markdown', slug: 'excel-to-markdown', files: [sheet('sheets.xlsx')], check: ({ downloads }) => assert.match(textOf(named(downloads, /\.md$/)), /\| --- /) },
  { id: 'excel-to-markdown-real-export', slug: 'excel-to-markdown', files: [sheet('real-exports/libreoffice-mixed.xlsx')], check: ({ downloads }) => {
    const markdown = textOf(named(downloads, /\.md$/));
    assert.match(markdown, /^## Orders$/m);
    assert.match(markdown, /\| 2026-03-04 \| Café crème — 中文 ✓ \| 3 \| 2.5 \| 7.5 \| 007 \|/);
    assert.match(markdown, /^## Sparse$/m);
    assert.doesNotMatch(markdown, /Hidden notes/);
  } },
  { id: 'merge-csv', slug: 'merge-csv', files: [inline('a.csv', 'name,amount\nTea,-3.50\n', 'text/csv'), inline('b.csv', 'amount,name\n12,Rent\n', 'text/csv')], check: ({ downloads }) => { const text = textOf(named(downloads, /\.csv$/)); assert.match(text, /Tea,-3\.50/); assert.match(text, /Rent,12/); } },
  { id: 'pdf-to-jpg', slug: 'pdf-to-jpg', files: [statement], check: ({ downloads }) => assert.ok(entries(named(downloads, /\.zip$/)).filter(name => /\.jpe?g$/.test(name)).length >= 2) },
  { id: 'pdf-to-markdown', slug: 'pdf-to-markdown', files: [statement], check: ({ downloads }) => assert.match(textOf(named(downloads, /\.md$/)), /\| --- /) },
  { id: 'merge-pdf', slug: 'merge-pdf', files: [pdf('mixed.pdf'), statement], check: async ({ downloads, page }) => { starts(named(downloads, /\.pdf$/).bytes, '%PDF'); await page.waitForSelector('.pdf-files .pdf-thumbnail-small img', { timeout: 10000 }); assert.equal(await page.locator('.pdf-files .pdf-thumbnail-small').count(), 2, 'each PDF in the list shows its first page'); } },
  { id: 'compress-pdf', slug: 'compress-pdf', files: [statement], check: ({ downloads, text }) => { starts(named(downloads, /\.pdf$/).bytes, '%PDF'); assert.match(text, /Good for sharing and email\./, 'the chosen level is explained'); assert.match(text, /statement\.pdf: [\d.]+ (?:B|KB|MB) → [\d.]+ (?:B|KB|MB)/, 'sizes are shown in readable units'); } },
  { id: 'watermark-pdf-cjk', slug: 'watermark-pdf', files: [statement], before: page => page.getByLabel('Watermark text').fill('机密 DRAFT'), check: ({ downloads }) => starts(named(downloads, /\.pdf$/).bytes, '%PDF') },
  { id: 'word-to-markdown', slug: 'docx-to-markdown', files: [real('libreoffice.docx')], check: ({ downloads }) => assert.match(textOf(named(downloads, /\.md$/)), /# Trip report/) },
  { id: 'rtf-to-markdown', slug: 'rtf-to-markdown', files: [real('macos-textedit.rtf')], check: ({ downloads }) => { const text = textOf(named(downloads, /\.md$/)); assert.match(text, /# Trip report/); assert.match(text, /中文段落/); assert.match(text, /\| Ferry \| 12\.50 \|/); } },
  { id: 'mixed-to-markdown', slug: 'convert-to-markdown', files: [real('libreoffice.odt'), real('libreoffice.epub'), real('libreoffice.pptx'), real('libreoffice.rtf'), real('libreoffice.docx')], check: ({ downloads }) => { const all = entries(named(downloads, /\.zip$/)); assert.equal(all.filter(name => /\.md$/.test(name)).length, 5, all.join(', ')); assert.match(textOf(named(downloads, /pptx?\.md$|libreoffice.*\.md$/)), /\S/); } },
  { id: 'html-to-markdown', slug: 'html-to-markdown', files: [inline('page.html', '<h1>Title</h1><p>Hello <a href="https://example.com">link</a></p><script>alert(1)</script>', 'text/html')], check: ({ downloads }) => { const text = textOf(named(downloads, /\.md$/)); assert.match(text, /# Title/); assert.doesNotMatch(text, /alert/); } },
  { id: 'png-to-webp', slug: 'png-to-webp', files: [image('rgba-metadata.png')], check: ({ downloads }) => starts(named(downloads, /\.webp$/).bytes, 'RIFF') },
  { id: 'svg-to-png', slug: 'svg-to-png', files: [inline('a.svg', '<svg xmlns="http://www.w3.org/2000/svg" width="40" height="30"><rect width="40" height="30" fill="#c33"/></svg>', 'image/svg+xml')], check: ({ downloads }) => starts(named(downloads, /\.png$/).bytes, '\x89PNG') },
  { id: 'remove-exif', slug: 'remove-exif', files: [pdf('pixel.jpg')], check: ({ downloads }) => starts(named(downloads, /\.jpe?g$/).bytes, '\xff\xd8') },
  { id: 'zip-files', slug: 'zip-files', files: [inline('a.txt', 'aaa'), inline('b.txt', 'bbb')], check: ({ downloads }) => assert.deepEqual(entries(named(downloads, /\.zip$/)).sort(), ['a.txt', 'b.txt']) },
  { id: 'unzip-files', slug: 'unzip-files', files: [zip('files.zip')], check: ({ downloads }) => assert.ok(downloads.length >= 1) },
  { id: 'unzip-skips-unsafe', slug: 'unzip-files', maxDownloads: 1, files: [zip('zip-slip.zip')], check: async ({ downloads, text, page }) => {
    assert.deepEqual(downloads.map(file => file.name), ['safe.txt']);
    assert.equal(textOf(named(downloads, /^safe\.txt$/)), 'Safe file from the archive.\n');
    assert.match(text, /Skipped 1 unsafe entry\./);
    assert.ok(await page.getByRole('status').filter({ hasText: 'Skipped 1 unsafe entry.' }).isVisible());
    assert.equal(await page.getByRole('button', { name: 'Download file', exact: true }).count(), 1);
  } },
  { id: 'markdown-to-pdf', slug: 'markdown-to-pdf', files: [doc('notes.md')], downloads: false, check: ({ text }) => assert.match(text, /Print PDF/) },
  { id: 'phone-rtf-to-markdown', slug: 'rtf-to-markdown', viewport: { width: 375, height: 812 }, files: [real('libreoffice.rtf')], check: ({ downloads }) => assert.match(textOf(named(downloads, /\.md$/)), /# Trip report/) },

  // PDF pages: edits must survive in the downloaded document, including order.
  { id: 'number-pdf-pages', slug: 'add-page-numbers-to-pdf', files: [pdf('mixed.pdf')], before: async page => {
    await page.getByLabel('Start number', { exact: true }).fill('7');
    await page.getByLabel('First page to number').fill('2');
    await page.getByLabel('Number format').selectOption('page-label');
  }, check: checkPdf([fixturePages[0], ...fixturePages.slice(1).map((text, i) => `${text} Page ${i + 7}`)], [0, 90, 0, 0]) },
  { id: 'delete-pdf-page', slug: 'delete-pdf-pages', files: [pdf('mixed.pdf')], before: async page => {
    // Exercise removal with a thumbnail source attached, even before it loads.
    await pageCard(page, 1).scrollIntoViewIfNeeded();
    await pageCard(page, 1).locator('img[src^="blob:"]').waitFor({ state: 'visible' });
    await pageCard(page, 1).getByRole('button', { name: 'Remove page', exact: true }).click();
  }, check: checkPdf([fixturePages[0], fixturePages[2], fixturePages[3]]) },
  { id: 'extract-pdf-range', slug: 'extract-pdf-pages', files: [pdf('mixed.pdf')], before: page => page.getByLabel('Page ranges').fill('2-3'), check: checkPdf(fixturePages.slice(1, 3), [90, 0]) },
  { id: 'organize-pdf-pages', slug: 'organize-pdf', files: [pdf('mixed.pdf')], before: page => pageCard(page, 1).getByRole('button', { name: 'Move before', exact: true }).click(), check: checkPdf([fixturePages[1], fixturePages[0], fixturePages[2], fixturePages[3]], [90, 0, 0, 0]) },
  { id: 'rotate-pdf-page', slug: 'rotate-pdf', files: [pdf('mixed.pdf')], before: page => pageCard(page, 0).getByRole('button', { name: 'Rotate page', exact: true }).click(), check: checkPdf(fixturePages, [90, 90, 0, 0]) },
  { id: 'pdf-kit-duplicate-page', slug: 'pdf-kit', files: [pdf('mixed.pdf')], before: async page => {
    await pickAction(page, 'Organise pages');
    await pageCard(page, 0).getByRole('button', { name: 'Duplicate page', exact: true }).click();
  }, check: checkPdf([fixturePages[0], ...fixturePages], [0, 0, 90, 0, 0]) },
  { id: 'split-pdf-ranges', slug: 'split-pdf', files: [pdf('mixed.pdf')], before: page => page.getByLabel('Page ranges').fill('1-2,3-4'), check: async ({ downloads }) => {
    const files = archive(named(downloads, /\.zip$/));
    assert.deepEqual(Object.keys(files).sort(), ['pages-1-2.pdf', 'pages-3-4.pdf']);
    await pdfPages(files['pages-1-2.pdf'], fixturePages.slice(0, 2), [0, 90]);
    await pdfPages(files['pages-3-4.pdf'], fixturePages.slice(2), [0, 0]);
  } },
  { id: 'merge-pdf-and-pictures', slug: 'merge-pdf-and-images', files: [pdf('mixed.pdf'), pdf('pixel.png'), pdf('pixel.jpg')], check: async ({ downloads }) => {
    await readPdf(named(downloads, /\.pdf$/).bytes, async document => {
      assert.equal(document.numPages, 6);
      for (let i = 1; i <= 4; i++) {
        const page = await document.getPage(i);
        assert.equal((await page.getTextContent()).items.filter(item => 'str' in item).map(item => item.str).join(' '), fixturePages[i - 1]);
      }
      for (const number of [5, 6]) {
        const page = await document.getPage(number);
        await hasPicture(page);
        near([...(await renderedPage(page, 8)).data.subarray(0, 4)], red);
      }
    });
  } },
  { id: 'jpg-to-pdf-content', slug: 'jpg-to-pdf', files: [pdf('pixel.jpg')], check: picturePdf },
  { id: 'png-to-pdf-content', slug: 'png-to-pdf', files: [pdf('pixel.png')], check: picturePdf },
  { id: 'pdf-to-png-content', slug: 'pdf-to-png', files: [pdf('mixed.pdf')], before: page => page.getByLabel('Image scale').fill('1'), check: async ({ downloads }) => {
    const files = archive(named(downloads, /\.zip$/));
    assert.deepEqual(Object.keys(files).sort(), [1, 2, 3, 4].map(n => `pdf-1-page-${n}.png`));
    for (const [i, [width, height]] of [[300, 400], [842, 596], [612, 792], [400, 300]].entries()) {
      const data = await pixels(files[`pdf-1-page-${i + 1}.png`], 'png', width, height);
      assert.ok(data.some((value, at) => at % 4 !== 3 && value < 100), 'rendered page contains its ink');
    }
    const data = await pixels(files['pdf-1-page-3.png'], 'png', 612, 792);
    near([...data.subarray((742 * 612 + 50) * 4, (742 * 612 + 50) * 4 + 4)], [255, 0, 0, 255]);
  } },
  { id: 'pdf-to-text-content', slug: 'pdf-to-text', files: [pdf('mixed.pdf')], check: withUsage('pdf-kit', 'text', 'pdf-to-text', ({ downloads }) => {
    const text = textOf(named(downloads, /\.txt$/));
    assert.match(text, /^--- Page 1 ---\nFixture page 1/);
    assert.deepEqual(text.split('\n\f\n').map(part => part.trim()), fixturePages.map((text, index) => `--- Page ${index + 1} ---\n${text}`));
  }) },
  { id: 'protect-pdf-password', slug: 'protect-pdf', files: [pdf('mixed.pdf')], before: page => page.getByLabel('Open password').fill('fixture'), check: async ({ downloads }) => {
    const bytes = named(downloads, /\.pdf$/).bytes;
    await assert.rejects(readPdf(bytes, () => {}), { name: 'PasswordException' });
    await readPdf(bytes, async document => {
      assert.equal(document.numPages, 4);
      for (let i = 1; i <= 4; i++) {
        const page = await document.getPage(i);
        assert.equal((await page.getTextContent()).items.filter(item => 'str' in item).map(item => item.str).join(' '), fixturePages[i - 1]);
      }
    }, 'fixture');
  } },
  { id: 'unlock-pdf-password', slug: 'unlock-pdf', files: [pdf('locked.pdf')], before: page => page.getByLabel('Open password').fill('fixture'), check: async ({ downloads }) => {
    const bytes = named(downloads, /\.pdf$/).bytes;
    await pdfPages(bytes, ['']);
    await readPdf(bytes, async document => assert.deepEqual((await document.getPage(1)).view, [0, 0, 200, 300]));
  } },
  { id: 'clean-pdf-metadata', slug: 'remove-pdf-metadata', files: [pdf('mixed.pdf')], check: async ({ downloads }) => {
    const bytes = named(downloads, /\.pdf$/).bytes;
    await readPdf(await readFile(pdf('mixed.pdf')), async document => assert.ok((await document.getMetadata()).info.Producer, 'source fixture contains metadata to remove'));
    await pdfPages(bytes, fixturePages);
    await readPdf(bytes, async document => {
      const metadata = await document.getMetadata();
      for (const key of ['Title', 'Author', 'Subject', 'Keywords', 'Creator', 'Producer', 'CreationDate', 'ModDate']) assert.equal(metadata.info[key], undefined, key);
      assert.equal(metadata.metadata, null);
    });
  } },
  { id: 'sign-pdf-drawn-stroke', slug: 'sign-pdf', files: [pdf('blank.pdf')], before: async page => {
    const canvas = page.locator('canvas[aria-label]');
    await canvas.scrollIntoViewIfNeeded();
    const box = await canvas.boundingBox(); assert.ok(box);
    await page.mouse.move(box.x + box.width * 0.15, box.y + box.height * 0.55);
    await page.mouse.down();
    await page.mouse.move(box.x + box.width * 0.3, box.y + box.height * 0.3, { steps: 8 });
    await page.mouse.move(box.x + box.width * 0.55, box.y + box.height * 0.6, { steps: 8 });
    await page.mouse.up();
  }, check: async ({ downloads }) => {
    await readPdf(named(downloads, /\.pdf$/).bytes, async document => {
      assert.equal(document.numPages, 1);
      const page = await document.getPage(1); await hasPicture(page);
      // At native size the 60pt-wide signature has subpixel strokes. Render at
      // 2× so antialiasing does not hide its dark centre from the ink check.
      const { data, width, height } = await renderedPage(page, 2);
      // The source is blank. Dark ink must appear where the signature was placed.
      let ink = 0;
      for (let y = Math.floor(height * 0.75); y < height; y++) for (let x = Math.floor(width * 0.1); x < width * 0.4; x++) {
        if (data[(y * width + x) * 4] < 100) ink++;
      }
      assert.ok(ink > 100, 'drawn signature is visible in the downloaded PDF');
    });
  } },

  // Delimited tables: assert whole rows, preserving identifiers and ordering.
  { id: 'csv-to-json-content', slug: 'csv-to-json', files: [sheet('bom.csv')], check: withUsage('sheet-kit', 'csv-json', 'csv-to-json', ({ downloads }) => assert.deepEqual(jsonDownload(downloads), [{ id: '001', name: 'Café' }])) },
  ...['gpc', 'dnt'].map(signal => ({
    id: `usage-respects-${signal}`, slug: 'csv-to-json', files: [sheet('bom.csv')],
    init: signal === 'gpc' ? () => Object.defineProperty(navigator, 'globalPrivacyControl', { get: () => true }) : () => Object.defineProperty(navigator, 'doNotTrack', { get: () => '1' }),
    check: ({ downloads, events }) => {
      assert.deepEqual(jsonDownload(downloads), [{ id: '001', name: 'Café' }]);
      assert.deepEqual(events, [], 'privacy signal suppresses every event, including page_view');
    },
  })),
  { id: 'json-to-csv-content', slug: 'json-to-csv', files: [inline('items.json', '[{"id":"001","name":"Café"},{"id":"002","name":"Tea"}]', 'application/json')], check: ({ downloads }) => assert.deepEqual(csvDownload(downloads), [['id', 'name'], ['001', 'Café'], ['002', 'Tea']]) },
  { id: 'tsv-to-csv-content', slug: 'tsv-to-csv', files: [inline('items.tsv', 'id\tname\n001\tCafé\n002\tTea\n', 'text/tab-separated-values')], check: ({ downloads }) => assert.deepEqual(csvDownload(downloads), [['id', 'name'], ['001', 'Café'], ['002', 'Tea']]) },
  { id: 'tsv-to-csv-protect-text', slug: 'tsv-to-csv', files: [inline('contacts.tsv', 'name\tphone\nCedar\t+86 138 0013 8000\n', 'text/tab-separated-values')], check: async ({ page, downloads }) => {
    assert.equal(await page.getByRole('radio', { name: 'Protect for spreadsheets', exact: true }).isChecked(), true);
    assert.deepEqual(csvDownload(downloads), [['name', 'phone'], ['Cedar', "'+86 138 0013 8000"]]);
  } },
  { id: 'tsv-to-csv-keep-text', slug: 'tsv-to-csv', files: [inline('contacts.tsv', 'name\tphone\nCedar\t+86 138 0013 8000\n', 'text/tab-separated-values')], before: page => page.getByRole('radio', { name: 'Keep exactly', exact: true }).check(), check: ({ downloads }) => {
    assert.deepEqual(csvDownload(downloads), [['name', 'phone'], ['Cedar', '+86 138 0013 8000']]);
  } },
  { id: 'deduplicate-csv-rows', slug: 'remove-duplicate-rows', files: [csv('duplicates.csv', 'id,name\n001,Tea\n001,Tea\n002,Coffee\n')], check: ({ downloads }) => assert.deepEqual(csvDownload(downloads), [['id', 'name'], ['001', 'Tea'], ['002', 'Coffee']]) },
  { id: 'sort-csv-numbers', slug: 'sort-csv', files: [table()], before: async page => {
    await page.getByLabel('Sort columns').selectOption('#2');
    await page.getByLabel(/^Read as/).selectOption('number');
  }, check: ({ downloads }) => assert.deepEqual(csvDownload(downloads), [['id', 'name', 'amount'], ['001', 'Coffee', '3'], ['002', 'Tea', '12'], ['003', 'Tea', '20']]) },
  { id: 'filter-csv-rows-and-columns', slug: 'filter-csv', files: [table()], before: async page => {
    await page.getByRole('button', { name: 'Add filter', exact: true }).click();
    await page.getByLabel(/^Row filters/).selectOption('#2');
    await page.getByLabel('Keep rows where').selectOption('gt');
    await page.getByLabel('Value', { exact: true }).fill('10');
    await page.getByRole('checkbox', { name: 'id', exact: true }).uncheck();
  }, check: ({ downloads }) => assert.deepEqual(csvDownload(downloads), [['name', 'amount'], ['Tea', '12'], ['Tea', '20']]) },
  { id: 'compare-csv-change-report', slug: 'compare-csv', files: [csv('before.csv', 'id,name\n001,Tea\n002,Coffee\n'), csv('after.csv', 'id,name\n001,Green tea\n003,Cocoa\n')], check: ({ downloads }) => {
    const rows = csvDownload(downloads);
    assert.deepEqual(rows[0], ['Change', 'Key', 'Column', 'Before', 'After']);
    assert.deepEqual(rows.slice(1), [['Changed', '001', 'name', 'Tea', 'Green tea'], ['Removed', '002', 'id', '002', ''], ['Removed', '002', 'name', 'Coffee', ''], ['Added', '003', 'id', '', '003'], ['Added', '003', 'name', '', 'Cocoa']]);
  } },
  { id: 'join-csv-by-key', slug: 'merge-csv-by-column', files: [csv('orders.csv', 'id,item\n002,Tea\n001,Coffee\n003,Cocoa\n'), csv('prices.csv', 'id,price\n001,3\n002,12\n')], check: ({ downloads }) => {
    const files = archive(named(downloads, /\.zip$/));
    assert.deepEqual(Object.keys(files).sort(), ['joined.csv', 'keys.csv']);
    assert.deepEqual(csvRows(files['joined.csv']), [['id', 'item', 'id', 'price'], ['001', 'Coffee', '001', '3'], ['002', 'Tea', '002', '12'], ['003', 'Cocoa', '', '']]);
    assert.ok(csvRows(files['keys.csv']).some(row => row.includes('003') && row.includes('Unmatched key')), 'audit names unmatched key');
  } },
  { id: 'split-csv-row-count', slug: 'split-csv', files: [table()], before: page => page.getByLabel('Rows per file').fill('2'), check: ({ downloads }) => {
    const files = archive(named(downloads, /\.zip$/));
    assert.equal(Object.keys(files).length, 2);
    const parts = Object.keys(files).sort().map(name => { assert.match(name, /\.csv$/); return csvRows(files[name]); });
    assert.deepEqual(parts, [[['id', 'name', 'amount'], ['002', 'Tea', '12'], ['001', 'Coffee', '3']], [['id', 'name', 'amount'], ['003', 'Tea', '20']]]);
  } },
  { id: 'sheet-kit-convert-from-picker', slug: 'sheet-kit', files: [sheet('bom.csv')], before: page => pickAction(page, 'CSV to JSON'), check: ({ downloads }) => assert.deepEqual(jsonDownload(downloads), [{ id: '001', name: 'Café' }]) },

  // Images: decode the actual file, check format, geometry and a known pixel.
  { id: 'compress-jpg-content', slug: 'compress-jpg', files: [pdf('pixel.jpg')], check: imageCheck('jpeg', 1, 1, red) },
  { id: 'jpg-to-png-content', slug: 'jpg-to-png', files: [pdf('pixel.jpg')], check: withUsage('image-convert', 'convert', 'jpg-to-png', imageCheck('png', 1, 1, red)) },
  { id: 'jpg-to-webp-content', slug: 'jpg-to-webp', files: [pdf('pixel.jpg')], check: imageCheck('webp', 1, 1, red) },
  { id: 'png-to-jpg-content', slug: 'png-to-jpg', files: [pdf('pixel.png')], check: imageCheck('jpeg', 1, 1, red) },
  { id: 'webp-to-jpg-content', slug: 'webp-to-jpg', files: [redWebp], check: imageCheck('jpeg', 1, 1, red) },
  { id: 'image-convert-from-picker', slug: 'image-convert', files: [pdf('pixel.png')], before: async page => {
    await pickAction(page, 'Convert images');
    // Output format is a row of option cards in the panel, not a drop-down.
    await page.getByRole('radio', { name: 'WebP', exact: true }).check();
  }, check: imageCheck('webp', 1, 1, red) },
  // A page for one conversion asks only what is still open (brief 2026-11-28: no second question).
  { id: 'compress-jpg-asks-quality-only', slug: 'compress-jpg', files: [pdf('pixel.jpg')], downloads: false, before: async page => {
    await page.waitForSelector('.image-workspace .tool-file-card');
    const side = page.locator('.tool-side');
    assert.match(await side.innerText(), /Compress JPG/);
    assert.doesNotMatch(await side.innerText(), /Convert images|Which image type/);
    assert.equal((await side.locator('.step-question').innerText()).trim(), 'How much quality do you want to keep?');
    assert.equal(await side.getByRole('radio').count(), 0, 'no output type choice');
    assert.equal(await side.getByLabel('Quality', { exact: true }).inputValue(), '0.7');
  }, check: async () => {} },
  { id: 'resize-image-keeps-type-choice', slug: 'resize-image', files: [image('rgba-metadata.png')], downloads: false, before: async page => {
    await page.waitForSelector('.image-workspace .tool-file-card');
    const side = page.locator('.tool-side');
    assert.match(await side.innerText(), /Resize/);
    assert.equal((await side.locator('.step-question').innerText()).trim(), 'How big should the images be?');
    assert.ok(await side.getByRole('radio', { name: 'PNG', exact: true }).isChecked(), 'resizing still lets you pick the output type');
  }, check: async () => {} },
  { id: 'crop-image-area', slug: 'crop-image', files: [image('rgba-metadata.png')], before: async page => {
    await page.getByLabel('Left (%)', { exact: true }).fill('25');
    await page.getByLabel('Width (%)', { exact: true }).fill('50');
  }, check: imageCheck('png', 2, 2, [40, 80, 120, 128]) },
  { id: 'rotate-image-quarter-turn', slug: 'rotate-image', files: [image('rgba-metadata.png')], before: page => page.getByRole('radio', { name: '90° clockwise', exact: true }).check(), check: imageCheck('png', 2, 4, [40, 80, 120, 128]) },
  { id: 'resize-image-dimensions', slug: 'resize-image', files: [image('rgba-metadata.png')], before: async page => {
    await page.getByLabel('Maximum width in pixels').fill('2');
    await page.getByLabel('Maximum height in pixels').fill('2');
  }, check: imageCheck('png', 2, 1, [40, 80, 120, 128]) },
  // The runner checks outside requests, console errors and CSP on every journey.
  { id: 'watermark-corner', slug: 'add-watermark-to-image', files: [markPicture], before: async page => {
    await page.getByLabel('Watermark text').fill('Cedar draft 51Z');
    await page.waitForFunction(() => document.querySelector('img[alt="Live preview"]')?.naturalWidth > 0);
  }, check: async ({ downloads, events, page }) => {
    const quadrants = await markedRegions(downloads);
    assert.deepEqual(quadrants.slice(0, 3), [0, 0, 0]);
    assert.ok(quadrants[3] > 0, 'the mark changes the bottom right');
    const state = await page.evaluate(() => JSON.stringify([location.href, history.state, { ...localStorage }, { ...sessionStorage }]));
    for (const value of ['Cedar draft 51Z', markPicture.name]) {
      assert.ok(!state.includes(value));
      assert.ok(!JSON.stringify(events).includes(value));
    }
  } },
  { id: 'watermark-cjk-tiled', slug: 'watermark-id-copy', files: [markPicture], before: async page => {
    const field = page.getByLabel('Watermark text');
    assert.equal(await field.inputValue(), '');
    assert.equal(await page.locator('input[name="markPosition"]:checked').inputValue(), 'tiled');
    await field.fill('机密');
    await page.waitForFunction(() => document.querySelector('img[alt="Live preview"]')?.naturalWidth > 0);
  }, check: async ({ downloads }) => {
    assert.ok((await markedRegions(downloads)).every(count => count > 0), 'the repeated mark changes all four quadrants');
  } },
  { id: 'black-and-white', slug: 'black-and-white-image', files: [redPicture], check: imageCheck('png', 200, 100, [54, 54, 54, 255]) },
  { id: 'pad-square', slug: 'pad-image-to-square', files: [redPicture], check: async ({ downloads }) => {
    const data = await pixels(named(downloads, /\.png$/).bytes, 'png', 200, 200);
    near([...data.subarray(0, 4)], [255, 255, 255, 255]);
    near([...data.subarray(50 * 200 * 4, 50 * 200 * 4 + 4)], [255, 0, 0, 255]);
  } },
  { id: 'add-image-border', slug: 'add-border-to-image', files: [redPicture], check: async ({ downloads }) => {
    const data = await pixels(named(downloads, /\.png$/).bytes, 'png', 210, 110);
    near([...data.subarray(0, 4)], [255, 255, 255, 255]);
    near([...data.subarray((5 * 210 + 5) * 4, (5 * 210 + 5) * 4 + 4)], [255, 0, 0, 255]);
  } },
  { id: 'combine-vertical', slug: 'combine-images-vertically', files: [redPicture, bluePicture], before: async page => {
    await page.getByRole('button', { name: 'Move down' }).first().click();
    assert.equal(await page.locator('.tool-file-card').first().locator('.tool-file-name').textContent(), bluePicture.name);
  }, check: async ({ downloads }) => {
    const data = await pixels(named(downloads, /^combined\.png$/).bytes, 'png', 100, 200);
    near([...data.subarray(0, 4)], [0, 0, 255, 255]);
    const end = (199 * 100 + 99) * 4;
    near([...data.subarray(end, end + 4)], [255, 0, 0, 255]);
  } },
  { id: 'split-grid-zip', slug: 'split-image-grid', files: [markPicture], maxDownloads: 10, check: async ({ downloads, page }) => {
    assert.equal(await page.locator('.tool-side-foot button').textContent(), 'Download ZIP');
    const files = archive(named(downloads, /^cedar-mark-41-tiles\.zip$/));
    assert.deepEqual(Object.keys(files), Array.from({ length: 9 }, (_, i) => `cedar-mark-41-0${i + 1}.png`));
    for (const [name, bytes] of Object.entries(files)) {
      await pixels(bytes, 'png', 120, 80);
      assert.deepEqual(named(downloads, new RegExp(`^${name.replace('.', '\\.')}$`)).bytes, bytes);
    }
  } },
  { id: 'favicon-generated-icons', slug: 'favicon-generator', files: [pdf('pixel.png')], check: async ({ downloads }) => {
    const files = archive(named(downloads, /\.zip$/));
    assert.deepEqual(Object.keys(files).sort(), ['favicon.html', 'favicon.ico', ...[16, 32, 48, 180, 192, 512].map(size => `icon-${size}.png`)].sort());
    for (const size of [16, 32, 48, 180, 192, 512]) near([...(await pixels(files[`icon-${size}.png`], 'png', size, size)).subarray(0, 4)], [255, 0, 0, 255]);
    starts(files['favicon.ico'], '\0\0\x01\0');
    assert.equal(files['favicon.ico'].readUInt16LE(4), 3);
    for (let i = 0; i < 3; i++) {
      const offset = files['favicon.ico'].readUInt32LE(6 + i * 16 + 12), size = files['favicon.ico'].readUInt32LE(6 + i * 16 + 8);
      await pixels(files['favicon.ico'].subarray(offset, offset + size), 'png', [16, 32, 48][i], [16, 32, 48][i]);
    }
    assert.match(files['favicon.html'].toString(), /rel="icon"/);
    assert.match(files['favicon.html'].toString(), /favicon\.ico/);
  } },
  // One workspace for every tool (brief, 2026-11-28): image actions use the PDF tools' skeleton.
  ...[false, true].map(phone => ({
    id: `image-layout-convert${phone ? '-phone' : ''}`, slug: 'png-to-jpg', files: [redPicture, bluePicture],
    ...(phone ? { viewport: { width: 375, height: 812 } } : {}),
    before: async page => {
      await page.waitForSelector('.image-workspace .tool-file-card');
      assert.equal(await page.locator('.image-workspace table').count(), 0, 'no file / original / new table');
      assert.equal(await page.locator('.image-workspace .control-bar').count(), 0, 'no toolbar row');
      assert.equal(await page.getByRole('heading', { name: 'What would you like to do?' }).count(), 0, 'a page that names its action asks nothing');
      assert.equal(await page.locator('.tool-file-card').count(), 2);
      assert.equal(await page.locator('.tool-file-add').count(), 1, 'an Add files tile');
      // The page already decided the output type: it names itself, offers no type choice and says what comes out.
      assert.equal(await page.getByRole('radio', { name: 'JPEG', exact: true }).count(), 0, 'no output type choice on a page for one conversion');
      assert.match(await page.locator('.tool-side').innerText(), /PNG to JPG/);
      assert.equal((await page.locator('.tool-side .step-question').innerText()).trim(), 'Ready to convert to JPEG?');
      assert.match(await page.locator('.tool-side-foot .step-outcome').innerText(), /JPEG/);
      await loadedFilePictures(page);
      await toolLayout(page, phone);
    },
    check: async ({ page, downloads }) => {
      await toolLayout(page, phone);
      assert.equal((await page.locator('.tool-side-foot button.primary').innerText()).trim(), 'Download all');
      assert.match(await page.locator('[data-testid=image-file-0] .tool-file-meta').first().innerText(), /→/, 'the card shows the size change');
      assert.equal(await page.locator('.image-comparison img').count(), 2, 'before and after for the selected card');
      const zip = archive(named(downloads, /\.zip$/));
      assert.deepEqual(Object.keys(zip).sort(), ['1-cedar-first-20.jpg', '2-cedar-second-15.jpg']);
      assert.equal(downloads.filter(file => /\.jpg$/.test(file.name)).length, 2, 'each card downloads its own image');
    },
  })),
  // On the kit page, where the output type is still a choice.
  { id: 'image-convert-reruns-on-change', slug: 'image-convert', files: [pdf('pixel.png')], before: page => pickAction(page, 'Convert images'), until: (() => {
    let step = 0;
    return async page => {
      const button = page.locator('.tool-side-foot button.primary'), text = ((await button.textContent()) ?? '').trim();
      if (step === 0 && /^Make/.test(text) && await button.isEnabled()) { await button.click(); step = 1; }
      else if (step === 1 && text === 'Download') { await page.getByRole('radio', { name: 'WebP', exact: true }).check(); step = 2; }
      else if (step === 2 && text === 'Download' && /\.webp$/.test(await page.locator('.tool-file-name').first().innerText())) return true;
      return false;
    };
  })(), check: imageCheck('webp', 1, 1, red) },
  { id: 'rotate-image-editor-layout', slug: 'rotate-image', files: [image('rgba-metadata.png')], before: async page => {
    await page.waitForSelector('.image-workspace .file-strip');
    assert.equal(await page.locator('.tool-files .image-editor-preview').count(), 1, 'the live preview sits in the left area under the file strip');
    assert.equal(await page.locator('.tool-side .tool-options-compact input[type=radio]').count(), 4);
    await page.getByLabel('Flip horizontally').check();
    await toolLayout(page);
  }, check: imageCheck('png', 4, 2, [40, 80, 120, 128]) },
  { id: 'merge-pdf-change-action', slug: 'merge-pdf', files: [pdf('mixed.pdf'), statement], before: async page => {
    await page.waitForSelector('.pdf-workspace');
    assert.equal(await page.getByLabel('Action', { exact: true }).count(), 0, 'no action drop-down in the panel');
    assert.equal(await page.locator('.tool-side summary').count(), 0, 'no bare ? disclosure');
    await page.getByRole('button', { name: 'Change action', exact: true }).click();
    await page.getByRole('heading', { name: 'What would you like to do?' }).waitFor();
    assert.match(await page.locator('[data-testid=file-strip]').innerText(), /mixed\.pdf/);
    await pickAction(page, 'Merge PDFs');
    await page.waitForSelector('.pdf-workspace');
  }, check: ({ downloads }) => starts(named(downloads, /\.pdf$/).bytes, '%PDF') },
  { id: 'image-kit-offers-own-actions-first', slug: 'image-convert', files: [redPicture, bluePicture], downloads: false,
    until: async page => await page.locator('[data-action-picker]').isVisible(), check: async ({ page }) => {
      const picker = page.locator('[data-action-picker]');
      const more = picker.locator('button[aria-expanded=false]');
      if (await more.count()) await more.click();
      const names = await picker.locator('button.action-card:not([disabled])').evaluateAll(nodes => nodes.map(node => node.getAttribute('aria-label')));
      assert.equal(names[0], 'Convert images');
      assert.ok(names.indexOf('Merge PDFs') > names.indexOf('Combine images'), 'other tools follow this page\'s own actions');
      const crop = picker.getByRole('button', { name: 'Crop image', exact: true });
      assert.ok(await crop.isDisabled(), 'an action that cannot take two files is shown disabled');
      assert.match(await crop.innerText(), /one file at a time/);
      assert.equal(await page.locator('.box-label p.step-help').count(), 0, 'no lines about actions the person did not pick');
    } },
  { id: 'remove-photo-location-content', slug: 'remove-photo-location', files: [locatedPhoto], check: withUsage('image-convert', 'remove-details', 'remove-photo-location', async ({ downloads }) => {
    const bytes = named(downloads, /\.jpe?g$/).bytes;
    near([...(await pixels(bytes, 'jpeg', 1, 1)).subarray(0, 4)], red);
    assert.doesNotMatch(bytes.toString('latin1'), /GPSLatitude|GPSLongitude|xmpmeta/);
    assert.equal((await sharp(bytes).metadata()).xmp, undefined);
    assert.deepEqual(await sharp(bytes).raw().toBuffer(), await sharp(locatedPhoto.buffer).raw().toBuffer(), 'location removal preserves decoded pixels');
  }) },

  // Documents: assert structure as well as source words in each output format.
  { id: 'docx-to-text-content', slug: 'docx-to-text', files: [doc('text.docx')], check: ({ downloads }) => {
    const text = textOf(named(downloads, /\.txt$/)); assert.match(text, /^Box notes/); assert.match(text, /First item/); assert.match(text, /Box\s+Open/);
  } },
  { id: 'docx-to-html-content', slug: 'docx-to-html', files: [doc('text.docx')], check: ({ downloads }) => {
    const text = textOf(named(downloads, /\.html$/)); assert.match(text, /^<!doctype html>/i); assert.match(text, /<h1>Box notes<\/h1>/); assert.match(text, /<strong>Bold<\/strong>/); assert.match(text, /<td><p>Open<\/p><\/td>/);
  } },
  { id: 'doc-text-with-picture', slug: 'doc-text', files: [doc('content.docx')], before: page => pickAction(page, 'Word to Markdown'), check: async ({ downloads }) => {
    const files = archive(named(downloads, /\.zip$/));
    assert.match(files['document.md'].toString(), /^# Box notes/);
    assert.match(files['document.md'].toString(), /images\/image-1\.png/);
    near([...(await pixels(files['images/image-1.png'], 'png', 1, 1)).subarray(0, 4)], [40, 80, 120, 255]);
  } },
  { id: 'epub-to-markdown-content', slug: 'epub-to-markdown', files: [real('libreoffice.epub')], check: ({ downloads }) => {
    const text = textOf(named(downloads, /\.md$/)); assert.match(text, /^# /); assert.match(text, /Trip report/); assert.match(text, /\| Ferry \| 12\.50 \|/); assert.match(text, /中文段落/);
  } },
  { id: 'odt-to-markdown-content', slug: 'odt-to-markdown', files: [real('libreoffice.odt')], check: ({ downloads }) => {
    const text = textOf(named(downloads, /\.md$/)); assert.match(text, /^# Trip report/); assert.match(text, /\| Lunch \\\| tea \| 8\.00 \|/); assert.doesNotMatch(text, /\\\\\|/);
  } },
  { id: 'pptx-to-markdown-content', slug: 'pptx-to-markdown', files: [real('libreoffice.pptx')], check: ({ downloads }) => {
    const text = textOf(named(downloads, /\.md$/)); assert.match(text, /^## Slide 1/); assert.match(text, /Quarterly review/); assert.match(text, /## Slide 2/); assert.match(text, /\| North \| 12 \|/);
  } },
  { id: 'notebook-to-markdown-content', slug: 'ipynb-to-markdown', files: [inline('notes.ipynb', JSON.stringify({ nbformat: 4, nbformat_minor: 5, metadata: {}, cells: [
    { cell_type: 'markdown', metadata: {}, source: ['# Experiment\n', 'Known result.'] },
    { cell_type: 'code', metadata: {}, execution_count: 1, source: ['print(2 + 3)'], outputs: [{ output_type: 'stream', name: 'stdout', text: ['5\n'] }] },
  ] }), 'application/x-ipynb+json')], check: ({ downloads }) => {
    const text = textOf(named(downloads, /\.md$/)); assert.match(text, /^# Experiment/); assert.match(text, /```[\w]*\nprint\(2 \+ 3\)\n```/); assert.match(text, /```text\n5\n```/);
  } },
  { id: 'csv-to-markdown-content', slug: 'csv-to-markdown', files: [csv('items.csv', 'name,amount\nTea,12\nCoffee,3\n')], check: ({ downloads }) => {
    const text = textOf(named(downloads, /\.md$/)); assert.match(text, /^\| name \| amount \|/); assert.match(text, /\| --- \| --- \|/); assert.match(text, /\| Tea \| 12 \|/); assert.match(text, /\| Coffee \| 3 \|/);
  } },

  // Checksums use the published SHA-256 vectors, including the empty file.
  ...['file-hash', 'file-checksum', 'sha256-checksum'].map(slug => ({ id: `${slug}-known-digests`, slug, files: [inline('abc.txt', 'abc'), inline('empty.txt', '')], before: page => page.getByLabel('Expected checksum').fill('BA7816BF8F01CFEA414140DE5DAE2223B00361A396177A9CB410FF61F20015AD'), check: ({ downloads, text }) => {
    const list = textOf(named(downloads, /\.txt$/));
    assert.match(list, /^[a-f0-9]{64}  /);
    assert.equal(list, 'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad  abc.txt\ne3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855  empty.txt\n');
    assert.match(text, /Matches/); assert.match(text, /Does not match/);
  } })),
  { id: 'zip-kit-mixed-files', slug: 'zip-kit', files: [inline('hello.txt', 'Hello from the browser.\n'), { name: 'pixel.png', mimeType: 'image/png', buffer: await readFile(pdf('pixel.png')) }], before: page => pickAction(page, 'Zip it'), check: async ({ downloads }) => {
    const files = archive(named(downloads, /\.zip$/));
    assert.deepEqual(Object.keys(files).sort(), ['hello.txt', 'pixel.png']);
    assert.equal(files['hello.txt'].toString(), 'Hello from the browser.\n');
    assert.deepEqual(files['pixel.png'], await readFile(pdf('pixel.png')), 'archive preserves original image bytes');
    await pixels(files['pixel.png'], 'png', 1, 1);
  } },
  // One workspace for every tool, step 2 (brief, 2026-11-28): tables, documents, media, archives, checksums and codes.
  ...[false, true].map(phone => ({
    id: `sheet-layout-dedupe${phone ? '-phone' : ''}`, slug: 'remove-duplicate-rows', files: [csv('duplicates.csv', 'id,name\n001,Tea\n001,Tea\n002,Coffee\n')],
    ...(phone ? { viewport: { width: 375, height: 812 } } : {}),
    before: async page => {
      await page.waitForSelector('.sheet-workspace .tool-files .file-strip');
      assert.match(await page.locator('.tool-files .file-strip').textContent(), /duplicates\.csv[\s\S]*3 rows, 2 columns/);
      assert.equal(await page.getByRole('button', { name: 'Change file', exact: true }).count(), 1);
      assert.equal(await page.locator('.tool-files .sheet-preview').count(), 1, 'the table preview sits under the file strip');
      assert.equal(await page.locator('.sheet-workspace summary', { hasText: /^\?$/ }).count(), 0, 'no bare ? disclosure');
      assert.equal(await page.locator('.tool-side .tool-check input[type=checkbox]').count(), 3, 'cleanup choices are check cards');
      await toolLayout(page, phone);
    },
    check: async ({ page, downloads }) => {
      await toolLayout(page, phone);
      assert.equal((await page.locator('.tool-side-foot button.primary').innerText()).trim(), 'Download');
      assert.match(await page.locator('.tool-side .sheet-counts').innerText(), /1 duplicate removed/);
      assert.deepEqual(csvDownload(downloads), [['id', 'name'], ['001', 'Tea'], ['002', 'Coffee']]);
    },
  })),
  { id: 'sheet-layout-merge-cards', slug: 'merge-csv', files: [inline('a.csv', 'name,amount\nTea,-3.50\n', 'text/csv'), inline('b.csv', 'amount,name\n12,Rent\n', 'text/csv')], before: async page => {
    await page.waitForSelector('.sheet-workspace .tool-file-card');
    assert.equal(await page.locator('.tool-file-card').count(), 2);
    assert.deepEqual(await page.locator('.tool-num').allTextContents(), ['1', '2']);
    // The new order is read again before the work can start: the button is disabled in the same moment as the move.
    // React applies the click's update in a microtask; the re-read needs a worker round trip, so one microtask later
    // the button must already be disabled.
    const disabledAtMove = await page.evaluate(async () => {
      [...document.querySelectorAll('button')].find(button => button.textContent.trim() === 'Move after').click();
      await Promise.resolve();
      return document.querySelector('.tool-side-foot button.primary').disabled;
    });
    assert.deepEqual(await page.locator('.tool-file-name').allTextContents(), ['b.csv', 'a.csv']);
    assert.ok(disabledAtMove, 'the primary button waits for the re-read');
    await page.waitForFunction(() => !/Opening rows|Reading/.test(document.querySelector('.tool-side h2[role=status]')?.textContent ?? '') && !document.querySelector('.tool-side-foot button.primary')?.disabled);
    await toolLayout(page);
  }, check: ({ downloads }) => { const text = textOf(named(downloads, /\.csv$/)); assert.ok(text.indexOf('Rent') >= 0 && text.indexOf('Rent') < text.indexOf('Tea'), 'tables combine in the order shown'); } },
  { id: 'sheet-layout-compare-marks', slug: 'compare-csv', files: [csv('before.csv', 'id,name\n001,Tea\n002,Coffee\n'), csv('after.csv', 'id,name\n001,Green tea\n003,Cocoa\n')], before: page => page.waitForSelector('.sheet-workspace .tool-file-card'), check: async ({ page }) => {
    await toolLayout(page);
    assert.equal(await page.locator('.tool-file-card').count(), 2);
    assert.ok(await page.locator('.sheet-preview tr.sheet-removed').count() > 0, 'removed rows are marked in the preview');
    assert.ok(await page.locator('.sheet-preview mark').count() > 0, 'changed cells are marked');
  } },
  { id: 'sheet-layout-sort-strip', slug: 'sort-csv', files: [table()], before: async page => {
    await page.waitForSelector('.sheet-workspace .file-strip');
    await page.getByLabel('Sort columns').selectOption('#2');
    await page.getByLabel(/^Read as/).selectOption('number');
    assert.equal(await page.getByRole('group', { name: 'First row', exact: true }).getByRole('radio').count(), 3, 'heading choice is option cards');
    await toolLayout(page);
  }, check: ({ downloads }) => assert.deepEqual(csvDownload(downloads).map(row => row[0]), ['id', '001', '002', '003']) },
  ...[false, true].map(phone => ({
    id: `doc-layout-markdown${phone ? '-phone' : ''}`, slug: 'docx-to-markdown', files: [real('libreoffice.docx')],
    ...(phone ? { viewport: { width: 375, height: 812 } } : {}),
    before: async page => {
      await page.waitForSelector('.doc-workspace .tool-files .file-strip');
      assert.equal(await page.locator('.doc-workspace .help-button').count(), 0, 'no bare ? button');
      await toolLayout(page, phone);
    },
    check: async ({ page, downloads }) => {
      await toolLayout(page, phone);
      assert.match(await page.locator('.tool-files .document-preview').innerText(), /Trip report/);
      assert.match(textOf(named(downloads, /\.md$/)), /# Trip report/);
    },
  })),
  { id: 'doc-layout-word-format-cards', slug: 'docx-to-text', files: [doc('text.docx')], before: async page => {
    await page.waitForSelector('.doc-workspace');
    assert.ok(await page.getByRole('radio', { name: 'Text', exact: true }).isChecked());
    await page.getByRole('radio', { name: 'Markdown', exact: true }).check();
  }, check: ({ downloads }) => assert.ok(downloads.some(file => /\.(?:md|zip)$/.test(file.name))) },
  { id: 'doc-layout-batch-cards', slug: 'html-to-markdown', files: [inline('one.html', '<h1>One</h1>', 'text/html'), inline('two.html', '<h1>Two</h1>', 'text/html')],
    until: async page => (await page.getByRole('button', { name: 'Download ZIP', exact: true }).count()) === 1, maxDownloads: 3, check: async ({ page, downloads }) => {
      await toolLayout(page);
      assert.equal(await page.locator('.batch-workspace .tool-file-card').count(), 2);
      assert.equal((await page.locator('.tool-side-foot button.primary').innerText()).trim(), 'Download ZIP');
      assert.equal(entries(named(downloads, /\.zip$/)).filter(name => /\.md$/.test(name)).length, 2);
    } },
  ...[false, true].map(phone => ({
    id: `media-layout-trim${phone ? '-phone' : ''}`, slug: 'trim-video', files: [media('gop.mp4')],
    ...(phone ? { viewport: { width: 375, height: 812 } } : {}),
    before: async page => {
      await page.waitForSelector('.media-workspace .tool-files .file-strip');
      await page.waitForSelector('.media-workspace video.media-player');
      await page.waitForSelector('.media-range input[type=range]');
      assert.equal(await page.locator('.media-range input[type=range]').count(), 2, 'start and end on the range control');
      await page.getByLabel('Start time').fill('00:01.5');
      await page.getByLabel('End time').fill('00:03.0');
      await toolLayout(page, phone);
    },
    check: async ({ page, downloads, text }) => {
      await toolLayout(page, phone);
      assert.match(text, /Actual clip 00:01\.000 to 00:03\.000/);
      await checkMovie(page, named(downloads, /\.mp4$/).bytes, ['vide'], 2);
    },
  })),
  { id: 'media-layout-batch-cards', slug: 'extract-audio', files: [media('tone.wav'), media('gop-av.mov')], before: page => page.waitForSelector('.media-workspace .tool-file-card'), check: async ({ page, downloads }) => {
    await toolLayout(page);
    assert.equal(await page.locator('.media-workspace .tool-file-card').count(), 2);
    assert.equal(downloads.length, 2);
  } },
  { id: 'zip-layout-cards', slug: 'zip-files', files: [inline('a.txt', 'aaa'), inline('b.txt', 'bbb'), inline('c.txt', 'ccc')], before: async page => {
    await page.waitForSelector('.zip-workspace .tool-file-card');
    await page.getByRole('button', { name: 'Remove c.txt', exact: true }).click();
    assert.equal(await page.locator('.tool-file-card').count(), 2);
    assert.equal(await page.locator('.zip-workspace .help-button').count(), 0, 'no bare ? button');
    await page.getByRole('radio', { name: 'No compression', exact: true }).check();
    await toolLayout(page);
  }, check: ({ downloads }) => assert.deepEqual(entries(named(downloads, /\.zip$/)).sort(), ['a.txt', 'b.txt']) },
  { id: 'unzip-layout-entries', slug: 'unzip-files', files: [zip('files.zip')], maxDownloads: 1, before: async page => {
    await page.waitForSelector('.zip-workspace .tool-files .file-strip');
    await page.locator('.tool-files table').waitFor();
    assert.match(await page.locator('.tool-files .file-strip').textContent(), /files\.zip/);
    await toolLayout(page);
  }, check: ({ downloads }) => assert.ok(downloads.length >= 1) },
  { id: 'checksum-layout', slug: 'sha256-checksum', files: [inline('abc.txt', 'abc')], before: async page => {
    await page.waitForSelector('.hash-workspace .tool-files .file-strip');
    assert.ok(await page.getByRole('radio', { name: 'SHA-256', exact: true }).isChecked());
    await page.getByLabel('Expected checksum').fill('BA7816BF8F01CFEA414140DE5DAE2223B00361A396177A9CB410FF61F20015AD');
    await toolLayout(page);
  }, check: async ({ page, text }) => {
    assert.equal(await page.locator('.tool-files table').count(), 1, 'the checksum result is in the left area');
    assert.match(text, /Matches/);
  } },
  { id: 'qr-layout-reader', slug: 'qr-code-reader', files: [cjkCode, linkCode], before: async page => {
    await page.waitForSelector('.qr-workspace .tool-file-card');
    assert.equal(await page.locator('.qr-workspace .tool-file-card').count(), 2);
    await toolLayout(page);
  }, check: async ({ page, text }) => { await toolLayout(page); assert.ok(text.includes(codeText)); } },
  { id: 'qr-layout-generator', slug: 'qr-code-generator', before: async page => {
    await page.getByLabel('Text or link').fill('Cedar layout check');
    await page.getByRole('img', { name: 'QR code preview' }).waitFor();
    await toolLayout(page);
    assert.match(await page.locator('.tool-side-foot .step-outcome').innerText(), /QR code picture/);
  }, check: ({ downloads }) => assert.ok(named(downloads, /\.png$/)) },
];
