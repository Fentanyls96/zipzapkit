import type { ToolManifest } from './contract.js';

/** Unknown formats are deliberately not assumed to preserve information. */
export function onlyLosslessOutputs(manifest: ToolManifest): boolean {
  const outputs = manifest.operations.flatMap(operation => operation.output);
  const lossless = new Set(['image/png', 'image/bmp', 'application/zip', 'text/csv', 'text/plain', 'application/json', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet']);
  return outputs.length > 0 && outputs.every(type => lossless.has(type) || /^application\/[^;]+\+json$/.test(type));
}

export function bannedClaims(text: string, lossless = false): string[] {
  // Unicode-aware word edges: plain \b treats letters such as ä as boundaries, so German "bestätigt" matched "best".
  const pattern = /(?<![\p{L}\p{N}])(?:best|fastest|instantly|guaranteed|military[\s-]grade|100\s*%\s*accurate|lossless)(?![\p{L}\p{N}])/giu;
  return [...text.matchAll(pattern)].map(match => match[0]).filter(word => !lossless || word.toLowerCase() !== 'lossless');
}
