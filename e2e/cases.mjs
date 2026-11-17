// One entry per user journey: open the page, give it files, let it run, download, check the real output.
// Add a case for every new action, and for every defect that reached a reviewer or a user (see harness/escapes.json).
import assert from 'node:assert/strict';
import { unzipSync, strFromU8 } from 'fflate';

const fx = tool => name => `packages/tools/${tool}/fixtures/${name}`;
const pdf = fx('pdf-kit'), doc = fx('doc-text'), sheet = fx('sheet-kit'), zip = fx('zip-kit'), image = fx('image-convert'), real = name => doc('real-exports/' + name);
const statement = 'packages/tools/bank-pdf-to-excel/fixtures/statement.pdf';
const inline = (name, text, mimeType = 'text/plain') => ({ name, mimeType, buffer: Buffer.from(text) });
const starts = (bytes, text) => assert.equal(bytes.subarray(0, text.length).toString('latin1'), text, `expected a file starting with ${JSON.stringify(text)}`);
const textOf = download => download.bytes.toString('utf8');
const named = (downloads, pattern) => { const found = downloads.find(item => pattern.test(item.name)); assert.ok(found, `no download matching ${pattern}; got ${downloads.map(item => item.name).join(', ')}`); return found; };
const entries = download => Object.keys(unzipSync(new Uint8Array(download.bytes)));

export const cases = [
  { id: 'statement-excel', slug: 'bank-pdf-to-excel', files: [statement], check: ({ downloads, text }) => { assert.match(text, /Balances add up/); const workbook = named(downloads, /\.xlsx$/); starts(workbook.bytes, 'PK'); assert.ok(entries(workbook).includes('xl/worksheets/sheet1.xml'), 'complete workbook contains its worksheet'); } },
  { id: 'statement-csv', slug: 'bank-pdf-to-excel', files: [statement], before: page => page.getByTestId('export-format').selectOption('csv'), check: ({ downloads }) => { const rows = textOf(named(downloads, /\.csv$/)).trim().split(/\r?\n/); assert.equal(rows[0], 'Date,Description,Debit,Credit,Balance,Source page,Check'); assert.ok(rows.length >= 2, 'CSV contains a header and a data row'); assert.match(rows[1], /^2026-01-02,Cedar market 1,/); } },
  { id: 'csv-to-excel', slug: 'csv-to-xlsx', files: [sheet('bom.csv')], check: ({ downloads }) => starts(named(downloads, /\.xlsx$/).bytes, 'PK') },
  { id: 'excel-to-csv', slug: 'xlsx-to-csv', files: [sheet('sheets.xlsx')], check: ({ downloads }) => assert.ok(downloads.length >= 1) },
  { id: 'excel-to-markdown', slug: 'excel-to-markdown', files: [sheet('sheets.xlsx')], check: ({ downloads }) => assert.match(textOf(named(downloads, /\.md$/)), /\| --- /) },
  { id: 'merge-csv', slug: 'merge-csv', files: [inline('a.csv', 'name,amount\nTea,-3.50\n', 'text/csv'), inline('b.csv', 'amount,name\n12,Rent\n', 'text/csv')], check: ({ downloads }) => { const text = textOf(named(downloads, /\.csv$/)); assert.match(text, /Tea,-3\.50/); assert.match(text, /Rent,12/); } },
  { id: 'pdf-to-jpg', slug: 'pdf-to-jpg', files: [statement], check: ({ downloads }) => assert.ok(entries(named(downloads, /\.zip$/)).filter(name => /\.jpe?g$/.test(name)).length >= 2) },
  { id: 'pdf-to-markdown', slug: 'pdf-to-markdown', files: [statement], check: ({ downloads }) => assert.match(textOf(named(downloads, /\.md$/)), /\| --- /) },
  { id: 'merge-pdf', slug: 'merge-pdf', files: [pdf('mixed.pdf'), statement], check: ({ downloads }) => starts(named(downloads, /\.pdf$/).bytes, '%PDF') },
  { id: 'compress-pdf', slug: 'compress-pdf', files: [statement], check: ({ downloads }) => starts(named(downloads, /\.pdf$/).bytes, '%PDF') },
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
  { id: 'markdown-to-pdf', slug: 'markdown-to-pdf', files: [doc('notes.md')], downloads: false, check: ({ text }) => assert.match(text, /Print PDF/) },
  { id: 'phone-rtf-to-markdown', slug: 'rtf-to-markdown', viewport: { width: 375, height: 812 }, files: [real('libreoffice.rtf')], check: ({ downloads }) => assert.match(textOf(named(downloads, /\.md$/)), /# Trip report/) },
];
