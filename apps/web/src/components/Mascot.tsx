import type { CSSProperties } from 'react';
import { partSrcSet } from '../brand/part-media';
import { sizes } from '../brand/mascot.json';
export default function Mascot({ className = 'about-mascot' }: { className?: string }) {
  const first = sizes[0]!;
  const srcset = (format: 'webp' | 'png') => sizes.slice(0, 2).map((size, index) => `${size[format]} ${index + 1}x`).join(', ');
  return <picture className={className} aria-hidden="true" style={{ '--mascot-ratio': first.width / first.height } as CSSProperties}>
    <source type="image/avif" srcSet={partSrcSet(sizes, 'avif')} /><source type="image/webp" srcSet={partSrcSet(sizes, 'webp')} />
    <img src={first.png} srcSet={srcset('png')} width={first.width} height={first.height} alt="" aria-hidden="true" decoding="async" fetchPriority="high" />
  </picture>;
}
