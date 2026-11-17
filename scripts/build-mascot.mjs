import { mkdir, readFile, writeFile, rm, readdir } from 'node:fs/promises';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';
import { Resvg } from '@resvg/resvg-js';
import { pawsForHead } from '../apps/web/src/scene-geometry.ts';
import { sceneArt } from '../apps/web/src/brand/scene-art.ts';
import { site } from '../apps/web/src/site.config.ts';

const root = fileURLToPath(new URL('../', import.meta.url));
const assets = resolve(root, 'apps/web/public/assets');

/** Four-connected paper only: enclosed whites are never candidates for removal.
 * Tolerates warm paper and JPEG ringing without crossing the ink outline. */
export function removeBorderPaper(rgb, width, height) {
  const count = width * height, background = new Uint8Array(count);
  const queue = new Uint32Array(count);
  let head = 0, tail = 0;
  function visit(pixel) {
    if (background[pixel]) return;
    const offset = pixel * 3;
    const r = rgb[offset], g = rgb[offset + 1], b = rgb[offset + 2];
    if (Math.min(r, g, b) < 232 || Math.max(r, g, b) - Math.min(r, g, b) > 24) return;
    background[pixel] = 1;
    queue[tail++] = pixel;
  }
  for (let x = 0; x < width; x++) { visit(x); visit((height - 1) * width + x); }
  for (let y = 0; y < height; y++) { visit(y * width); visit(y * width + width - 1); }
  while (head < tail) {
    const pixel = queue[head++], x = pixel % width;
    if (x) visit(pixel - 1);
    if (x < width - 1) visit(pixel + 1);
    if (pixel >= width) visit(pixel - width);
    if (pixel < count - width) visit(pixel + width);
  }
  const rgba = Buffer.alloc(count * 4);
  let left = width, top = height, right = 0, bottom = 0;
  for (let pixel = 0; pixel < count; pixel++) {
    if (background[pixel]) continue;
    const x = pixel % width, y = Math.floor(pixel / width);
    left = Math.min(left, x); right = Math.max(right, x);
    top = Math.min(top, y); bottom = Math.max(bottom, y);
    // Remove the paper matte at the outermost retained sample. Pull colour
    // from the darkest immediate interior neighbour, leaving enclosed fur alone.
    const neighbours = [x ? pixel - 1 : pixel, x < width - 1 ? pixel + 1 : pixel,
      y ? pixel - width : pixel, y < height - 1 ? pixel + width : pixel];
    let colour = pixel;
    if (neighbours.some(next => background[next])) {
      for (const next of neighbours) {
        if (!background[next] && rgb[next * 3] + rgb[next * 3 + 1] + rgb[next * 3 + 2]
          < rgb[colour * 3] + rgb[colour * 3 + 1] + rgb[colour * 3 + 2]) colour = next;
      }
    }
    rgba[pixel * 4] = rgb[colour * 3];
    rgba[pixel * 4 + 1] = rgb[colour * 3 + 1];
    rgba[pixel * 4 + 2] = rgb[colour * 3 + 2];
    rgba[pixel * 4 + 3] = 255;
  }
  if (left > right || top > bottom) throw new Error('No drawing found in mascot source');
  const margin = 24;
  left = Math.max(0, left - margin); top = Math.max(0, top - margin);
  right = Math.min(width - 1, right + margin); bottom = Math.min(height - 1, bottom + margin);
  return { rgba, crop: { left, top, width: right - left + 1, height: bottom - top + 1 } };
}

async function feather(image) {
  const { data, info } = await image.raw().toBuffer({ resolveWithObject: true });
  const alpha = await sharp(data, { raw: info }).extractChannel(3).blur(0.5).raw().toBuffer();
  // Blur the silhouette about one output pixel; full interior opacity survives.
  for (let pixel = 0; pixel < alpha.length; pixel++) data[pixel * 4 + 3] = alpha[pixel];
  return sharp(data, { raw: info });
}

