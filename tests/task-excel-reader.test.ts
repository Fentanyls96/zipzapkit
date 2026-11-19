// Planner's acceptance test: the spreadsheet tools read .xlsx without ExcelJS and give exactly the reviewed output.
import { describe, expect, it } from 'vitest';
import { readFileSync, readdirSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { unzipSync } from 'fflate';
import { engine } from '../packages/tools/sheet-kit/src/engine/index';
import { manifest } from '../packages/tools/sheet-kit/src/manifest';
import { MemoryFileStore, RejectingAssetLoader, StaticEntitlements } from '../packages/core/src/platform/memory';
import type { EngineContext } from '../packages/core/src/contract';

const root = 'packages/tools/sheet-kit/fixtures';
const XLSX = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
const corpus: [string, string][] = [['real-exports/libreoffice-mixed.xlsx', 'real-exports/expected/libreoffice-mixed'], ['sheets.xlsx', 'real-exports/expected/exceljs-sheets']];
function ctx(): EngineContext {
  return { files: new MemoryFileStore(), assets: new RejectingAssetLoader(), entitlements: new StaticEntitlements(), capabilities: { supported: [], tier: 'minimal', hardwareConcurrency: 1 }, signal: { aborted: false }, report() {} } as unknown as EngineContext;
}
async function convert(file: string) {
  const c = ctx();
  const ref = await c.files.write(new Uint8Array(readFileSync(join(root, file))), { type: XLSX, name: 'book.xlsx' });
  const result = await engine.operations['xlsx-csv']!({ inputs: [ref], params: { mode: 'xlsx-csv', sheets: '' } }, c);
  const files: Record<string, string> = {};
  for (const out of result.outputs) {
    const bytes = await c.files.read(out);
    if (out.name.endsWith('.zip')) for (const [name, data] of Object.entries(unzipSync(bytes))) files[name] = new TextDecoder().decode(data);
    else files[out.name] = new TextDecoder().decode(bytes);
  }
  return files;
}

describe('reader parity with the reviewed corpus', () => {
  const allowed = existsSync(join(root, 'real-exports/allowed-differences.json')) ? JSON.parse(readFileSync(join(root, 'real-exports/allowed-differences.json'), 'utf8')) as { file: string; reason: string }[] : [];
  it('no difference is allowed without a reason', () => { for (const item of allowed) expect(item.reason?.length, item.file).toBeGreaterThan(20); });
  it.each(corpus)('%s', async (file, expectedDir) => {
    const actual = await convert(file);
    for (const name of readdirSync(join(root, expectedDir))) {
      if (allowed.some(item => item.file === `${expectedDir}/${name}`)) continue;
      expect(actual[name], `${file} → ${name}`).toBe(readFileSync(join(root, expectedDir, name), 'utf8'));
    }
  });
});

describe('no ExcelJS at runtime', () => {
  it('sheet-kit engine does not import ExcelJS and the manifest no longer lists it', () => {
    const walk = (dir: string): string[] => readdirSync(dir, { withFileTypes: true }).flatMap(e => e.isDirectory() ? walk(join(dir, e.name)) : /\.(ts|tsx)$/.test(e.name) && !e.name.endsWith('.d.ts') ? [join(dir, e.name)] : []);
    for (const file of [...walk('packages/tools/sheet-kit/src'), 'apps/web/src/workers/sheets.ts']) expect(readFileSync(file, 'utf8'), file).not.toMatch(/['"]exceljs(\/[^'"]*)?['"]/);
    expect(manifest.dependencies.map(d => d.name)).not.toContain('exceljs');
  });
});

describe('hostile workbooks', () => {
  it('a zip bomb entry is refused, not expanded', async () => {
    const c = ctx();
    const { zipSync } = await import('fflate');
    const huge = new Uint8Array(300 * 1024 * 1024); // compresses to a few hundred KB
    const bomb = zipSync({ '[Content_Types].xml': new TextEncoder().encode('<Types/>'), 'xl/workbook.xml': new TextEncoder().encode('<workbook/>'), 'xl/worksheets/sheet1.xml': huge }, { level: 9 });
    const ref = await c.files.write(bomb, { type: XLSX, name: 'bomb.xlsx' });
    await expect(engine.operations['xlsx-csv']!({ inputs: [ref], params: { mode: 'xlsx-csv', sheets: '' } }, c)).rejects.toHaveProperty('code');
  }, 60000);
  it('XML entities are never resolved', async () => {
    const c = ctx();
    const { zipSync } = await import('fflate');
    const enc = (s: string) => new TextEncoder().encode(s);
    const book = zipSync({
      '[Content_Types].xml': enc('<?xml version="1.0"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/></Types>'),
      '_rels/.rels': enc('<?xml version="1.0"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>'),
      'xl/workbook.xml': enc('<?xml version="1.0"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="A" sheetId="1" r:id="rId1"/></sheets></workbook>'),
      'xl/_rels/workbook.xml.rels': enc('<?xml version="1.0"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/></Relationships>'),
      'xl/worksheets/sheet1.xml': enc('<?xml version="1.0"?><!DOCTYPE x [<!ENTITY a "AAAAAAAAAA"><!ENTITY b "&a;&a;&a;&a;&a;&a;&a;&a;&a;&a;">]><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetData><row r="1"><c r="A1" t="inlineStr"><is><t>&b;</t></is></c></row></sheetData></worksheet>'),
    });
    const ref = await c.files.write(book, { type: XLSX, name: 'entities.xlsx' });
    let text = '';
    try {
      const result = await engine.operations['xlsx-csv']!({ inputs: [ref], params: { mode: 'xlsx-csv', sheets: '' } }, c);
      text = new TextDecoder().decode(await c.files.read(result.outputs[0]!));
    } catch (error) { expect(error).toHaveProperty('code'); }
    expect(text).not.toContain('AAAAAAAAAA');
  });
});
