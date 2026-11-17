import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { readFile, readdir } from 'node:fs/promises';
import ExcelJS from 'exceljs';
import { evaluationFixtures } from '../scripts/fixtures.js';
import { context } from '../scripts/support.js';
import { engine } from '../src/engine/index.js';
import { manifest } from '../src/manifest.js';
import { TABLE_TYPE } from '../src/engine/statement/types.js';

beforeEach(() => vi.stubGlobal('fetch', vi.fn(() => { throw new Error('Processing must stay offline'); })));
afterEach(() => { expect(fetch).not.toHaveBeenCalled(); vi.unstubAllGlobals(); });

// Discover public PDFs independently of the oracle list: adding a fixture must
// also add truth. The ignored real/ directory holds private local statements,
// not reviewed fixtures (see the package README), and must stay out of this gate.
const root = new URL('../fixtures/', import.meta.url);
const fixtures = await evaluationFixtures();
const sampleTruth = fixtures.find(fixture => fixture.id === 'separate')!.expected;
fixtures.push({ id: 'sample', pdf: new URL('statement.pdf', root), expected: sampleTruth });
async function discoverPublicPdfs(directory: URL): Promise<string[]> {
  const entries = await readdir(directory, { withFileTypes: true });
  const files = await Promise.all(entries.map(entry => {
    const url = new URL(entry.name + (entry.isDirectory() ? '/' : ''), directory);
    if (entry.isDirectory()) return url.href === new URL('real/', root).href ? [] : discoverPublicPdfs(url);
    return entry.name.endsWith('.pdf') ? [url.href] : [];
  }));
  return files.flat();
}
const discovered = (await discoverPublicPdfs(root)).sort();
const covered = fixtures.map(fixture => fixture.pdf.href).sort();
it('covers every fixture PDF, including the sample', () => {
  expect(covered).toEqual(discovered);
});
fixtures.push({ id: 'public-sample', pdf: new URL('../../../../apps/web/public/samples/statement.pdf', import.meta.url), expected: sampleTruth });

/** Read quoted fields, doubled quotes and embedded newlines without splitting rows. */
function csvRecords(text: string): string[][] {
  const records: string[][] = [];
  let record: string[] = [], value = '', quoted = false;
  for (let i = 0; i < text.length; i++) {
    const char = text[i]!;
    if (char === '"') {
      if (quoted && text[i + 1] === '"') { value += '"'; i++; }
      else quoted = !quoted;
    } else if (!quoted && (char === ',' || char === '\r' || char === '\n')) {
      record.push(value); value = '';
      if (char !== ',') {
        records.push(record); record = [];
        if (char === '\r' && text[i + 1] === '\n') i++;
      }
    } else value += char;
  }
  expect(quoted).toBe(false);
  expect(value).toBe(''); expect(record).toEqual([]);
  return records;
}

for (const { id, pdf, expected } of fixtures) describe(`public operations: ${id}`, () => {
  for (const paid of [false, true]) it(paid ? 'paid parse → CSV and XLSX' : 'free parse → CSV and XLSX', async () => {
    const ctx = context(paid ? ['export-all-pages', 'redact'] : []);
    const input = await ctx.files.write(new Uint8Array(await readFile(pdf)), { type: 'application/pdf', name: 'fixture.pdf' });
    const parse = engine.operations.parse!({ inputs: [input], params: { dateOrder: 'auto' } }, ctx);
    if (expected.error) {
      // Image-only and table-free PDFs intentionally cannot produce an export.
      await expect(parse).rejects.toEqual({ code: expected.error });
      return;
    }
    const parsed = await parse;
    expect(parsed.outputs).toHaveLength(1);
    const table = parsed.outputs[0]!;
    expect(table.type).toBe(TABLE_TYPE);
    expect(parsed.summary).toMatchObject({ rowCount: expected.rows.length, checkStatus: expected.checkStatus });
    const rows = expected.rows.filter(row => paid || row.page <= manifest.freeLimits.exportPages!);
    const fields = ['date', ...(expected.rows.some(row => row.secondaryDateRaw !== undefined) ? ['secondaryDate'] : []),
      ...(expected.rows.some(row => row.reference !== undefined) ? ['reference'] : []), 'description', 'debit', 'credit', 'balance', 'page', 'check'] as (keyof typeof rows[number])[];
    const headers = fields.map(field => manifest.content.en.ui[`export${field[0]!.toUpperCase()}${field.slice(1)}`]);
    for (const format of ['csv', 'xlsx']) {
      if (!paid) await expect(engine.operations.export!({ inputs: [table], params: { format, redact: true } }, ctx)).rejects.toEqual({ code: 'feature-required', detail: { feature: 'redact' } });
      // Validate ordinary output against independent truth for both entitlement
      // states, then also exercise the paid redaction path on every parsed table.
      for (const redact of paid ? [false, true] : [false]) {
        const result = await engine.operations.export!({ inputs: [table], params: { format, redact } }, ctx);
        expect(result.summary).toEqual({ exportedRows: rows.length, totalRows: expected.rows.length, truncated: rows.length < expected.rows.length });
        expect(result.outputs).toHaveLength(1);
        const output = result.outputs[0]!, bytes = await ctx.files.read(output);
        expect(output.bytes).toBe(bytes.byteLength);
        expect(output.name).toBe(`statement.${format}`);
        if (format === 'csv') {
          expect(output.type).toBe('text/csv');
          const records = csvRecords(new TextDecoder().decode(bytes));
          expect(records[0]).toEqual(headers);
          expect(records).toHaveLength(rows.length + 1);
          rows.forEach((row, index) => fields.forEach((field, column) => {
            if (redact && (field === 'description' || field === 'reference')) return;
            const value = row[field];
            const text = value == null ? '' : ['debit', 'credit', 'balance'].includes(field) ? (Number(value) / 100).toFixed(2) : String(value);
            expect(records[index + 1]![column], `${field} row ${index + 1}`).toBe(field === 'description' || field === 'reference' ? (/^[=+\-@\t\r]/.test(text) ? "'" + text : text) : text);
          }));
        } else {
          expect(output.type).toBe('application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
          const workbook = new ExcelJS.Workbook();
          await workbook.xlsx.load(Buffer.from(bytes) as never);
          const sheet = workbook.worksheets[0]!;
          expect(sheet.rowCount).toBe(rows.length + 1);
          expect(sheet.getRow(1).values).toEqual([undefined, ...headers]);
          rows.forEach((row, index) => fields.forEach((field, column) => {
            const cell = sheet.getCell(index + 2, column + 1);
            if (redact && (field === 'description' || field === 'reference')) { expect(cell.type).toBe(ExcelJS.ValueType.String); return; }
            const value = row[field];
            const expectedValue = value == null || value === '' ? null : field === 'date' || field === 'secondaryDate' ? new Date(`${value}T00:00:00Z`) : ['debit', 'credit', 'balance'].includes(field) ? Number(value) / 100 : value;
            expect(cell.value, `${field} row ${index + 1}`).toEqual(expectedValue);
            if (field === 'reference') expect(cell.type).toBe(ExcelJS.ValueType.String);
          }));
        }
      }
    }
  });
});
