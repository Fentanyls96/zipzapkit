export type PartSize = { width: number; height: number; webp: string; png: string; webpSrc: string; avifSrc: string };
export function partSrcSet(sizes: readonly PartSize[], support: 'avif' | 'webp' | 'png') {
  return sizes.slice(0, 2).map((size, index) => `${support === 'png' ? size.png : support === 'webp' ? size.webpSrc : size.avifSrc} ${index + 1}x`).join(', ');
}
