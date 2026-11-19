import { expect, it, vi } from 'vitest';
import { strToU8, zipSync } from 'fflate';
import { MemoryFileStore, RejectingAssetLoader, StaticEntitlements } from '@repo/core/memory';
import type { EngineContext } from '@repo/core/contract';
import { engine } from '../packages/tools/sheet-kit/src/engine/index';
import { toMarkdown, XLSX } from '../packages/tools/doc-text/src/engine/markdown';

const main = 'http://schemas.openxmlformats.org/spreadsheetml/2006/main';
const office = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
const opc = 'http://schemas.openxmlformats.org/package/2006/relationships';

// Hand-authored OOXML so the writer and reader cannot share a fixture bug.
function workbook(rows: string, merges = '') {
  return zipSync({
    'xl/workbook.xml': strToU8(
      '<s:workbook xmlns:s="' + main + '" xmlns:rel="' + office + '"><s:workbookPr date1904="1"/>' +
      '<s:sheets><s:sheet name="Data" sheetId="5" rel:id="part"/></s:sheets></s:workbook>',
    ),
    'xl/_rels/workbook.xml.rels': strToU8('<Relationships xmlns="' + opc + '">' +
      '<Relationship Id="part" Type="' + office + '/worksheet" Target="/xl/worksheets/first.xml"/></Relationships>'),
    'xl/styles.xml': strToU8('<styleSheet xmlns="' + main + '"><cellXfs count="2"><xf numFmtId="0"/><xf numFmtId="14"/></cellXfs></styleSheet>'),
    'xl/sharedStrings.xml': strToU8('<sst xmlns="' + main + '"><si><r><t>Shared</t></r><rPh sb="0" eb="6"><t>phonetic</t></rPh><r><t> text</t></r></si></sst>'),
    'xl/worksheets/first.xml': strToU8('<worksheet xmlns="' + main + '"><sheetData>' + rows + '</sheetData>' + merges + '</worksheet>'),
  });
}

function context(): EngineContext {
  return {
    files: new MemoryFileStore(), assets: new RejectingAssetLoader(), entitlements: new StaticEntitlements(),
    capabilities: { supported: [], tier: 'minimal', hardwareConcurrency: 1 },
    signal: { aborted: false }, report() {},
  };
}

it('streams a workbook through the file port and preserves CSV and Markdown formatting', async () => {
  const ctx = context();
  const file = await ctx.files.write(workbook(
    '<row r="1"><c r="A1" t="s"><v>0</v></c><c r="B1" t="inlineStr"><is><r><t>Cached</t></r>' +
    '<rPh sb="0" eb="6"><t>phonetic</t></rPh><r><t> _x005F_x0041_</t></r></is></c></row>' +
    '<row r="3"><c r="A3" s="1"><f>1-1</f><v>0</v></c><c r="B3" t="b"><f t="shared" si="1"/><v>0</v></c>' +
    '<c r="C3" t="e"><f>1/0</f><v>#DIV/0!</v></c></row>',
  ), { name: 'fixture.xlsx', type: XLSX });
  const fullRead = vi.spyOn(ctx.files, 'read');
  const csv = await engine.operations['xlsx-csv']!({ inputs: [file], params: {} }, ctx);
  const markdown = await toMarkdown(ctx, file);
  expect(fullRead).not.toHaveBeenCalled();
  expect(new TextDecoder().decode(await ctx.files.read(csv.outputs[0]!))).toBe(
    'Shared text,Cached _x0041_,\r\n,,\r\n1904-01-01T00:00:00.000Z,false,#DIV/0!\r\n',
  );
  expect(markdown).toBe('## Data\n\n| Shared text | Cached \\_x005F\\_x0041\\_ |  |\n| --- | --- | --- |\n| 1904-01-01 | FALSE | \\#DIV/0! |\n');
});

it('carries the value of a merged cell across sparse rows', async () => {
  const ctx = context();
  const file = await ctx.files.write(workbook(
    '<row r="1"><c r="A1" t="inlineStr"><is><t>Label</t></is></c></row>',
    '<mergeCells><mergeCell ref="A1:B3"/></mergeCells>',
  ), { name: 'merged.xlsx', type: XLSX });
  const result = await engine.operations['xlsx-csv']!({ inputs: [file], params: {} }, ctx);
  expect(new TextDecoder().decode(await ctx.files.read(result.outputs[0]!))).toBe('Label,Label\r\nLabel,Label\r\nLabel,Label\r\n');
});
