import { sizes as headSizes, bounds as headBounds } from './brand/kitten-head.json';
import { sizes as pawSizes, bounds as pawBounds } from './brand/paw-left.json';
import { bounds as rightPawBounds } from './brand/paw-right.json';
const headRatio = headSizes[0]!.height / headSizes[0]!.width;
const pawRatio = pawSizes[0]!.width / pawSizes[0]!.height;
/** Coordinates include transparent image margins; proportions measure the visible artwork. */
export type Rect = { x: number; y: number; width: number; height: number };
export const pawProportions = { width: .22, span: .65 } as const;
function kittenAt(x: number, width: number, rim: number): Rect {
  const height = width * headRatio;
  return { x, y: rim - height * .95, width, height };
}
export function pawsForHead(head: Rect, rim: number) {
  const headWidth = head.width * headBounds.width;
  const width = headWidth * pawProportions.width / pawBounds.width;
  const height = width / pawRatio;
  const span = headWidth * pawProportions.span;
  const left = head.x + head.width * headBounds.x + (headWidth - span) / 2;
  // The visible paw starts just above the rim and drapes over its front edge.
  return { x: left - width * pawBounds.x, y: rim - height * (pawBounds.y + .14), width: span + width * (1 - pawBounds.width + pawBounds.x - rightPawBounds.x), height, pawWidth: width };
}
const phoneHead = kittenAt(94, 140, 154), desktopHead = kittenAt(212, 280, 226);
export const sceneGeometry = {
  phone: {
    minWidth: 0, width: 328, height: 348,
    face: { x: 24, y: 154, width: 280, height: 188 },
    kitten: phoneHead,
    label: { x: 40, y: 182, width: 248, height: 112 },
    bubble: { x: 184, y: 0, width: 144, height: 56 },
    paws: pawsForHead(phoneHead, 154),
    lock: { x: 55, y: 299, width: 25, height: 31 },
    tag: { x: 88, y: 299, width: 185, height: 31 },
    controlHeight: 44, labelPadding: 8, labelRotation: 0,
  },
  desktop: {
    minWidth: 641, width: 720, height: 420,
    face: { x: 68, y: 226, width: 584, height: 178 },
    kitten: desktopHead,
    label: { x: 100, y: 282, width: 368, height: 96 },
    bubble: { x: 491, y: 12, width: 216, height: 84 },
    paws: pawsForHead(desktopHead, 226),
    lock: { x: 550, y: 264, width: 58, height: 72 },
    tag: { x: 480, y: 352, width: 160, height: 40 },
    controlHeight: 44, labelPadding: 12, labelRotation: -1.5,
  },
} as const;
export type SceneGeometry = typeof sceneGeometry[keyof typeof sceneGeometry];
export function geometryForViewport(width: number) { return width < sceneGeometry.desktop.minWidth ? sceneGeometry.phone : sceneGeometry.desktop; }
export function sceneVariables(g: SceneGeometry): Record<string, string> {
  const vars: Record<string, string> = { '--scene-ratio': `${g.width} / ${g.height}`, '--label-rotation': `${g.labelRotation}deg`, '--control-height': `${g.controlHeight}px`, '--label-padding': `${g.labelPadding}px`, '--label-button-width': g.minWidth ? '152px' : '100%', '--interior-bottom': `${g.face.y / g.height * 100}%`, '--paws-bottom': `${(g.paws.y + g.paws.height) / g.height * 100}%`, '--duck': `${(g.face.y - g.kitten.y - g.kitten.height * headBounds.y - 12) / g.height * 100}%` };
  for (const name of ['kitten', 'label', 'bubble'] as const) {
    const rect = g[name];
    for (const key of ['x', 'y', 'width', 'height'] as const) vars[`--${name}-${key}`] = `${rect[key] / (key === 'x' || key === 'width' ? g.width : g.height) * 100}%`;
  }
  const pawWidth = g.paws.pawWidth;
  vars['--paw-y'] = `${g.paws.y / g.height * 100}%`;
  vars['--paw-height'] = `${g.paws.height / g.height * 100}%`;
  vars['--paw-width'] = `${pawWidth / g.width * 100}%`;
  vars['--paw-left'] = `${g.paws.x / g.width * 100}%`;
  vars['--paw-right'] = `${(g.paws.x + g.paws.width - pawWidth) / g.width * 100}%`;
  return vars;
}
export const sceneGeometryCss = Object.values(sceneGeometry).map(g => {
  const rule = `.box-scene{${Object.entries(sceneVariables(g)).map(([key, value]) => `${key}:${value}`).join(';')}}`;
  return g.minWidth ? `@media(min-width:${g.minWidth}px){${rule}}` : rule;
}).join('');

/** Conservative controls for the two-button bank label, in scene coordinates. */
export function labelControls(g: SceneGeometry): Rect[] {
  const label = g.label;
  const width = g.minWidth ? 152 : (label.width - g.labelPadding * 2 - 8) / 2;
  const rowWidth = width * 2 + 8;
  const totalHeight = g.controlHeight + 24;
  const x = label.x + (label.width - rowWidth) / 2;
  const y = label.y + (label.height - totalHeight) / 2;
  return [0, 1].map(i => ({ x: x + i * (width + 8), y, width, height: g.controlHeight }));
}
