import type { ImageCodec, RasterImage } from '@repo/core/contract';
import { composite, region, rgb, type Size } from './rgba.js';

export interface MarkOptions {
  markText: string;
  markPosition: string;
  markSize: number;
  markOpacity: number;
  markColor: string;
  markOutline: boolean;
  markAngle: string;
  markSpacing: string;
}

export async function textMask(codec: ImageCodec, options: MarkOptions) {
  const escaped = options.markText.replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&apos;' })[char]!)
    .replace(/href|url\(/gi, token => `&#${token.charCodeAt(0)};${token.slice(1)}`);
  const width = 96 * Array.from(options.markText).length + 32;
  const [red, green, blue] = rgb(options.markColor);
  const outline = red * 0.2126 + green * 0.7152 + blue * 0.0722 >= 128 ? '#000000' : '#ffffff';
  const stroke = options.markOutline ? ` stroke="${outline}" stroke-width="4" stroke-linejoin="round" paint-order="stroke"` : '';
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="100"><text x="16" y="74" xml:space="preserve" font-size="64" font-family="system-ui,-apple-system,'Segoe UI','PingFang SC','Hiragino Sans GB','Microsoft YaHei','Noto Sans CJK SC',sans-serif" fill="${options.markColor}"${stroke}>${escaped}</text></svg>`;
  const mask = await codec.decode(new TextEncoder().encode(svg), 'image/svg+xml');
  let left = mask.width, top = mask.height, right = 0, bottom = 0;
  for (let y = 0; y < mask.height; y++) {
    for (let x = 0; x < mask.width; x++) {
      if (!mask.data[(y * mask.width + x) * 4 + 3]) continue;
      left = Math.min(left, x);
      right = Math.max(right, x + 1);
      top = Math.min(top, y);
      bottom = Math.max(bottom, y + 1);
    }
  }
  if (right <= left || bottom <= top) throw { code: 'invalid-options' };
  return region(mask, left, top, right - left, bottom - top);
}

function repeats(length: number, margin: number, mark: number, gap: number, rasterLength: number) {
  const count = Math.min(rasterLength, Math.max(1, Math.floor((length - 2 * margin + gap) / (mark + gap))));
  const step = count > 1 ? (length - 2 * margin - mark) / (count - 1) : 0;
  const first = count > 1 ? margin : (length - mark) / 2;
  return { count, step, first };
}

function* starts(layout: { count: number; step: number; first: number }, scale: number, mark: number, extent: number) {
  let previous = -1;
  for (let index = 0; index < layout.count; index++) {
    const next = Math.max(0, Math.min(extent - mark, Math.round((layout.first + index * layout.step) * scale)));
    if (next !== previous) yield next;
    previous = next;
  }
}

export async function watermark(image: RasterImage, original: Size, mask: RasterImage, codec: ImageCodec, options: MarkOptions) {
  const tiled = options.markPosition === 'tiled';
  const angle = tiled ? Number(options.markAngle) * Math.PI / 180 : 0;
  const cos = Math.cos(angle), sin = Math.sin(angle);
  const rotatedWidth = mask.width * cos + mask.height * Math.abs(sin);
  const rotatedHeight = mask.width * Math.abs(sin) + mask.height * cos;

  // Lay out marks in source coordinates so preview rounding cannot shift the pattern.
  const shorter = Math.min(original.width, original.height);
  const margin = Math.floor(shorter * 0.03);
  const size = Math.min(shorter * options.markSize / 100 / mask.height,
    (original.width - 2 * margin) / rotatedWidth, (original.height - 2 * margin) / rotatedHeight);
  const width = Math.max(1, rotatedWidth * size), height = Math.max(1, rotatedHeight * size);
  const gap = shorter * (options.markSpacing === 'sparse' ? 0.18 : options.markSpacing === 'dense' ? 0.035 : 0.09);
  const position = options.markPosition;
  const xs = tiled ? repeats(original.width, margin, width, gap, image.width)
    : { count: 1, step: 0, first: position.includes('left') ? margin : position.includes('right') ? original.width - margin - width : (original.width - width) / 2 };
  const ys = tiled ? repeats(original.height, margin, height, gap, image.height)
    : { count: 1, step: 0, first: position.includes('top') ? margin : position.includes('bottom') ? original.height - margin - height : (original.height - height) / 2 };

  const scaleX = image.width / original.width, scaleY = image.height / original.height;
  const markWidth = Math.max(1, Math.round(width * scaleX)), markHeight = Math.max(1, Math.round(height * scaleY));
  // Prefilter shrinking glyphs before sampling their rotation.
  const resolution = Math.min(1, size * Math.max(scaleX, scaleY));
  const glyphSize = { width: Math.max(1, Math.round(mask.width * resolution)), height: Math.max(1, Math.round(mask.height * resolution)) };
  const glyph = glyphSize.width === mask.width && glyphSize.height === mask.height ? mask : await codec.resize(mask, glyphSize);
  for (const y of starts(ys, scaleY, markHeight, image.height)) {
    for (const x of starts(xs, scaleX, markWidth, image.width)) {
      for (let row = 0; row < markHeight; row++) {
        const dy = ((row + 0.5) / markHeight - 0.5) * rotatedHeight;
        for (let column = 0; column < markWidth; column++) {
          const dx = ((column + 0.5) / markWidth - 0.5) * rotatedWidth;
          const sourceX = Math.floor((0.5 + (dx * cos + dy * sin) / mask.width) * glyph.width);
          const sourceY = Math.floor((0.5 + (-dx * sin + dy * cos) / mask.height) * glyph.height);
          if (sourceX >= 0 && sourceY >= 0 && sourceX < glyph.width && sourceY < glyph.height) {
            composite(image, ((y + row) * image.width + x + column) * 4, glyph, (sourceY * glyph.width + sourceX) * 4, options.markOpacity);
          }
        }
      }
    }
  }
  return image;
}
