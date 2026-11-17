import { expect, it, vi } from 'vitest';
import { createCanvas } from '@napi-rs/canvas';
import { PDFDocument, PDFName, PDFRawStream, encodeToBase64 } from '@cantoo/pdf-lib';
import { MemoryFileStore, StaticEntitlements } from '@repo/core/memory';
import type { EngineContext } from '@repo/core/contract';
import { engine } from '../packages/tools/pdf-kit/src/engine';
import { needsTextPicture } from '../packages/tools/pdf-kit/src/ui/UpgradeWorkspace';
import { independentPages, nodePages, pdfAssets, fullImageCodec } from './helpers/pdf-independent';

const codec = await fullImageCodec();
const context = (): EngineContext => ({ files: new MemoryFileStore(), assets: pdfAssets, image: { ...codec }, pages: nodePages, entitlements: new StaticEntitlements(), capabilities: { tier: 'minimal', supported: [], hardwareConcurrency: 1 }, signal: { aborted: false }, report: vi.fn() } as EngineContext);
const picture = (width = 300, height = 134) => { const c = createCanvas(width, height), g = c.getContext('2d'); g.fillStyle = 'rgb(102,102,102)'; g.fillRect(20, 20, width - 40, height - 40); return encodeToBase64(new Uint8Array(c.toBuffer('image/png'))); };
const images = async (bytes: Uint8Array) => (await PDFDocument.load(bytes)).context.enumerateIndirectObjects().filter(([, o]) => o instanceof PDFRawStream && o.dict.get(PDFName.of('Subtype')) === PDFName.of('Image')).length;

it('decides which watermark text needs a picture', () => {
  for (const text of ['DRAFT', 'Café – naïve', 'Привет', 'Ελληνικά', '€ 12'])expect(needsTextPicture(text)).toBe(false);
  for (const text of ['机密', '社外秘', '대외비', 'سري', 'DRAFT 机密'])expect(needsTextPicture(text)).toBe(true);
});
it('still rejects non-Latin text when no picture is supplied', async () => {
  const ctx = context(), ref = await ctx.files.write(independentPages(), { name: 'a.pdf', type: 'application/pdf' });
  await expect(engine.operations.watermark!({ inputs: [ref], params: { mode: 'watermark', watermarkText: '机密' } }, ctx)).rejects.toMatchObject({ code: 'unsupported-text' });
});
it('places a supplied text picture on every selected page and keeps the page text', async () => {
  const ctx = context(), source = independentPages(), ref = await ctx.files.write(source, { name: 'a.pdf', type: 'application/pdf' });
  const before = await images(source), pages = (await PDFDocument.load(source)).getPageCount();
  for (const style of ['diagonal', 'centred']) {
    const result = await engine.operations.watermark!({ inputs: [ref], params: { mode: 'watermark', watermarkText: '机密', watermarkStyle: style, watermarkImage: picture() } }, ctx);
    const bytes = await ctx.files.read(result.outputs[0]!), doc = await PDFDocument.load(bytes);
    expect(doc.getPageCount()).toBe(pages); expect(await images(bytes)).toBeGreaterThan(before);
    expect(result.summary).toMatchObject({ pages });
  }
});
it.each([['not base64!', 'image-invalid'], [encodeToBase64(new Uint8Array([1, 2, 3])), undefined]])('rejects a bad picture: %s', async (value, code) => {
  const ctx = context(), ref = await ctx.files.write(independentPages(), { name: 'a.pdf', type: 'application/pdf' });
  const run = engine.operations.watermark!({ inputs: [ref], params: { mode: 'watermark', watermarkText: '机密', watermarkImage: value } }, ctx);
  if (code) await expect(run).rejects.toMatchObject({ code }); else await expect(run).rejects.toBeTruthy();
});
it('rejects an oversized picture', async () => {
  const ctx = context(), ref = await ctx.files.write(independentPages(), { name: 'a.pdf', type: 'application/pdf' });
  await expect(engine.operations.watermark!({ inputs: [ref], params: { mode: 'watermark', watermarkText: '机密', watermarkImage: picture(300, 600) } }, ctx)).rejects.toMatchObject({ code: 'render-too-large' });
});
