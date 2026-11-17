// Inspect downloaded files with independent readers, never the tool engines.
import assert from 'node:assert/strict';
import sharp from 'sharp';
import { getDocument, OPS } from 'pdfjs-dist/legacy/build/pdf.mjs';
import { createCanvas } from '@napi-rs/canvas';
import { unzipSync } from 'fflate';
import Papa from 'papaparse';

export function signature(bytes, text) {
  assert.equal(Buffer.from(bytes).subarray(0, text.length).toString('latin1'), text);
}

export function archive(download) {
  signature(download.bytes, 'PK\x03\x04');
  return Object.fromEntries(Object.entries(unzipSync(new Uint8Array(download.bytes))).map(([name, bytes]) => [name, Buffer.from(bytes)]));
}

export function csvRows(bytes) {
  const result = Papa.parse(Buffer.from(bytes).toString('utf8').replace(/^\uFEFF/, ''), { skipEmptyLines: true });
  assert.deepEqual(result.errors, [], 'download is valid CSV');
  return result.data;
}

export async function pixels(bytes, format, width, height) {
  const magic = { png: '\x89PNG\r\n\x1a\n', jpeg: '\xff\xd8\xff', webp: 'RIFF' };
  signature(bytes, magic[format]);
  if (format === 'webp') assert.equal(Buffer.from(bytes).subarray(8, 12).toString(), 'WEBP');
  const metadata = await sharp(bytes).metadata();
  assert.equal(metadata.format, format);
  assert.equal(metadata.width, width);
  assert.equal(metadata.height, height);
  return sharp(bytes).toColourspace('srgb').ensureAlpha().raw().toBuffer();
}

export function near(actual, expected, tolerance = 5) {
  assert.equal(actual.length, expected.length);
  actual.forEach((value, index) => assert.ok(Math.abs(value - expected[index]) <= tolerance, `channel ${index}: ${value}, expected ${expected[index]} ± ${tolerance}`));
}

export async function readPdf(bytes, inspect, password) {
  signature(bytes, '%PDF-');
  const task = getDocument({ data: Uint8Array.from(bytes), verbosity: 0, password,
    standardFontDataUrl: new URL('../node_modules/pdfjs-dist/standard_fonts/', import.meta.url).pathname });
  try { return await inspect(await task.promise); }
  finally { await task.destroy(); }
}

export async function pdfPages(bytes, expected, rotations) {
  return readPdf(bytes, async document => {
    assert.equal(document.numPages, expected.length);
    for (let index = 0; index < expected.length; index++) {
      const page = await document.getPage(index + 1);
      const text = (await page.getTextContent()).items.filter(item => 'str' in item).map(item => item.str).join(' ').replace(/\s+/g, ' ').trim();
      assert.equal(text, expected[index], `page ${index + 1} text/order`);
      if (rotations) assert.equal(page.rotate, rotations[index]);
      page.cleanup();
    }
  });
}

export async function renderedPage(page, scale = 1) {
  const viewport = page.getViewport({ scale });
  const canvas = createCanvas(Math.ceil(viewport.width), Math.ceil(viewport.height));
  const context = canvas.getContext('2d');
  await page.render({ canvas: null, canvasContext: context, viewport, background: '#ffffff' }).promise;
  return { width: canvas.width, height: canvas.height, data: context.getImageData(0, 0, canvas.width, canvas.height).data };
}

export async function hasPicture(page) {
  const operations = await page.getOperatorList();
  assert.ok(operations.fnArray.some(op => [OPS.paintImageXObject, OPS.paintInlineImageXObject, OPS.paintImageXObjectRepeat].includes(op)), 'page paints an embedded picture');
}

// Base kit pages deliberately ask the user which action to take.
export async function pickAction(page, name) {
  const picker = page.locator('[data-action-picker]');
  await picker.waitFor({ state: 'visible' });
  const choice = picker.getByRole('button', { name, exact: true });
  if (!await choice.isVisible()) await picker.locator('button[aria-expanded=false]').click();
  await choice.click();
}
