import type { ToolManifest } from './contract.js';

/** Unknown formats are deliberately not assumed to preserve information. */
export function onlyLosslessOutputs(manifest: ToolManifest): boolean {
  const outputs = manifest.operations.flatMap(operation => operation.output);
  const lossless = new Set(['image/png', 'image/bmp', 'application/zip', 'text/csv', 'text/plain', 'application/json', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet']);
  return outputs.length > 0 && outputs.every(type => lossless.has(type) || /^application\/[^;]+\+json$/.test(type));
}

export function bannedClaims(text: string, lossless = false): string[] {
  const pattern = /\b(?:best|fastest|instantly|guaranteed|military[\s-]grade|100\s*%\s*accurate|lossless)\b/gi;
  return [...text.matchAll(pattern)].map(match => match[0]).filter(word => !lossless || word.toLowerCase() !== 'lossless');
}
