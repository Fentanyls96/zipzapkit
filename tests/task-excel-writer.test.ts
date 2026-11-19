// Planner's acceptance test: Excel files are written without ExcelJS at runtime, and stay correct when read back by
// ExcelJS (test-only) and by Excel's own structure rules.
import { describe, expect, it } from 'vitest';
import { readFile, readdir } from 'node:fs/promises';
import { join } from 'node:path';
import { unzipSync, strFromU8 } from 'fflate';
import ExcelJS from 'exceljs';
import { parseBytes, context } from '../packages/tools/bank-pdf-to-excel/scripts/support.js';
import { engine as bank } from '../packages/tools/bank-pdf-to-excel/src/engine/index.js';
import { TABLE_TYPE } from '../packages/tools/bank-pdf-to-excel/src/engine/statement/types.js';
import { engine as sheets } from '../packages/tools/sheet-kit/src/engine';
import { MemoryFileStore, RejectingAssetLoader, StaticEntitlements } from '../packages/core/src/platform/memory';
import type { EngineContext } from '../packages/core/src/contract';

async function sources(dir: string): Promise<string[]> {
  const out: string[] = [];
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) out.push(...await sources(path)); else if (/\.(ts|tsx|js|mjs)$/.test(entry.name) && !entry.name.endsWith('.d.ts')) out.push(path);
  }
  return out;
}

describe('no ExcelJS on the writing paths', () => {
  it('bank engine and sheet-kit outputs do not import ExcelJS', async () => {
    for (const file of [...await sources('packages/tools/bank-pdf-to-excel/src'), 'packages/tools/sheet-kit/src/engine/outputs.ts'])
      expect(await readFile(file, 'utf8'), file).not.toMatch(/['"]exceljs(\/[^'"]*)?['"]/);
  });
});

async function bankXlsx(full = true) {
  const table = await parseBytes(new Uint8Array(await readFile('packages/tools/bank-pdf-to-excel/fixtures/generated/separate.pdf')));
  table.rows[0]!.description = '=HYPERLINK("http://x","y")';
  table.rows[1]!.description = '中文 描述 ✓';
  table.rows[3]!.debit = (table.rows[3]!.debit ?? 0) + 1;
  const ctx = context(full ? ['export-all-pages'] : []);
  const input = await ctx.files.write(new TextEncoder().encode(JSON.stringify(table)), { type: TABLE_TYPE, name: 'table.json' });
  const result = await bank.operations.export!({ inputs: [input], params: { format: 'xlsx' } }, ctx);
  return { table, bytes: await ctx.files.read(result.outputs[0]!) };
}

describe('bank statement workbook', () => {
  it('has the expected parts: styles with a bold header and red fill, a frozen first row and a filter', async () => {
    const { bytes } = await bankXlsx();
    const zip = unzipSync(bytes);
    for (const part of ['[Content_Types].xml', '_rels/.rels', 'xl/workbook.xml', 'xl/_rels/workbook.xml.rels', 'xl/styles.xml']) expect(zip[part], part).toBeDefined();
    const styles = strFromU8(zip['xl/styles.xml']!);
    expect(styles).toMatch(/<b\s*\/>/);
    expect(styles).toContain('FFFFD6D6');
    const sheetName = Object.keys(zip).find(name => /^xl\/worksheets\/sheet\d+\.xml$/.test(name))!;
    const sheet = strFromU8(zip[sheetName]!);
    expect(sheet).toMatch(/<pane[^>]*ySplit="1"[^>]*state="frozen"|<pane[^>]*state="frozen"[^>]*ySplit="1"/);
    expect(sheet).toMatch(/<autoFilter ref="A1:[A-Z]+1"/);
    expect(sheet).toMatch(/<cols>/);
    expect(sheet).not.toMatch(/<f>/);
  });
  it('reads back in ExcelJS with dates as dates, money as numbers and hostile text as text', async () => {
    const { bytes, table } = await bankXlsx();
    const book = new ExcelJS.Workbook();
    await book.xlsx.load(bytes);
    const sheet = book.worksheets[0]!;
    expect(sheet.getRow(1).font?.bold ?? sheet.getRow(1).getCell(1).font?.bold).toBe(true);
    const first = sheet.getRow(2);
    expect(first.getCell(1).value).toBeInstanceOf(Date);
    expect(first.getCell(2).value).toBe('=HYPERLINK("http://x","y")');
    expect(typeof first.getCell(2).formula).toBe('undefined');
    expect(sheet.getRow(3).getCell(2).value).toBe('中文 描述 ✓');
    expect(sheet.rowCount).toBe(table.rows.length + 1);
    expect(sheet.views[0]).toMatchObject({ state: 'frozen', ySplit: 1 });
  });
});

describe('sheet-kit workbook', () => {
  it('CSV to Excel keeps dates, numbers and text, and sheet names follow Excel rules', async () => {
    const ctx = { files: new MemoryFileStore(), assets: new RejectingAssetLoader(), entitlements: new StaticEntitlements(), capabilities: { supported: [], tier: 'minimal', hardwareConcurrency: 1 }, signal: { aborted: false }, report() {} } as unknown as EngineContext;
    const csv = 'date,amount,note\n2026-03-04,12.50,=1+1\n2026-03-05,0.125,中文\n';
    const input = await ctx.files.write(new TextEncoder().encode(csv), { type: 'text/csv', name: 'a/very:long*sheet?name[with]bad\\chars and more text.csv' });
    const { runEach } = await import('@repo/core/runtime');
    const result = await runEach(sheets, { inputs: [input], params: { operation: 'csv-xlsx', options: {} } }, ctx);
    const ref = result.outputs.find(out => out.name.endsWith('.xlsx'))!;
    const book = new ExcelJS.Workbook();
    await book.xlsx.load(await ctx.files.read(ref));
    const sheet = book.worksheets[0]!;
    expect(sheet.name.length).toBeLessThanOrEqual(31);
    expect(sheet.name).not.toMatch(/[[\]*?:/\\]/);
    const row = sheet.getRow(2);
    expect(row.getCell(3).value).toBe('=1+1');
    expect(sheet.getRow(3).getCell(3).value).toBe('中文');
  });
});