// Source coordinates deliberately isolate ears-to-chin and each paw. The masks
// cut through the existing ink at the three chest joins, never through white fur.
// Keep 24 source pixels around the silhouette, including below the chin.
export const partRegions = {
  'kitten-head': { crop: { left: 113, top: 169, width: 760, height: 640 }, widths: [280, 560], phoneWidths: [140, 280],
    mask: 'M100 150 H900 V650 H750 L725 692 L700 718 L675 736 L650 748 L635 754 L620 761 L600 766 L575 772 L550 778 L525 783 L495 785 L475 785 L450 781 L425 775 L400 769 L375 762 L360 757 L350 754 L340 750 L320 741 L300 729 L280 712 L260 690 H100 Z' },
  'paw-left': { crop: { left: 238, top: 749, width: 210, height: 200 }, widths: [76, 152], phoneWidths: [40, 80],
    mask: 'M238 749 H337 L350 774 C381 780 402 810 415 841 L424 855 V949 H238 Z' },
  'paw-right': { crop: { left: 542, top: 749, width: 210, height: 200 }, widths: [76, 152], phoneWidths: [40, 80],
    mask: 'M653 749 H752 V949 H542 V880 H565 L565 858 L568 848 L571 836 C588 810 609 780 640 774 Z' },
};

// 9×9 means in the owner's 2000×1116 final artwork; no invented palette.
export const artSamples = {
  kraft: [1330, 760], 'kraft-light': [1190, 730], 'kraft-shade': [1450, 450],
  'kraft-flap': [1165, 475], 'kraft-deep': [1750, 875], 'ink-art': [495, 347],
  'vault-art': [1470, 730], 'vault-light-art': [1450, 632],
  'vault-shade-art': [1540, 760], 'shadow-art': [1680, 913], 'blush-art': [200, 340],
};
export function sampleArt(rgb, width) {
  return Object.fromEntries(Object.entries(artSamples).map(([name, [x, y]]) => {
    const hex = [0, 1, 2].map(channel => {
      let sum = 0;
      for (let dy = -4; dy <= 4; dy++) for (let dx = -4; dx <= 4; dx++) sum += rgb[((y + dy) * width + x + dx) * 3 + channel];
      return Math.round(sum / 81).toString(16).padStart(2, '0');
    }).join('').toUpperCase();
    return [name, `#${hex}`];
  }));
}

/** Owner request (brief v4): the kitten carries no bolt. Paint the bolt and its ink outline with the surrounding fur colour. */
export async function removeForeheadBolt(input) {
  const { data, info } = await sharp(input).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  const { width, height } = info, at = (x, y) => (y * width + x) * 4;
  const yellow = new Uint8Array(width * height);
  for (let y = 0; y < height * 0.62; y++) for (let x = Math.floor(width * 0.3); x < width * 0.7; x++) {
    const i = at(x, y); if (data[i + 3] > 200 && data[i] > 200 && data[i + 1] > 150 && data[i + 2] < 160 && data[i] - data[i + 2] > 70 && data[i + 1] - data[i + 2] > 40) yellow[y * width + x] = 1;
  }
  const reach = Math.round(width * 0.03), mask = new Uint8Array(width * height);
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) if (yellow[y * width + x])
    for (let dy = -reach; dy <= reach * 2.4; dy++) for (let dx = -reach; dx <= reach; dx++) if (dx * dx + (dy > 0 ? (dy / 2.4) ** 2 : dy * dy) <= reach * reach) {
      const nx = x + dx, ny = y + dy; if (nx >= 0 && ny >= 0 && nx < width && ny < height) mask[ny * width + nx] = 1;
    }
  // Keep the head's own outline: pixels close to the transparent outside stay unless they are bolt yellow.
  const edge = Math.round(width * 0.016);
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) if (mask[y * width + x] && !yellow[y * width + x]) {
    let near = false;
    for (let dy = -edge; dy <= edge && !near; dy += 2) for (let dx = -edge; dx <= edge; dx += 2) {
      const nx = x + dx, ny = y + dy; if (nx < 0 || ny < 0 || nx >= width || ny >= height || data[at(nx, ny) + 3] < 128) { near = true; break; }
    }
    if (near) mask[y * width + x] = 0;
  }
  // Fur colour: the brightest opaque pixels in a ring just outside the mask.
  const ring = [];
  for (let y = 2; y < height - 2; y++) for (let x = 2; x < width - 2; x++) if (!mask[y * width + x] && (mask[y * width + x + 2] || mask[y * width + x - 2] || mask[(y + 2) * width + x] || mask[(y - 2) * width + x])) {
    const i = at(x, y); if (data[i + 3] === 255 && data[i] + data[i + 1] + data[i + 2] > 690) ring.push([data[i], data[i + 1], data[i + 2]]);
  }
  if (!ring.length) throw new Error('Forehead bolt not found');
  // The most common ring colour, so the fill adds no new palette entry.
  const counts = new Map(); for (const p of ring) { const key = p.join(','); counts.set(key, (counts.get(key) ?? 0) + 1); }
  const fur = [...counts].sort((a, b) => b[1] - a[1])[0][0].split(',').map(Number);
  for (let p = 0; p < mask.length; p++) if (mask[p] && data[p * 4 + 3] > 0) { data[p * 4] = fur[0]; data[p * 4 + 1] = fur[1]; data[p * 4 + 2] = fur[2]; }
  return sharp(data, { raw: info }).png().toBuffer();
}

