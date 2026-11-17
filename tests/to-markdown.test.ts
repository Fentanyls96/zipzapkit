import { expect, it, vi } from 'vitest';
import { zipSync, strToU8 } from 'fflate';
import ExcelJS from 'exceljs';
import { MemoryFileStore, StaticEntitlements } from '@repo/core/memory';
import type { EngineContext } from '@repo/core/contract';
import { engine } from '../packages/tools/doc-text/src/engine';
import { HTML, EPUB, PPTX, ODT, IPYNB, CSV, TSV, XLSX, delimited } from '../packages/tools/doc-text/src/engine/markdown';

const context = () => ({ files: new MemoryFileStore(), entitlements: new StaticEntitlements(), capabilities: { tier: 'minimal', supported: [], hardwareConcurrency: 1 }, signal: { aborted: false }, report: vi.fn() }) as unknown as EngineContext;
async function convert(bytes: Uint8Array | string, name: string, type: string) {
  const ctx = context(), ref = await ctx.files.write(typeof bytes === 'string' ? new TextEncoder().encode(bytes) : bytes, { name, type });
  const result = await engine.operations.tomd!({ inputs: [ref], params: {} }, ctx);
  return { text: new TextDecoder().decode(await ctx.files.read(result.outputs[0]!)), output: result.outputs[0]!, summary: result.summary as { preview: string } };
}
const zip = (files: Record<string, string>) => zipSync(Object.fromEntries(Object.entries(files).map(([name, text]) => [name, strToU8(text)])));

