export function removeBorderPaper(rgb: Uint8Array, width: number, height: number): {
  rgba: Buffer;
  crop: { left: number; top: number; width: number; height: number };
};
export function buildMascot(): Promise<void>;

export const partRegions: Record<string, { crop: { left: number; top: number; width: number; height: number }; widths: number[]; phoneWidths: number[]; mask: string }>;
export const artSamples: Record<string, [number, number]>;
export function sampleArt(rgb: Uint8Array, width: number): Record<string, string>;
export function extractParts(): Promise<{ parts: Record<string, Buffer>; colours: Record<string, string> }>;
export function encodeSize(input: Buffer, width: number): Promise<{ width: number; height: number; png: Buffer; webp: Buffer; avif: Buffer; candidates: Record<string, number> }>;