export async function extractParts() {
  const { data, info } = await sharp(resolve(root, 'docs/design/mascot-parts-source.jpg'))
    .rotate().toColourspace('srgb').removeAlpha().raw().toBuffer({ resolveWithObject: true });
  const { rgba } = removeBorderPaper(data, info.width, info.height);
  const parts = {};
  for (const [name, { crop, mask }] of Object.entries(partRegions)) {
    const silhouette = Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${info.width}" height="${info.height}"><path d="${mask}" fill="white"/></svg>`);
    // Complete the masking before cropping (sharp runs extract before composite).
    const isolated = await sharp(rgba, { raw: { width: info.width, height: info.height, channels: 4 } })
      .composite([{ input: silhouette, blend: 'dest-in' }]).png().toBuffer();
    parts[name] = await sharp(isolated).extract(crop).png().toBuffer();
  }
  parts['kitten-head'] = await removeForeheadBolt(parts['kitten-head']);
  return { parts, colours: sampleArt(data, info.width) };
}

const brandDir = resolve(root, 'apps/web/src/brand');
export async function encodeSize(input, width) {
  const image = await feather(sharp(input).resize({ width }));
  const [lossless, lossy, png, avif] = await Promise.all([
    image.clone().webp({ lossless: true, effort: 6 }).toBuffer(),
    image.clone().webp({ quality: 82, alphaQuality: 100, effort: 6 }).toBuffer(),
    image.clone().png({ palette: true, colours: 256, quality: 65, dither: 0, effort: 10, compressionLevel: 9 }).toBuffer(),
    image.clone().avif({ quality: 65, effort: 6, chromaSubsampling: '4:4:4' }).toBuffer(),
  ]);
  const webp = lossless.length < lossy.length ? lossless : lossy;
  const info = await sharp(png).metadata();
  return { width, height: info.height, webp, png, avif,
    candidates: { losslessWebp: lossless.length, webp82: lossy.length, palettePng: png.length, avif65: avif.length } };
}
async function exportSizes(name, input, widths, phoneWidths = []) {
  const encode = async width => {
    const encoded = await encodeSize(input, width);
    const urls = {};
    for (const format of ['webp', 'png', 'avif']) {
      urls[format] = `/assets/${name}-${width}.${format}`;
      await writeFile(resolve(root, `apps/web/public${urls[format]}`), encoded[format]);
    }
    const webpSrc = encoded.png.length < encoded.webp.length ? urls.png : urls.webp;
    const avifSrc = encoded.avif.length < Math.min(encoded.png.length, encoded.webp.length) ? urls.avif : webpSrc;
    return { width, height: encoded.height, ...urls, webpSrc, avifSrc, candidates: encoded.candidates };
  };
  // The alpha bounds make geometry ratios independent of transparent margins.
  const { data, info } = await sharp(input).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  let x0 = info.width, y0 = info.height, x1 = 0, y1 = 0;
  for (let y = 0; y < info.height; y++) for (let x = 0; x < info.width; x++) if (data[(y * info.width + x) * 4 + 3] > 127) {
    x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y);
  }
  const bounds = { x: x0 / info.width, y: y0 / info.height, width: (x1 - x0 + 1) / info.width, height: (y1 - y0 + 1) / info.height };
  const sizes = []; for (const width of widths) sizes.push(await encode(width));
  const phoneSizes = []; for (const width of phoneWidths) phoneSizes.push(await encode(width));
  await writeFile(resolve(brandDir, `${name}.json`), JSON.stringify({ sizes, phoneSizes, bounds }, null, 2) + '\n');
}

