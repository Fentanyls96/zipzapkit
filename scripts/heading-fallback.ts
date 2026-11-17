import { readFileSync } from 'node:fs';
import { create } from 'fontkitten';
import { createRequire } from 'node:module';

// Build-time only. Width and vertical metrics come from the shipped font.
const font=create(readFileSync(createRequire(import.meta.url).resolve('@fontsource-variable/bricolage-grotesque/files/bricolage-grotesque-latin-wght-normal.woff2')));
if(font.isCollection)throw new Error('Expected one heading font');
// Arial Bold metrics from the Capsize data included with our pinned Astro.
// See astro/dist/assets/fonts/infra/system-fallbacks-provider.js.
const fallback={unitsPerEm:2048,averageWidth:983};
const adjust=(font['OS/2'].xAvgCharWidth/font.unitsPerEm)/(fallback.averageWidth/fallback.unitsPerEm);
const percent=(value:number)=>`${(value*100).toFixed(5)}%`;
export const headingFallback=`@font-face{font-family:'Bricolage Fallback';src:local('Arial Bold');font-style:normal;font-weight:700;size-adjust:${percent(adjust)};ascent-override:${percent(font.ascent/font.unitsPerEm/adjust)};descent-override:${percent(Math.abs(font.descent)/font.unitsPerEm/adjust)};line-gap-override:${percent(font.lineGap/font.unitsPerEm/adjust)}}`;
