import { readFile, writeFile, copyFile, mkdir, rm } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { resolve } from 'node:path';
import { Resvg } from '@resvg/resvg-js';
import { tsImport } from 'tsx/esm/api';
import { site } from '../apps/web/src/site.config.ts';
const { messages } = await tsImport('../apps/web/src/messages/en.ts', import.meta.url);
const root = fileURLToPath(new URL('../', import.meta.url));
const publicDir = resolve(root, 'apps/web/public');
// Every icon is the kitten badge from the owner's logo (scripts/build-logo.mjs writes icon-badge.png).
const badge = (await readFile(resolve(root, 'apps/web/src/brand/icon-badge.png'))).toString('base64');
const tokens = await readFile(resolve(root, 'apps/web/src/styles/tokens.css'), 'utf8');
const paper = tokens.match(/--paper:\s*(#[\da-f]+)/i)[1];
export const iconSvg = (size, background) => `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="${size}" height="${size}" viewBox="0 0 512 512">${background ? `<rect width="512" height="512" fill="${background}"/>` : ''}<image href="data:image/png;base64,${badge}" x="${background ? 36 : 0}" y="${background ? 36 : 0}" width="${background ? 440 : 512}" height="${background ? 440 : 512}"/></svg>`;
const icons = [];
await mkdir(publicDir, { recursive: true });
await rm(resolve(publicDir, 'favicon.svg'), { force: true });
for (const size of [16, 32, 180, 192, 512]) {
  const name = `icon-${size}.png`;
  // Browser tab icons are transparent; home-screen icons sit on paper with a safe margin.
  const icon = new Resvg(iconSvg(size, size >= 180 ? paper : ''), { fitTo: { mode: 'width', value: size } }).render().asPng();
  await writeFile(resolve(publicDir, name), icon);
  icons.push({ src: `/${name}`, sizes: `${size}x${size}`, type: 'image/png', purpose: 'any' });
}
await writeFile(resolve(publicDir, 'site.webmanifest'), JSON.stringify({
  id: '/', scope: '/', name: site.name, short_name: site.name,
  description: messages.homeDescription,
  start_url: '/', display: 'standalone', background_color: paper, theme_color: paper, icons,
}, null, 2) + '\n');
await mkdir(resolve(publicDir, 'fonts'), { recursive: true });
await copyFile(resolve(root, 'node_modules/@fontsource-variable/bricolage-grotesque/LICENSE'), resolve(publicDir, 'fonts/bricolage-grotesque-OFL.txt'));
console.log('Generated kitten badge icons and web manifest');
