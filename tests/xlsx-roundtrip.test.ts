import { expect, it } from 'vitest';
import ExcelJS from 'exceljs';
import { strFromU8, unzipSync } from 'fflate';
import type { EngineContext } from '@repo/core/contract';
import { MemoryFileStore, RejectingAssetLoader, StaticEntitlements } from '@repo/core/memory';
import { writeXlsx } from '@repo/core/xlsx';
import { toMarkdown } from '../packages/tools/doc-text/src/engine/markdown.js';
import { writeWorkbook } from '../packages/tools/sheet-kit/src/engine/outputs.js';
import type { Table } from '../packages/tools/sheet-kit/src/engine/tables.js';

function context(): EngineContext {
  return {
    files: new MemoryFileStore(), assets: new RejectingAssetLoader(), entitlements: new StaticEntitlements(),
    capabilities: { supported: [], tier: 'minimal', hardwareConcurrency: 1 }, signal: { aborted: false },
    report() {},
  };
}

it('round-trips typed, styled values and normalized sheet names through ExcelJS and doc-text', async () => {
  const ctx = context();
  const names = ['A'.repeat(31), 'a'.repeat(29) + ' 2', "O'Brien", 'History 2'];
  const columns = [
    { header: 'Date', format: 'date' },
    { header: 'Whole', format: 0 },
    { header: 'Cents', format: 2 },
    { header: 'Mills', format: 3 },
    { header: 'Equals', format: 'text' },
    { header: 'Plus' }, { header: 'Minus' }, { header: 'At' }, { header: 'Note' },
  ] as const;
  const values = [new Date('2026-03-04T00:00:00Z'), 7, 12.5, -0.125, '=1+1', '+1+1', '-1+1', '@SUM(A1)', '中文 & café'];
  const ref = await writeXlsx(ctx, 'round-trip.xlsx', [
    { name: 'A'.repeat(31) + ' remainder', columns, rows: [{ values, warning: true }] },
    { name: 'a'.repeat(31), columns: [{ header: 'Note' }], rows: [{ values: ['Collision'] }] },
    { name: "  'O'Brien'  ", columns: [{ header: 'Note' }], rows: [{ values: ['Apostrophe'] }] },
    { name: 'History', columns: [{ header: 'Note' }], rows: [{ values: ['Reserved name'] }] },
  ], new Set());
  const bytes = await ctx.files.read(ref);
  const book = new ExcelJS.Workbook();
  await book.xlsx.load(bytes);
  expect(book.worksheets.map(sheet => sheet.name)).toEqual(names);
  const first = book.worksheets[0]!;
  const cells = values.map((_, col) => first.getRow(2).getCell(col + 1));
  expect(cells.map(cell => cell.value)).toEqual(values);
  expect(cells.slice(0, 5).map(cell => cell.numFmt)).toEqual(['yyyy-mm-dd', '0', '0.00', '0.000', '@']);
  for (const cell of cells) {
    expect(cell.fill).toMatchObject({ type: 'pattern', fgColor: { argb: 'FFFFD6D6' } });
    expect(cell.font.color).toEqual({ argb: 'FF9C0006' });
    expect(cell.formula).toBeUndefined();
  }
  expect(first.getCell('A1').font.bold).toBe(true);
  expect(await toMarkdown(ctx, ref)).toBe([
    '## ' + names[0], '',
    '| Date | Whole | Cents | Mills | Equals | Plus | Minus | At | Note |',
    '| --- | --- | --- | --- | --- | --- | --- | --- | --- |',
    '| 2026-03-04 | 7 | 12.5 | -0.125 | =1+1 | +1+1 | -1+1 | @SUM(A1) | 中文 & café |',
    '', '## ' + names[1], '', '| Note |', '| --- |', '| Collision |',
    '', "## O'Brien", '', '| Note |', '| --- |', '| Apostrophe |',
    '', '## History 2', '', '| Note |', '| --- |', '| Reserved name |', '',
  ].join('\n'));
  const parts = unzipSync(bytes);
  const xml = (name: string) => strFromU8(parts[name]!);
  expect(xml('xl/workbook.xml')).toContain('<definedName name="_xlnm._FilterDatabase" localSheetId="2" hidden="1">&apos;O&apos;&apos;Brien&apos;!$A$1:$A$1</definedName>');
  expect(xml('docProps/core.xml')).not.toMatch(/creator|created|modified/i);
});

function numberedTable(rowCount: number): Table {
  return {
    id: 'numbered', file: 'numbered.csv', name: 'numbered.csv', columns: ['Row'], detection: null,
    async *rows() {
      for (let row = 1; row <= rowCount; row++) yield [String(row)];
    },
  };
}

it('round-trips the rows on both sides of a sheet split through both readers', async () => {
  const ctx = context();
  const { ref } = await writeWorkbook(ctx, [numberedTable(3)], { detectTypes: true }, new Set(), 2);
  const book = new ExcelJS.Workbook();
  await book.xlsx.load(await ctx.files.read(ref));
  const sheets = book.worksheets.map(sheet => [
    sheet.name, Array.from({ length: sheet.rowCount }, (_, index) => sheet.getRow(index + 1).getCell(1).value),
  ]);
  expect(sheets).toEqual([
    ['numbered', ['Row', 1, 2]], ['numbered 2', ['Row', 3]],
  ]);
  expect(await toMarkdown(ctx, ref)).toBe('## numbered\n\n| Row |\n| --- |\n| 1 |\n| 2 |\n\n## numbered 2\n\n| Row |\n| --- |\n| 3 |\n');
});

it('streams the 1,048,576th data row into a second sheet at the Excel row limit', async () => {
  const ctx = context();
  const result = await writeWorkbook(ctx, [numberedTable(1_048_576)], { detectTypes: true }, new Set());
  expect(result).toMatchObject({ rows: 1_048_576, sheets: 2 });
  const xml = unzipSync(await ctx.files.read(result.ref), { filter: part => /^xl\/worksheets\/sheet[12]\.xml$/.test(part.name) });
  expect(strFromU8(xml['xl/worksheets/sheet1.xml']!.subarray(-512)))
    .toContain('<row r="1048576"><c r="A1048576"><v>1048575</v></c></row></sheetData>');
  expect(strFromU8(xml['xl/worksheets/sheet2.xml']!))
    .toMatch(/<row r="1">.*>Row<\/t>.*<row r="2"><c r="A2"><v>1048576<\/v><\/c><\/row><\/sheetData>/);
}, 15_000);
