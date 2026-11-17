import type { Rect } from '../scene-geometry';

export type ArtGeometry = { width: number; height: number; face: Rect; lock: Rect };
export type ArtLayer = 'shadow' | 'inside' | 'flaps' | 'front' | 'rim' | 'lock';

/** Shared by the live scene and the build-time About/social/icon composition.
 * Only geometry and authored SVG enter this markup; copy stays in the catalog. */
export function sceneArt(g: ArtGeometry, layer: ArtLayer): string {
  const { width: w, face: f } = g, rim = f.y, bottom = rim + f.height;
  const x = f.x, right = x + f.width, weight = w < 400 ? 1.8 : 3;
  let art = '';
  if (layer === 'shadow') art = `<ellipse class="contact-shadow" cx="${w / 2}" cy="${bottom + 3}" rx="${f.width * .48}" ry="6" fill="var(--shadow-art)" stroke="none"/>`;
  if (layer === 'inside') art = `<path class="box-inside" d="M${x + 12} ${rim - 52} H${right - 12} L${right} ${rim + 8} H${x} Z" fill="var(--kraft-shade)"/>`;
  if (layer === 'flaps') art = [false, true].map(rightSide => {
    const a = rightSide ? right : x, b = rightSide ? w - 9 : 9;
    const inset = rightSide ? -12 : 12, outer = rightSide ? -7 : 7;
    return `<g class="box-flap flap-${rightSide ? 'right' : 'left'}" style="transform-origin:${a}px ${rim}px"><path d="M${a + inset} ${rim - 52} L${b} ${rim + 34} Q${b + outer} ${rim + 42} ${b + outer} ${rim + 34} L${a} ${rim + 4} Z" fill="var(--kraft-flap)"/><path d="M${a} ${rim - 4} L${b + outer} ${rim + 34} L${a} ${rim + 4} Z" fill="var(--kraft-deep)" stroke="none"/></g>`;
  }).join('');
  if (layer === 'front') art = `<rect x="${x}" y="${rim}" width="${f.width}" height="${f.height}" rx="16" fill="var(--kraft-deep)"/><path d="M${x + 2} ${rim + 2} H${right - 18} V${bottom - 38} Q${right - 18} ${bottom - 18} ${right - 38} ${bottom - 18} H${x + 2} Z" fill="var(--kraft)" stroke="none"/><path d="M${x + 2} ${rim + 2} H${right - 2} V${rim + 16} H${x + 2} Z" fill="var(--kraft-light)" stroke="none"/><rect x="${x}" y="${rim}" width="${f.width}" height="${f.height}" rx="16" fill="none"/>`;
  if (layer === 'rim') art = `<path d="M${x - 2} ${rim - 2} H${right + 2} L${right + 3} ${rim + 7} H${x - 3} Z" fill="var(--kraft-light)"/>`;
  if (layer === 'lock') art = lockArt(g.lock);
  return `<g stroke="var(--ink-art)" stroke-width="${weight}" stroke-linejoin="round" stroke-linecap="round">${art}</g>`;
}

function lockArt(l: Rect): string {
  return `<g transform="translate(${l.x} ${l.y}) scale(${l.width / 58} ${l.height / 72})"><path d="M10 32 V22 C10 -3 48 -3 48 22 V32 H39 V22 C39 8 19 8 19 22 V32 Z" fill="var(--vault-art)"/><path d="M16 30 V22 C16 4 42 4 42 22" fill="none" stroke="var(--vault-light-art)" stroke-width="3"/><path d="M5 31 Q29 28 53 31 V47 C53 78 5 78 5 47 Z" fill="var(--vault-shade-art)"/><path d="M8 33 H44 V47 C44 70 8 70 8 47 Z" fill="var(--vault-art)" stroke="none"/><path d="M11 35 Q29 32 45 35 M10 38 V46" fill="none" stroke="var(--vault-light-art)" stroke-width="3"/><path d="M25 49 C16 39 42 36 34 49 L35 58 H24 Z" fill="var(--ink-art)" stroke="none"/></g>`;
}

export const bubbleArt = '<path d="M16 3 H200 Q213 3 213 16 V56 Q213 70 199 70 H48 L23 81 L28 70 H16 Q3 70 3 56 V17 Q3 3 16 3 Z" fill="var(--paper)" stroke="var(--ink-art)" stroke-width="2.5" stroke-linejoin="round"/>';
export const phoneBubbleArt = bubbleArt.replace('L23 81 L28 70', 'L44 81 L52 70');
