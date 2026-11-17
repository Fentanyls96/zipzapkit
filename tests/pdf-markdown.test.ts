import { expect, it, vi } from 'vitest';
import { PDFDocument, StandardFonts } from '@cantoo/pdf-lib';
import { MemoryFileStore, StaticEntitlements } from '@repo/core/memory';
import type { EngineContext } from '@repo/core/contract';
import { engine } from '../packages/tools/pdf-kit/src/engine';
import { pagesToMarkdown, type TextPage } from '../packages/tools/pdf-kit/src/engine/markdown';
import { nodePages, pdfAssets } from './helpers/pdf-independent';

const run = (str: string, x: number, y: number, size = 10) => ({ str, x, y, size, width: str.length * size * 0.5 });
it('infers headings, paragraphs, lists and tables from positioned text, and drops page furniture', () => {
  const page = (n: number, runs: ReturnType<typeof run>[]): TextPage => ({ width: 600, height: 800, runs: [run('Acme Annual Report', 50, 780, 8), ...runs, run(String(n), 300, 20, 8)] });
  const text = pagesToMarkdown([
    page(1, [run('Annual Report', 50, 700, 24), run('Overview', 50, 660, 14), run('Revenue grew in every re-', 50, 640), run('gion during the year. Costs', 50, 628), run('were flat.', 50, 616),
      run('A second paragraph starts here.', 50, 590), run('• First point', 60, 570), run('• Second *point*', 60, 558), run('1. Step one', 60, 540), run('2. Step two', 60, 528)]),
    page(2, [run('Results', 50, 700, 14), run('Region', 50, 670), run('Sales', 250, 670), run('Change', 400, 670), run('North', 50, 656), run('120', 250, 656), run('+4%', 400, 656), run('South', 50, 642), run('98', 250, 642), run('-2%', 400, 642), run('Closing remarks follow the table.', 50, 600)]),
    page(3, [run('Notes', 50, 700, 14), run('Nothing further.', 50, 670)]),
  ]);
  expect(text).toBe('# Annual Report\n\n## Overview\n\nRevenue grew in every region during the year. Costs were flat.\n\nA second paragraph starts here.\n\n- First point\n- Second \\*point\\*\n\n1. Step one\n2. Step two\n\n## Results\n\n| Region | Sales | Change |\n| --- | --- | --- |\n| North | 120 | +4% |\n| South | 98 | -2% |\n\nClosing remarks follow the table.\n\n## Notes\n\nNothing further.\n');
});
it('joins words split into several runs and keeps two aligned lines as text, not a table', () => {
  const text = pagesToMarkdown([{ width: 600, height: 800, runs: [run('Hel', 50, 700), { ...run('lo', 65, 700), x: 65 }, run('world', 80, 700), run('Name', 50, 680), run('Value', 300, 680), run('Ada', 50, 668), run('7', 300, 668)] }]);
  expect(text).toContain('Hello world'); expect(text).not.toContain('| --- |');
});
it('converts a real PDF written by an independent library through the engine', async () => {
  const doc = await PDFDocument.create(), font = await doc.embedFont(StandardFonts.Helvetica), bold = await doc.embedFont(StandardFonts.HelveticaBold), page = doc.addPage([612, 792]);
  page.drawText('Field Guide', { x: 72, y: 700, size: 26, font: bold }); page.drawText('Getting started', { x: 72, y: 660, size: 15, font: bold });
  page.drawText('Pack light and check the weather before you', { x: 72, y: 636, size: 11, font }); page.drawText('leave the trailhead.', { x: 72, y: 622, size: 11, font });
  [['Item', 'Weight', 'Notes'], ['Tent', '1.2 kg', 'two person'], ['Stove', '0.3 kg', 'gas']].forEach((row, r) => row.forEach((value, c) => page.drawText(value, { x: 72 + c * 160, y: 580 - r * 16, size: 11, font })));
  const ctx = { files: new MemoryFileStore(), assets: pdfAssets, pages: nodePages, entitlements: new StaticEntitlements(), capabilities: { tier: 'minimal', supported: [], hardwareConcurrency: 1 }, signal: { aborted: false }, report: vi.fn() } as unknown as EngineContext;
  const ref = await ctx.files.write(await doc.save(), { name: 'Field Guide.pdf', type: 'application/pdf' });
  const result = await engine.operations.text!({ inputs: [ref], params: { mode: 'text', textFormat: 'md' } }, ctx), text = new TextDecoder().decode(await ctx.files.read(result.outputs[0]!));
  expect(result.outputs[0]).toMatchObject({ name: 'Field Guide.md', type: 'text/markdown' });
  expect(text).toBe('# Field Guide\n\n## Getting started\n\nPack light and check the weather before you leave the trailhead.\n\n| Item | Weight | Notes |\n| --- | --- | --- |\n| Tent | 1.2 kg | two person |\n| Stove | 0.3 kg | gas |\n');
  const plain = await engine.operations.text!({ inputs: [ref], params: { mode: 'text' } }, ctx); expect(plain.outputs[0]).toMatchObject({ type: 'text/plain' });
  await expect(engine.operations.text!({ inputs: [ref], params: { mode: 'text', textFormat: 'docx' } }, ctx)).rejects.toMatchObject({ code: 'invalid-options' });
});
it('builds a table when numbers are right aligned under their headings and some cells are empty', () => {
  const right = (str: string, edge: number, y: number) => ({ str, x: edge - str.length * 5, y, size: 10, width: str.length * 5 });
  const text = pagesToMarkdown([{ width: 600, height: 800, runs: [
    run('Date', 50, 700), run('Description', 110, 700), right('Withdrawals', 380, 700), right('Deposits', 460, 700), right('Balance', 550, 700),
    run('Opening balance', 110, 686), right('1,827.35', 550, 686),
    run('01/02', 50, 672), run('Cedar market', 110, 672), right('98.02', 380, 672), right('1,729.33', 550, 672),
    run('01/03', 50, 658), run('Salary deposit', 110, 658), right('311.53', 460, 658), right('2,040.86', 550, 658),
    run('A sentence after the table ends here.', 50, 620),
  ] }]);
  expect(text).toBe('| Date | Description | Withdrawals | Deposits | Balance |\n| --- | --- | --- | --- | --- |\n|  | Opening balance |  |  | 1,827.35 |\n| 01/02 | Cedar market | 98.02 |  | 1,729.33 |\n| 01/03 | Salary deposit |  | 311.53 | 2,040.86 |\n\nA sentence after the table ends here.\n');
});
it('drops a running head repeated on both pages of a two-page file, and keeps a line that differs', () => {
  const page = (n: number, body: string, top: string): TextPage => ({ width: 600, height: 800, runs: [run(top, 50, 780, 8), run(body, 50, 600), run(`Page ${n} of 2`, 280, 20, 8)] });
  expect(pagesToMarkdown([page(1, 'First page body.', 'Harbour Survey 2026'), page(2, 'Second page body.', 'Harbour Survey 2026')])).toBe('First page body.\n\nSecond page body.\n');
  expect(pagesToMarkdown([page(1, 'First page body.', 'Chapter one'), page(2, 'Second page body.', 'Chapter two')])).toContain('Chapter one');
});
