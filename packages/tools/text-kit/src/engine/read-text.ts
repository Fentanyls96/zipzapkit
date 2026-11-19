import { analyse } from 'chardet';
import { unsupportedEncodings } from '../encodings.js';

const sampleBytes = 64 * 1024;
const confidenceThreshold = 50;
const unsupported = new Set<string>(unsupportedEncodings);
type Match = { label: string; confidence: number };

function decoderFor(label: string, fatal = false): TextDecoder {
  try {
    if (!unsupported.has(label)) {
      const decoder = new TextDecoder(label, { fatal });
      if (decoder.encoding !== 'replacement') return decoder;
    }
  } catch { /* The browser does not support this label. */ }
  throw { code: 'encoding-unsupported' };
}

export function canonicalEncoding(label: string): string | undefined {
  const normalized = label.trim().toLowerCase();
  if (unsupported.has(normalized)) return normalized;
  try { return decoderFor(normalized).encoding; }
  catch { return undefined; }
}

function bomEncoding(bytes: Uint8Array): string | undefined {
  const [a, b, c, d] = bytes;
  if (a === 0 && b === 0 && c === 0xfe && d === 0xff || a === 0xff && b === 0xfe && c === 0 && d === 0) return 'utf-32';
  if (a === 0xef && b === 0xbb && c === 0xbf) return 'utf-8';
  if (a === 0xff && b === 0xfe) return 'utf-16le';
  if (a === 0xfe && b === 0xff) return 'utf-16be';
}

function xmlEncoding(bytes: Uint8Array): string | undefined {
  const [a, b, c, d] = bytes;
  if (a === 0x3c && b === 0 && c === 0x3f && d === 0) return 'utf-16le';
  if (a === 0 && b === 0x3c && c === 0 && d === 0x3f) return 'utf-16be';
  const header = new TextDecoder('windows-1252').decode(bytes.subarray(0, 1024));
  return /^<\?xml\s[^?]*\bencoding\s*=\s*["']([^"']+)["']/i.exec(header)?.[1];
}

function candidates(sample: Uint8Array): Match[] {
  const seen = new Set<string>();
  return analyse(sample).flatMap(({ name, confidence }) => {
    let label = name.toLowerCase();
    if (label.startsWith('utf-32')) return []; // Real UTF-32 is handled by the BOM or NUL check.
    if (!unsupported.has(label)) {
      try { label = decoderFor(label).encoding; }
      catch { return []; }
    }
    if (seen.has(label)) return [];
    seen.add(label);
    return [{ label, confidence }];
  });
}

export function readText(bytes: Uint8Array, options: { encoding?: string; strict?: boolean; xml?: boolean; keepBom?: boolean } = {}) {
  const { encoding = 'auto', strict = false, xml = false } = options;
  const finish = (text: string, label: string, confidence: number, alternatives: Match[] = []) => {
    if (!strict && text.includes('\0')) throw { code: 'not-text' };
    return { text, label, confidence, alternatives, lowConfidence: confidence < confidenceThreshold };
  };
  const decode = (label: string, confidence: number, alternatives: Match[] = []) => {
    const decoder = decoderFor(label, strict);
    const reader = options.keepBom ? new TextDecoder(decoder.encoding, { fatal: strict, ignoreBOM: true }) : decoder;
    // UTF-16 uses zero bytes inside ordinary code units. Every other supported
    // encoding treats a raw zero byte as a NUL character.
    if (!strict && !decoder.encoding.startsWith('utf-16') && bytes.includes(0)) throw { code: 'not-text' };
    let text: string;
    try { text = reader.decode(bytes); }
    catch { throw { code: 'invalid-encoding' }; }
    return finish(text, decoder.encoding, confidence, alternatives);
  };
  if (encoding !== 'auto') return decode(encoding, 100);
  const indicated = bomEncoding(bytes) ?? (xml ? xmlEncoding(bytes) : undefined);
  if (indicated) return decode(indicated, 100);
  if (!strict && bytes.includes(0)) throw { code: 'not-text' };

  const sample = bytes.subarray(0, sampleBytes);
  // ISO-2022 designators are themselves ASCII, so a UTF-8 validation alone
  // cannot distinguish them from literal escape sequences.
  const hasEscape = sample.includes(0x1b);
  let utf8: string | undefined;
  try { utf8 = new TextDecoder('utf-8', { fatal: true }).decode(bytes); }
  catch { /* Try statistical detection for legacy text. */ }
  if (utf8 !== undefined && !hasEscape) return finish(utf8, 'utf-8', 100);

  const matches = candidates(sample);
  const detected = utf8 === undefined ? matches[0] : matches.find(match => match.label.startsWith('iso-2022-'));
  if (!detected && utf8 !== undefined) return finish(utf8, 'utf-8', 100);
  if (!detected && strict) throw { code: 'invalid-encoding' };
  const label = detected?.label ?? 'windows-1252';
  return decode(label, detected?.confidence ?? 0, matches.filter(match => match.label !== label && !unsupported.has(match.label)).slice(0, 3));
}
