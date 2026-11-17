import { existsSync, readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import sharp from 'sharp';
import { beforeAll, expect, it } from 'vitest';
import { encodeSize, extractParts, partRegions, removeBorderPaper } from '../scripts/build-mascot.mjs';
import { sizes as compositions } from '../apps/web/src/brand/mascot.json';
import { sizes as desktopHeads, phoneSizes as phoneHeads } from '../apps/web/src/brand/kitten-head.json';
import { sizes as desktopLeftPaws, phoneSizes as phoneLeftPaws } from '../apps/web/src/brand/paw-left.json';
import { sizes as desktopRightPaws, phoneSizes as phoneRightPaws } from '../apps/web/src/brand/paw-right.json';

it('removes noisy border paper while preserving enclosed paper-coloured fur', () => {
  const width = 9, rgb = Buffer.alloc(width * width * 3, 253);
  for (let y = 2; y <= 6; y++) for (let x = 2; x <= 6; x++) {
    if (x === 2 || x === 6 || y === 2 || y === 6) rgb.fill(25, (y * width + x) * 3, (y * width + x) * 3 + 3);
  }
  rgb.set([240, 245, 236], 3);
  const { rgba } = removeBorderPaper(rgb, width, width);
  expect(rgba[3]).toBe(0); expect(rgba[7]).toBe(0);
  expect([...rgba.subarray((4 * width + 4) * 4, (4 * width + 4) * 4 + 4)]).toEqual([253, 253, 253, 255]);
});

const heads = [...desktopHeads, ...phoneHeads], leftPaws = [...desktopLeftPaws, ...phoneLeftPaws], rightPaws = [...desktopRightPaws, ...phoneRightPaws];
const parts = [
  { name: 'kitten-head', sizes: heads, landmarks: [[.5, .46], [.5, .73], [.27, .65], [.69, .65]] },
  { name: 'paw-left', sizes: leftPaws, landmarks: [[.5, .5], [.5, .6]] },
  { name: 'paw-right', sizes: rightPaws, landmarks: [[.5, .5], [.5, .6]] },
  { name: 'mascot', sizes: compositions, landmarks: [[.5, .35], [.3, .6], [.7, .6]] },
];
it.each(parts.flatMap(part => part.sizes.flatMap(size => (['png', 'webp', 'avif'] as const).map(format => ({ ...part, ...size, format })))))
  ('$name $width px $format has transparent corners, opaque fur and a feathered edge', async part => {
    const { data, info } = await sharp(`apps/web/public${part[part.format]}`).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
    expect([info.width, info.height]).toEqual([part.width, part.height]);
    const alpha = (x: number, y: number) => data[(y * info.width + x) * 4 + 3];
    for (const [x, y] of [[0, 0], [info.width - 1, 0], [0, info.height - 1], [info.width - 1, info.height - 1]]) expect(alpha(x!, y!)).toBe(0);
    for (const [x, y] of part.landmarks) expect(alpha(Math.round(x! * info.width), Math.round(y! * info.height))).toBe(255);
    expect(data.some((value, index) => index % 4 === 3 && value > 0 && value < 255)).toBe(true);
  });

let extracted: Awaited<ReturnType<typeof extractParts>>;
beforeAll(async () => { extracted = await extractParts(); });
const hash = (value: Buffer) => createHash('sha256').update(value).digest('hex');
it.each(parts.slice(0, 3))('$name regenerates both densities deterministically from the final source', async part => {
  for (const size of part.sizes) {
    const a = await encodeSize(extracted.parts[part.name]!, size.width);
    const b = await encodeSize(extracted.parts[part.name]!, size.width);
    for (const format of ['png', 'webp', 'avif'] as const) {
      expect(hash(a[format])).toBe(hash(b[format]));
      expect(hash(a[format])).toBe(hash(readFileSync(`apps/web/public${size[format]}`)));
    }
  }
}, 20000);

it('writes sampled artwork tokens and removes the retired grain', () => {
  const tokens = readFileSync('apps/web/src/styles/tokens.css', 'utf8');
  for (const [name, colour] of Object.entries(extracted.colours)) expect(tokens).toContain(`--${name}: ${colour};`);
  expect(extracted.colours['ink-art']).toBe('#20173C');
  expect(extracted.colours['blush-art']).toBe('#FF8776');
  expect(existsSync('apps/web/public/assets/kraft-grain.png')).toBe(false);
  expect(readFileSync('scripts/build-mascot.mjs', 'utf8')).not.toContain("'docs/design/mascot-source.jpeg'");
});

it('discards the chest joins and leaves a transparent margin below every source part', async () => {
  for (const [name, input] of Object.entries(extracted.parts)) {
    const { data, info } = await sharp(input).raw().toBuffer({ resolveWithObject: true });
    // At least 20 source rows separate the isolated art from the bottom edge.
    for (let y = info.height - 20; y < info.height; y++) for (let x = 0; x < info.width; x++) expect(data[(y * info.width + x) * 4 + 3]).toBe(0);
    expect(info.width).toBe(partRegions[name]!.crop.width);
  }
  // Neck and horizontal chest joins must not survive in the isolated layers.
  const { data, info } = await sharp(extracted.parts['kitten-head']!).raw().toBuffer({ resolveWithObject: true });
  expect(data[((768 - 169) * info.width + 360 - 113) * 4 + 3]).toBe(0);
  for (const [name, x] of [['paw-left', 425], ['paw-right', 560]] as const) {
    const { data, info } = await sharp(extracted.parts[name]!).raw().toBuffer({ resolveWithObject: true });
    const crop = partRegions[name]!.crop;
    expect(data[((846 - crop.top) * info.width + x - crop.left) * 4 + 3]).toBe(0);
  }
});

it('keeps image processing development-only and exports the social size', async () => {
  const pkg = JSON.parse(readFileSync('package.json', 'utf8'));
  const installed = JSON.parse(readFileSync('node_modules/sharp/package.json', 'utf8'));
  expect(pkg.devDependencies.sharp).toBe(installed.version);
  expect(pkg.dependencies?.sharp).toBeUndefined(); expect(installed.license).toBe('Apache-2.0');
  const info = await sharp('apps/web/public/assets/mascot-social.jpg').metadata();
  expect([info.width, info.height]).toEqual([1200, 630]);
});

it('keeps flat-art colour and edge detail when selecting the smaller palette fallback', async () => {
  for (const size of [desktopHeads[0]!, phoneHeads[0]!]) for (const background of ['#FFFFFF', '#F8FAFC']) {
    const reference = await sharp(extracted.parts['kitten-head']!).resize(size.width).flatten({background}).removeAlpha().raw().toBuffer();
    const decoded = await sharp(`apps/web/public${size.png}`).flatten({background}).removeAlpha().raw().toBuffer();
    expect(decoded.length).toBe(reference.length);
    let error = 0;
    for (let i = 0; i < reference.length; i++) error += (reference[i]! - decoded[i]!) ** 2;
    const psnr = 10 * Math.log10(255 ** 2 / (error / reference.length));
    expect(psnr).toBeGreaterThan(35);
  }
});