function resolveArt(svg, colours) {
  return svg.replace(/var\(--([\w-]+)\)/g, (_, name) => {
    const colour = name === 'paper' ? '#FFFFFF' : colours[name];
    if (!colour) throw new Error(`Missing art colour: ${name}`);
    return colour;
  });
}
async function composeMascot(parts, colours) {
  const g = { width: 640, height: 680, face: { x: 70, y: 400, width: 500, height: 220 }, lock: { x: 477, y: 464, width: 58, height: 72 } };
  const image = (name, x, y, width, height) => `<image href="data:image/png;base64,${parts[name].toString('base64')}" x="${x}" y="${y}" width="${width}" height="${height}"/>`;
  const paws = pawsForHead({ x: 120, y: 88, width: 400, height: 400 * 640 / 760 }, g.face.y);
  const art = ['shadow', 'inside'].map(layer => sceneArt(g, layer)).join('')
    + image('kitten-head', 120, 88, 400, 400 * 640 / 760)
    + ['flaps', 'front', 'rim'].map(layer => sceneArt(g, layer)).join('')
    + image('paw-left', paws.x, paws.y, paws.pawWidth, paws.height)
    + image('paw-right', paws.x + paws.width - paws.pawWidth, paws.y, paws.pawWidth, paws.height) + sceneArt(g, 'lock');
  const svg = resolveArt(`<svg xmlns="http://www.w3.org/2000/svg" width="640" height="680" viewBox="0 0 640 680">${art}</svg>`, colours);
  return new Resvg(svg).render().asPng();
}

async function buildMark() {
  // Brief v4: the logo is the bolt alone on an ink tile. The kitten lives only at the drop box.
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32" fill="none">
  <rect width="32" height="32" rx="9" fill="#0F172A"/>
  <path d="M17.5 6 9 17h5.5L13 26l10-12.5h-6z" fill="#FACC15"/>
</svg>\n`;
  await writeFile(resolve(brandDir, 'mascot-mark.svg'), svg);
}

export async function buildMascot() {
  const { parts, colours } = await extractParts();
  await mkdir(assets, { recursive: true });
  const tokensPath = resolve(root, 'apps/web/src/styles/tokens.css');
  let tokens = (await readFile(tokensPath, 'utf8')).replace(/\n  \/\* Sampled (?:kraft|artwork)[\s\S]*?(?=\n})/i, '');
  const sampled = Object.entries(colours).map(([name, hex]) => `  --${name}: ${hex};`).join('\n');
  tokens = tokens.replace(/\n}\s*$/, `\n  /* Sampled artwork from mascot-parts-source.jpg; 9×9 means, coordinates in scripts/build-mascot.mjs. */\n${sampled}\n}\n`);
  await writeFile(tokensPath, tokens);
  for (const [name, part] of Object.entries(parts)) await exportSizes(name, part, partRegions[name].widths, partRegions[name].phoneWidths);
  for (const [name, region] of Object.entries(partRegions)) {
    const kept = new Set([...region.widths, ...region.phoneWidths]);
    for (const file of await readdir(assets)) {
      const match = file.match(new RegExp(`^${name}-(\\d+)\\.(png|webp|avif)$`));
      if (match && !kept.has(Number(match[1]))) await rm(resolve(assets, file));
    }
  }
  const drawing = await composeMascot(parts, colours);
  await exportSizes('mascot', drawing, [256, 512, 768]);
  await buildMark();
  // Remove the retired build output. The owner's original remains in docs.
  await rm(resolve(assets, 'kraft-grain.png'), { force: true });

  process.env.FONTCONFIG_FILE = resolve(root, 'scripts/mascot-fonts.conf');
  const name = site.name.replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&apos;' })[char]);
  const title = await sharp({ text: {
    text: `<span foreground="#0F172A" weight="bold">${name}</span>`, font: 'Bricolage Grotesque 64', rgba: true,
    fontfile: resolve(root, 'node_modules/@fontsource-variable/bricolage-grotesque/files/bricolage-grotesque-latin-wght-normal.woff2'),
  } }).png().toBuffer();
  const kitten = await sharp(drawing).resize({ height: 510 }).png().toBuffer();
  await sharp({ create: { width: 1200, height: 630, channels: 3, background: '#FFFFFF' } })
    .composite([{ input: title, left: 80, top: 280 }, { input: kitten, left: 640, top: 60 }])
    .jpeg({ quality: 90, mozjpeg: true }).toFile(resolve(assets, 'mascot-social.jpg'));
  console.log('Generated responsive final-art parts, codec comparisons, composition, mark, tokens and social image');
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) await buildMascot();