it('turns a web page into Markdown and leaves scripts, styles, navigation and forms out', async () => {
  const { text, output } = await convert(`<!doctype html><html><head><title>Ignored title</title><style>p{color:red}</style><script>alert('x')</script></head><body>
    <nav><a href="/home">Home</a></nav><main><h1>Field notes</h1><p>Water <strong>boils</strong> at <em>sea level</em>. See <a href="https://example.org/a(b)">the source</a> and <a href="javascript:alert(1)">this</a>.</p>
    <ul><li>One<ul><li>Nested</li></ul></li><li>Two</li></ul><ol><li>First</li><li>Second</li></ol>
    <pre><code>const a = b * c; // \`tick\` &lt;tag&gt;\n  indented_line();</code></pre>
    <table><tr><th>Name</th><th>Note</th></tr><tr><td>Pipe | here</td><td>Line<br>break</td></tr></table>
    <blockquote>Quoted</blockquote><form><input value="secret"></form><img src="https://example.org/x.png" alt="pic"></main><footer>Footer text</footer></body></html>`, 'Field Notes.html', HTML);
  expect(output).toMatchObject({ name: 'Field Notes.md', type: 'text/markdown' });
  expect(text).toContain('# Field notes'); expect(text).toContain('Water **boils** at *sea level*.'); expect(text).toContain('[the source](https://example.org/a%28b%29)');
  expect(text).toContain('- One'); expect(text).toContain('  - Nested'); expect(text).toContain('1. First'); expect(text).toContain('2. Second');
  expect(text).toContain('```\nconst a = b * c; // `tick` <tag>\n  indented_line();\n```');
  expect(text).toContain('| Name | Note |'); expect(text).toContain('| --- | --- |'); expect(text).toContain('Pipe \\| here'); expect(text).toContain('Line<br>break');
  expect(text).toContain('> Quoted');
  for (const gone of ['alert', 'color:red', 'Ignored title', 'Home', 'Footer text', 'secret', 'javascript:', 'x.png']) expect(text).not.toContain(gone);
});
it('reads a declared legacy encoding in a web page', async () => {
  const bytes = new Uint8Array([...new TextEncoder().encode('<html><head><meta charset="windows-1252"></head><body><p>Caf'), 0xe9, ...new TextEncoder().encode(' na'), 0xef, ...new TextEncoder().encode('ve</p></body></html>')]);
  expect((await convert(bytes, 'a.htm', HTML)).text).toBe('Café naïve\n');
});
it('converts an EPUB in spine order, skipping the navigation document', async () => {
  const page = (body: string) => `<?xml version="1.0"?><html xmlns="http://www.w3.org/1999/xhtml"><head><title>t</title></head><body>${body}</body></html>`;
  const { text } = await convert(zip({
    mimetype: 'application/epub+zip',
    'META-INF/container.xml': '<?xml version="1.0"?><container xmlns="urn:oasis:names:tc:opendocument:xmlns:container"><rootfiles><rootfile full-path="OPS/book.opf" media-type="application/oebps-package+xml"/></rootfiles></container>',
    'OPS/book.opf': `<?xml version="1.0"?><package xmlns="http://www.idpf.org/2007/opf" xmlns:dc="http://purl.org/dc/elements/1.1/"><metadata><dc:title>The Quiet Harbour</dc:title></metadata>
      <manifest><item id="nav" href="nav.xhtml" media-type="application/xhtml+xml" properties="nav"/><item id="c2" href="text/two.xhtml" media-type="application/xhtml+xml"/><item id="c1" href="text/one.xhtml" media-type="application/xhtml+xml"/><item id="css" href="s.css" media-type="text/css"/></manifest>
      <spine><itemref idref="nav"/><itemref idref="c1"/><itemref idref="c2"/></spine></package>`,
    'OPS/nav.xhtml': page('<nav><ol><li>Contents list</li></ol></nav>'), 'OPS/text/one.xhtml': page('<h2>Chapter One</h2><p>Fog &amp; gulls.</p>'), 'OPS/text/two.xhtml': page('<h2>Chapter Two</h2><p>The tide turned.</p>'), 'OPS/s.css': 'p{}',
  }), 'book.epub', EPUB);
  expect(text).toBe('# The Quiet Harbour\n\n## Chapter One\n\nFog & gulls.\n\n## Chapter Two\n\nThe tide turned.\n');
});
it('converts PowerPoint slides in presentation order with titles, bullets, tables and notes', async () => {
  const ns = 'xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"';
  const shape = (type: string, body: string) => `<p:sp><p:nvSpPr><p:cNvPr id="1" name="s"/><p:cNvSpPr/><p:nvPr>${type ? `<p:ph type="${type}"/>` : ''}</p:nvPr></p:nvSpPr><p:txBody><a:bodyPr/>${body}</p:txBody></p:sp>`;
  const para = (text: string, lvl = 0, attrs = '') => `<a:p><a:pPr lvl="${lvl}"/><a:r><a:rPr ${attrs}/><a:t>${text}</a:t></a:r></a:p>`;
  const slide = (shapes: string) => `<?xml version="1.0"?><p:sld ${ns}><p:cSld><p:spTree>${shapes}</p:spTree></p:cSld></p:sld>`;
  const rels = (items: string) => `<?xml version="1.0"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${items}</Relationships>`;
  const { text } = await convert(zip({
    '[Content_Types].xml': '<Types/>',
    'ppt/presentation.xml': `<?xml version="1.0"?><p:presentation ${ns}><p:sldIdLst><p:sldId id="256" r:id="rId7"/><p:sldId id="257" r:id="rId3"/></p:sldIdLst></p:presentation>`,
    'ppt/_rels/presentation.xml.rels': rels('<Relationship Id="rId3" Type="http://x/slide" Target="slides/slide1.xml"/><Relationship Id="rId7" Type="http://x/slide" Target="slides/slide2.xml"/>'),
    'ppt/slides/slide1.xml': slide(shape('', para('A free text box')) + `<p:graphicFrame><a:graphic><a:graphicData><a:tbl><a:tr><a:tc><a:txBody>${para('Region')}</a:txBody></a:tc><a:tc><a:txBody>${para('Sales')}</a:txBody></a:tc></a:tr><a:tr><a:tc><a:txBody>${para('North')}</a:txBody></a:tc><a:tc><a:txBody>${para('12')}</a:txBody></a:tc></a:tr></a:tbl></a:graphicData></a:graphic></p:graphicFrame>`),
    'ppt/slides/slide2.xml': slide(shape('title', para('Quarterly review')) + shape('body', para('Revenue grew', 0, 'b="1"') + para('In the north', 1) + para('Costs &amp; risks')) + shape('sldNum', para('7'))),
    'ppt/slides/_rels/slide2.xml.rels': rels('<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/notesSlide" Target="../notesSlides/notesSlide1.xml"/>'),
    'ppt/notesSlides/notesSlide1.xml': `<?xml version="1.0"?><p:notes ${ns}><p:cSld><p:spTree>${shape('sldImg', '')}${shape('body', para('Mention the delay.'))}</p:spTree></p:cSld></p:notes>`,
  }), 'deck.pptx', PPTX);
  expect(text).toBe('## Quarterly review\n\n- **Revenue grew**\n  - In the north\n- Costs & risks\n\n**Notes**\n\n> Mention the delay.\n\n## Slide 2\n\nA free text box\n\n| Region | Sales |\n| --- | --- |\n| North | 12 |\n');
});
it('converts OpenDocument text with headings, styles, lists, links and tables', async () => {
  const { text } = await convert(zip({
    mimetype: 'application/vnd.oasis.opendocument.text',
    'content.xml': `<?xml version="1.0"?><office:document-content xmlns:office="urn:oasis:names:tc:opendocument:xmlns:office:1.0" xmlns:text="urn:oasis:names:tc:opendocument:xmlns:text:1.0" xmlns:table="urn:oasis:names:tc:opendocument:xmlns:table:1.0" xmlns:style="urn:oasis:names:tc:opendocument:xmlns:style:1.0" xmlns:fo="urn:oasis:names:tc:opendocument:xmlns:xsl-fo-compatible:1.0" xmlns:xlink="http://www.w3.org/1999/xlink">
      <office:automatic-styles><style:style style:name="T1" style:family="text"><style:text-properties fo:font-weight="bold"/></style:style><style:style style:name="T2" style:family="text"><style:text-properties fo:font-style="italic"/></style:style></office:automatic-styles>
      <office:body><office:text><text:h text:outline-level="1">Trip report</text:h><text:p>We <text:span text:style-name="T1">arrived</text:span> <text:span text:style-name="T2">late</text:span>;<text:s text:c="2"/>see <text:a xlink:href="https://example.org/">the map</text:a>.</text:p>
      <text:h text:outline-level="2">Packing</text:h><text:list><text:list-item><text:p>Boots</text:p><text:list><text:list-item><text:p>Spare laces</text:p></text:list-item></text:list></text:list-item><text:list-item><text:p>Stove</text:p></text:list-item></text:list>
      <table:table><table:table-row><table:table-cell><text:p>Day</text:p></table:table-cell><table:table-cell><text:p>Km</text:p></table:table-cell></table:table-row><table:table-row><table:table-cell><text:p>Mon</text:p></table:table-cell><table:table-cell><text:p>14</text:p></table:table-cell></table:table-row></table:table>
      <text:p>1 * 2 _ 3</text:p></office:text></office:body></office:document-content>`,
  }), 'trip.odt', ODT);
  expect(text).toBe('# Trip report\n\nWe **arrived** *late*;  see [the map](https://example.org/).\n\n## Packing\n\n- Boots\n  - Spare laces\n- Stove\n\n| Day | Km |\n| --- | --- |\n| Mon | 14 |\n\n1 \\* 2 \\_ 3\n');
});
it('converts a Jupyter notebook: prose as written, code and output in fences', async () => {
  const { text } = await convert(JSON.stringify({ metadata: { language_info: { name: 'python' } }, nbformat: 4, cells: [
    { cell_type: 'markdown', source: ['# Analysis\n', '\n', 'Load the *data*.'] },
    { cell_type: 'code', source: 'print("```")\nx = 1', outputs: [{ output_type: 'stream', text: ['```\n'] }, { output_type: 'execute_result', data: { 'text/plain': '1', 'image/png': 'AAAA' } }, { output_type: 'error', ename: 'ValueError', evalue: 'bad' }] },
    { cell_type: 'code', source: [], outputs: [] },
  ] }), 'a.ipynb', IPYNB);
  expect(text).toBe('# Analysis\n\nLoad the *data*.\n\n````python\nprint("```")\nx = 1\n````\n\n````text\n```\n````\n\n```text\n1\n```\n\n```text\nValueError: bad\n```\n');
  expect(text).not.toContain('AAAA');
});
it('converts CSV and TSV to Markdown tables, keeping quoted commas, quotes and line breaks', async () => {
  expect((await convert('﻿id,name,note\r\n007,"Lee, Ann","said ""hi""\nthen left"\r\n012,Bo|Li,\r\n', 'a.csv', CSV)).text).toBe('| id | name | note |\n| --- | --- | --- |\n| 007 | Lee, Ann | said "hi"<br>then left |\n| 012 | Bo\\|Li |  |\n');
  expect((await convert('a;b\n1;2\n', 'semi.csv', CSV)).text).toBe('| a | b |\n| --- | --- |\n| 1 | 2 |\n');
  expect((await convert('a\tb,c\n1\t2\n', 'a.tsv', TSV)).text).toBe('| a | b,c |\n| --- | --- |\n| 1 | 2 |\n');
  expect(() => delimited('a,b\n"x')).toThrow();
});
it('converts a workbook written by an independent library: one section per visible sheet, dates as dates', async () => {
  const book = new ExcelJS.Workbook(), first = book.addWorksheet('Orders'), hidden = book.addWorksheet('Secret', { state: 'hidden' }), second = book.addWorksheet('Notes & more');
  first.addRow(['Order', 'Placed', 'Total', 'Paid']); first.addRow(['A-001', new Date(Date.UTC(2026, 2, 5)), 1234.5, true]); first.addRow(['A-002', null, -3, false]); first.getCell('B2').numFmt = 'yyyy-mm-dd';
  hidden.addRow(['do not show']); second.addRow(['Text']); second.addRow(['pipe | and *star*']);
  const { text } = await convert(new Uint8Array(await book.xlsx.writeBuffer()), 'orders.xlsx', XLSX);
  expect(text).toBe('## Orders\n\n| Order | Placed | Total | Paid |\n| --- | --- | --- | --- |\n| A-001 | 2026-03-05 | 1234.5 | TRUE |\n| A-002 |  | -3 | FALSE |\n\n## Notes & more\n\n| Text |\n| --- |\n| pipe \\| and \\*star\\* |\n');
});
it.each([[EPUB, 'x.epub'], [PPTX, 'x.pptx'], [ODT, 'x.odt'], [XLSX, 'x.xlsx']])('rejects a ZIP that is not really %s', async (type, name) => {
  await expect(convert(zip({ 'readme.txt': 'hello' }), name, type)).rejects.toMatchObject({ code: 'document-invalid' });
  await expect(convert(new Uint8Array([1, 2, 3, 4]), name, type)).rejects.toHaveProperty('code');
});
it('rejects broken notebooks, unterminated quotes and other types', async () => {
  await expect(convert('{not json', 'a.ipynb', IPYNB)).rejects.toMatchObject({ code: 'document-invalid' });
  await expect(convert('{"cells":7}', 'a.ipynb', IPYNB)).rejects.toMatchObject({ code: 'document-invalid' });
  await expect(convert('a,b\n"x', 'a.csv', CSV)).rejects.toMatchObject({ code: 'document-invalid' });
  await expect(convert(new Uint8Array([0xc3, 0x28]), 'a.csv', CSV)).rejects.toMatchObject({ code: 'invalid-encoding' });
  await expect(convert('x', 'a.bin', 'application/octet-stream')).rejects.toMatchObject({ code: 'intake-invalid' });
});
it('sends a Word file through the mixed action to the existing Word reader', async () => {
  const { readFile } = await import('node:fs/promises'), { unzipSync } = await import('fflate');
  const ctx = context(), ref = await ctx.files.write(new Uint8Array(await readFile('packages/tools/doc-text/fixtures/content.docx')), { name: 'content.docx', type: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' });
  const result = await engine.operations.tomd!({ inputs: [ref], params: { mode: 'tomd', source: 'mixed' } }, ctx), bytes = await ctx.files.read(result.outputs[0]!);
  const text = new TextDecoder().decode(result.outputs[0]!.type === 'application/zip' ? unzipSync(bytes)['document.md']! : bytes);
  expect(text).toContain('# Box notes'); expect(text).toContain('**Bold**');
});

// Found with files exported by LibreOffice (2026-11-17).
it('keeps a pipe in an OpenDocument or PowerPoint table cell escaped once', async () => {
  const odt = await convert(zip({ mimetype: 'application/vnd.oasis.opendocument.text', 'content.xml': `<?xml version="1.0"?><office:document-content xmlns:office="urn:oasis:names:tc:opendocument:xmlns:office:1.0" xmlns:text="urn:oasis:names:tc:opendocument:xmlns:text:1.0" xmlns:table="urn:oasis:names:tc:opendocument:xmlns:table:1.0"><office:body><office:text><table:table><table:table-row><table:table-cell><text:p>A | B</text:p></table:table-cell><table:table-cell><text:p>C</text:p></table:table-cell></table:table-row></table:table></office:text></office:body></office:document-content>` }), 'a.odt', ODT);
  expect(odt.text).toContain('| A \\| B | C |'); expect(odt.text).not.toContain('\\\\');
});
it('reads bullets set on a plain text box and notes stored without placeholders', async () => {
  const ns = 'xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"';
  const box = (body: string) => `<p:sp><p:nvSpPr><p:cNvPr id="1" name=""/><p:cNvSpPr txBox="1"/><p:nvPr/></p:nvSpPr><p:txBody><a:bodyPr/>${body}</p:txBody></p:sp>`;
  const para = (text: string, props = '') => `<a:p><a:pPr${props}</a:pPr><a:r><a:rPr/><a:t>${text}</a:t></a:r></a:p>`;
  const rels = (items: string) => `<?xml version="1.0"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${items}</Relationships>`;
  const table = `<p:graphicFrame><a:graphic><a:graphicData><a:tbl><a:tr><a:tc><a:txBody>${para('X | Y', '>')}</a:txBody></a:tc></a:tr></a:tbl></a:graphicData></a:graphic></p:graphicFrame>`;
  const { text } = await convert(zip({
    '[Content_Types].xml': '<Types/>', 'ppt/presentation.xml': `<?xml version="1.0"?><p:presentation ${ns}><p:sldIdLst><p:sldId id="256" r:id="rId1"/></p:sldIdLst></p:presentation>`,
    'ppt/_rels/presentation.xml.rels': rels('<Relationship Id="rId1" Type="http://x/slide" Target="slides/slide1.xml"/>'),
    'ppt/slides/slide1.xml': `<?xml version="1.0"?><p:sld ${ns}><p:cSld><p:spTree>${box(para('Plain line', '>'))}${box(para('Point', '><a:buChar char="•"/>') + para('Deeper', ' lvl="1"><a:buChar char="•"/>') + para('Step', '><a:buAutoNum type="arabicPeriod"/>'))}${table}</p:spTree></p:cSld></p:sld>`,
    'ppt/slides/_rels/slide1.xml.rels': rels('<Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/notesSlide" Target="../notesSlides/notesSlide1.xml"/>'),
    'ppt/notesSlides/notesSlide1.xml': `<?xml version="1.0"?><p:notes ${ns}><p:cSld><p:spTree>${box('')}${box(para('Say this aloud.', '>'))}</p:spTree></p:cSld></p:notes>`,
  }), 'deck.pptx', PPTX);
  expect(text).toBe('## Slide 1\n\nPlain line\n\n- Point\n  - Deeper\n1. Step\n\n| X \\| Y |\n| --- |\n\n**Notes**\n\n> Say this aloud.\n');
});
it('reads bold and italic set by style-sheet classes in an e-book', async () => {
  const page = (body: string) => `<?xml version="1.0"?><html xmlns="http://www.w3.org/1999/xhtml"><head><link href="s.css" rel="stylesheet"/></head><body>${body}</body></html>`;
  const { text } = await convert(zip({
    mimetype: 'application/epub+zip', 'META-INF/container.xml': '<?xml version="1.0"?><container xmlns="urn:oasis:names:tc:opendocument:xmlns:container"><rootfiles><rootfile full-path="OEBPS/content.opf"/></rootfiles></container>',
    'OEBPS/content.opf': '<?xml version="1.0"?><package xmlns="http://www.idpf.org/2007/opf"><manifest><item id="c" href="c.xhtml" media-type="application/xhtml+xml"/><item id="s" href="s.css" media-type="text/css"/></manifest><spine><itemref idref="c"/></spine></package>',
    'OEBPS/s.css': '/* .ghost { font-weight: bold } */ .span2 { font-weight: bold; } span.it, .also { font-style: italic } .plain { color: red } p > .nested { font-weight: bold }',
    'OEBPS/c.xhtml': page('<p><span class="plain">We left at </span><span class="span2">dawn</span> for the <span class="it">harbour</span>, <span class="ghost">unmarked</span> and <span class="nested">unmatched</span>.</p>'),
  }), 'b.epub', EPUB);
  expect(text).toBe('We left at **dawn** for the *harbour*, unmarked and unmatched.\n');
});
