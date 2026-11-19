import type { JsonValue, ParamsSchema } from '@repo/core/contract';

export const extraModes = ['watermark', 'grayscale', 'pad', 'stitch', 'split'] as const;
export type ExtraMode = typeof extraModes[number];
export const isExtraMode = (value: JsonValue | undefined): value is ExtraMode =>
  extraModes.some(mode => mode === value);

export const imageOutputTypes = ['image/jpeg', 'image/png', 'image/webp'];
const choice = (values: string[], value = values[0]!) => ({ type: 'enum' as const, values, default: value });
const number = (min: number, max: number, value: number, step = 1) =>
  ({ type: 'number' as const, min, max, step, default: value });
const toggle = (value: boolean) => ({ type: 'boolean' as const, default: value });
const white = { type: 'string', maxLength: 7, default: '#ffffff' } as const;

const output = {
  outputFormat: choice(['auto', ...imageOutputTypes]),
  outputQuality: number(0.5, 1, 0.92, 0.01),
};
export const extraOptions = {
  watermark: {
    markText: { type: 'string', maxLength: 100, default: '', url: false },
    markPosition: choice(['top-left', 'top', 'top-right', 'left', 'centre', 'right', 'bottom-left', 'bottom', 'bottom-right', 'tiled'], 'bottom-right'),
    markSize: number(1, 30, 5),
    markOpacity: number(0.05, 1, 0.5, 0.01),
    markColor: white,
    markOutline: toggle(true),
    markAngle: choice(['0', '-30', '-45'], '-30'),
    markSpacing: choice(['sparse', 'normal', 'dense'], 'normal'),
    ...output,
  },
  grayscale: output,
  pad: {
    padMode: choice(['ratio', 'border']),
    padRatio: choice(['1:1', '4:5', '3:4', '2:3', '9:16', '16:9', '4:3', '3:2', 'custom']),
    ratioWidth: number(1, 20000, 1), ratioHeight: number(1, 20000, 1),
    padFill: choice(['colour', 'transparent']),
    padColor: white,
    borderSize: number(0, 50, 5),
    ...output,
  },
  stitch: {
    stitchDirection: choice(['vertical', 'horizontal']),
    stitchFit: choice(['smallest', 'largest', 'none']),
    gap: number(0, 200, 0),
    background: white,
    ...output,
  },
  split: {
    grid: choice(['1x2', '2x1', '1x3', '3x1', '2x2', '3x3', 'custom'], '3x3'),
    gridRows: number(1, 10, 3), gridCols: number(1, 10, 3),
    squareTiles: toggle(false),
    ...output,
  },
} satisfies Record<ExtraMode, ParamsSchema>;

export const isHexColour = (value: unknown): value is string => typeof value === 'string' && /^#[\da-f]{6}$/i.test(value);
export const cleanMarkText = (value: string) => value.replace(/[\p{Cc}\p{Cs}\uFFFE\uFFFF]/gu, '').trim();
