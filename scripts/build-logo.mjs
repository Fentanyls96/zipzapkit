// Development-only: turns the owner's logo artwork (docs/design/logo-source-v2.webp, chosen 2026-11-17) into the header
// logo (mark and name) and the icon badge (mark alone). The artwork is used as drawn; nothing is redrawn.
// The earlier kitten logo is kept at docs/design/logo-source.jpg.
import sharp from 'sharp';
import { readdir, rm, writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
const source = 'docs/design/logo-source-v2.webp';
const { data, info } = await sharp(source).rotate().toColourspace('srgb').removeAlpha().raw().toBuffer({ resolveWithObject: true });
const { width, height } = info, at = p => p * 3;
// Paper colour: the median of the border pixels.
const border = [[], [], []];
for (let x = 0; x < width; x++) for (const y of [0, height - 1]) for (let c = 0; c < 3; c++) border[c].push(data[at(y * width + x) + c]);
const paper = border.map(values => values.sort((a, b) => a - b)[values.length >> 1]);
const distance = p => Math.max(Math.abs(data[at(p)] - paper[0]), Math.abs(data[at(p) + 1] - paper[1]), Math.abs(data[at(p) + 2] - paper[2]));
const near = 16, removed = new Uint8Array(width * height), queue = new Int32Array(width * height);
let head = 0, tail = 0;
const push = p => { if (!removed[p] && distance(p) <= near) { removed[p] = 1; queue[tail++] = p; } };
// Two parts of the picture are not part of the logo: the line of small text under the name (the site sets that line
// as real text beside the logo) and the generator's stamp in the bottom-right corner. Both are treated as paper.
const blank = (x0, y0, x1, y1) => { for (let y = Math.round(y0 * height); y < Math.round(y1 * height); y++) for (let x = Math.round(x0 * width); x < Math.round(x1 * width); x++) removed[y * width + x] = 1; };
blank(.39, .565, 1, .63); blank(.78, .9, 1, 1);
for (let x = 0; x < width; x++) { push(x); push((height - 1) * width + x); }
for (let y = 0; y < height; y++) { push(y * width); push(y * width + width - 1); }
while (head < tail) { const p = queue[head++], x = p % width; if (x > 0) push(p - 1); if (x < width - 1) push(p + 1); if (p >= width) push(p - width); if (p < width * (height - 1)) push(p + width); }
// Find where the wordmark starts: the widest empty column gap after the badge.
const columnInk = new Uint32Array(width);
for (let p = 0; p < width * height; p++) if (!removed[p]) columnInk[p % width]++;
let gapStart = 0, best = 0, run = 0;
for (let x = Math.round(width * .2); x < width * .6; x++) { if (!columnInk[x]) { run++; if (run > best) { best = run; gapStart = x - run + 1; } } else run = 0; }
const split = gapStart + (best >> 1);
// Letter counters are enclosed paper; the wordmark has no white of its own, so key them out there.
for (let y = 0; y < height; y++) for (let x = split; x < width; x++) { const p = y * width + x; if (distance(p) <= near) removed[p] = 1; }
const rgba = Buffer.alloc(width * height * 4);
for (let p = 0; p < width * height; p++) {
  const x = p % width; let alpha = removed[p] ? 0 : 255;
  if (alpha && ((x > 0 && removed[p - 1]) || (x < width - 1 && removed[p + 1]) || (p >= width && removed[p - width]) || (p < width * (height - 1) && removed[p + width]))) alpha = Math.min(255, Math.round(distance(p) / 44 * 255));
  rgba[p * 4] = data[at(p)]; rgba[p * 4 + 1] = data[at(p) + 1]; rgba[p * 4 + 2] = data[at(p) + 2]; rgba[p * 4 + 3] = alpha;
}
const bounds = (x0, x1) => { let l = width, t = height, r = 0, b = 0; for (let y = 0; y < height; y++) for (let x = x0; x < x1; x++) if (rgba[(y * width + x) * 4 + 3] > 40) { l = Math.min(l, x); r = Math.max(r, x); t = Math.min(t, y); b = Math.max(b, y); } return { left: l, top: t, width: r - l + 1, height: b - t + 1 }; };
const image = sharp(rgba, { raw: { width, height, channels: 4 } });
const pad = 4, whole = bounds(0, width), crop = { left: whole.left - pad, top: whole.top - pad, width: whole.width + pad * 2, height: whole.height + pad * 2 };
const cut = await image.clone().extract(crop).png().toBuffer();
// The file names carry a short hash of the artwork, so a new logo is never hidden by a browser's cached copy of the old one.
const tag = createHash('sha256').update(cut).digest('hex').slice(0, 8);
for (const name of await readdir('apps/web/public/assets')) if (/^logo-.*\.(?:png|webp)$/.test(name)) await rm(`apps/web/public/assets/${name}`);
const sizes = [];
for (const h of [44, 88, 132]) {
  const resized = sharp(cut).resize({ height: h });
  const meta = await resized.clone().png().toBuffer({ resolveWithObject: true });
  await writeFile(`apps/web/public/assets/logo-${tag}-${h}.png`, await resized.clone().png({ compressionLevel: 9 }).toBuffer());
  await writeFile(`apps/web/public/assets/logo-${tag}-${h}.webp`, await resized.clone().webp({ quality: 90, alphaQuality: 100, effort: 6 }).toBuffer());
  sizes.push({ height: h, width: meta.info.width, png: `/assets/logo-${tag}-${h}.png`, webp: `/assets/logo-${tag}-${h}.webp` });
}
await writeFile('apps/web/src/brand/logo.json', JSON.stringify({ sizes }, null, 2) + '\n');
// The icon is the kitten badge alone, centred on a transparent square.
const badge = bounds(0, split), side = Math.max(badge.width, badge.height) + 24;
const badgeCut = await image.clone().extract(badge).png().toBuffer();
const square = await sharp({ create: { width: side, height: side, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } } })
  .composite([{ input: badgeCut, left: (side - badge.width) >> 1, top: (side - badge.height) >> 1 }]).png().toBuffer();
await writeFile('apps/web/src/brand/icon-badge.png', await sharp(square).resize(512, 512).png({ compressionLevel: 9 }).toBuffer());
// The share card is the artwork itself, name and line included, framed to the card's proportions. The stamp in the
// corner of the source lies outside this frame.
const cardHeight = Math.round(width * 630 / 1200), cardTop = Math.max(0, Math.min(height - cardHeight, Math.round(whole.top + whole.height / 2 - cardHeight / 2)));
await writeFile('apps/web/public/assets/social-card.jpg', await sharp(source).rotate().extract({ left: 0, top: cardTop, width, height: cardHeight }).resize(1200, 630).flatten({ background: '#ffffff' }).jpeg({ quality: 88, mozjpeg: true }).toBuffer());
console.log('Generated header logo and icon badge', { paper, split, crop, badge }, sizes.map(s => `${s.width}x${s.height}`).join(' '));
