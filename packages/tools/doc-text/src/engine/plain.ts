import { textFileLanguage } from '@repo/core/text-formats';

/** Keep every paragraph, blank line and indentation; only normalise line endings. */
export function plainToMarkdown(bytes: Uint8Array, type: string, name: string): string {
  const encoding = bytes[0] === 0xff && bytes[1] === 0xfe ? 'utf-16le'
    : bytes[0] === 0xfe && bytes[1] === 0xff ? 'utf-16be' : 'utf-8';
  let text: string;
  try { text = new TextDecoder(encoding, { fatal: true }).decode(bytes).replace(/\r\n?/g, '\n'); }
  catch { throw { code: 'invalid-encoding' }; }
  if (type === 'text/plain') return text;
  let length = 3;
  for (const run of text.matchAll(/`+/g)) length = Math.max(length, run[0].length + 1);
  const fence = '`'.repeat(length), language = textFileLanguage(type, name);
  return `${fence}${language}\n${text}${text && !text.endsWith('\n') ? '\n' : ''}${fence}\n`;
}
