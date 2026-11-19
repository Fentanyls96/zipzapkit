type Format = 'srt' | 'vtt';
interface Cue { id?: string; start: number; end: number; settings: string; text: string }
type Block = { cue: Cue } | { metadata: string; kind: 'style' | 'region' | 'note' };

const timing = /^[ \t]*([^ \t]+)[ \t]+-->[ \t]+([^ \t]+)(?:[ \t]+(.*))?$/;
const markup = /<\/?[a-z][\w.-]*(?:\s+[^<>]*|\.[^<>]*)?>|<\d[\d:.]*>/gi;

function timestamp(value: string, format: Format): number {
  const match = (format === 'srt'
    ? /^(\d{2,}):([0-5]\d):([0-5]\d)[,.](\d{3})$/
    : /^(?:(\d{2,}):)?([0-5]\d):([0-5]\d)\.(\d{3})$/).exec(value);
  if (!match) throw { code: 'invalid-subtitles' };
  const ms = (((Number(match[1] ?? 0) * 60 + Number(match[2])) * 60 + Number(match[3])) * 1000) + Number(match[4]);
  if (!Number.isSafeInteger(ms) || ms > Number.MAX_SAFE_INTEGER - 36_000_000) throw { code: 'invalid-subtitles' };
  return ms;
}

function writeTime(ms: number, format: Format): string {
  const pad = (value: number) => String(value).padStart(2, '0');
  const hours = pad(Math.floor(ms / 3_600_000));
  const minutes = pad(Math.floor(ms / 60_000) % 60);
  const seconds = pad(Math.floor(ms / 1_000) % 60);
  return hours + ':' + minutes + ':' + seconds + (format === 'vtt' ? '.' : ',') + String(ms % 1_000).padStart(3, '0');
}

function parse(source: string, format: Format): { header: string; blocks: Block[] } {
  const lines = source.replace(/\r\n?/g, '\n').split('\n');
  const blank = (line: string) => format === 'srt' ? /^[ \t]*$/.test(line) : line === '';
  let index = 0;
  let header = 'WEBVTT';
  if (format === 'vtt') {
    if (!/^WEBVTT(?:[ \t][^\n]*)?$/.test(lines[0]!)) throw { code: 'invalid-subtitles' };
    index = lines.findIndex(blank);
    // A header-only document is valid.
    if (index < 0) index = lines.length;
    header = lines.slice(0, index).join('\n');
    if (header.includes('-->')) throw { code: 'invalid-subtitles' };
  }
  const blocks: Block[] = [];
  while (index < lines.length) {
    if (blank(lines[index]!)) { index++; continue; }
    const first = index++;
    while (index < lines.length && !blank(lines[index]!)) index++;
    const block = lines.slice(first, index);
    const firstLine = block[0]!;
    const kind = firstLine === 'STYLE' ? 'style' : firstLine === 'REGION' ? 'region' : /^NOTE(?:[ \t]|$)/.test(firstLine) ? 'note' : undefined;
    if (format === 'vtt' && kind && !timing.test(block[1] ?? '')) {
      blocks.push({ kind, metadata: block.join('\n') });
      continue;
    }
    const hasId = !timing.test(firstLine);
    const match = timing.exec((hasId ? block[1] ?? '' : firstLine).trim());
    if (!match || hasId && (format === 'srt' ? !/^\d+$/.test(firstLine.trim()) : firstLine.includes('-->'))) {
      throw { code: 'invalid-subtitles' };
    }
    const start = timestamp(match[1]!, format);
    const end = timestamp(match[2]!, format);
    if (end <= start) throw { code: 'invalid-subtitles' };
    const cue: Cue = { start, end, settings: match[3] ?? '', text: block.slice(hasId ? 2 : 1).join('\n') };
    if (hasId && format === 'vtt') cue.id = firstLine;
    blocks.push({ cue });
  }
  return { header, blocks };
}

function escapeCue(text: string): string {
  return text.replace(/[&<>]/g, char => char === '&' ? '&amp;' : char === '<' ? '&lt;' : '&gt;');
}

function convertPayload(text: string, to: Format, droppedTag: () => void): string {
  let result = '', end = 0;
  for (const match of text.matchAll(markup)) {
    const offset = match.index!;
    const literal = text.slice(end, offset);
    const tag = match[0].toLowerCase();
    result += to === 'vtt' ? escapeCue(literal) : literal;
    if (/^<\/?[ibu]>$/.test(tag)) result += tag;
    else droppedTag();
    end = offset + match[0].length;
  }
  const tail = text.slice(end);
  result += to === 'vtt' ? escapeCue(tail) : tail;
  if (to === 'srt') {
    const entities = { amp: '&', lt: '<', gt: '>', nbsp: '\u00a0', lrm: '\u200e', rlm: '\u200f' } as const;
    result = result.replace(/&(amp|lt|gt|nbsp|lrm|rlm);/g, (_, name: keyof typeof entities) => entities[name]);
  }
  return result;
}

export function convertSubtitles(source: string, from: Format, to: Format, shift: number, fromCue: number) {
  const { header, blocks } = parse(source, from);
  const warnings = new Map<string, number>();
  function count(code: string) { warnings.set(code, (warnings.get(code) ?? 0) + 1); }
  const output: ({ metadata: string } | { start: number; text: string })[] = [];
  let cueIndex = 0, written = 0;
  for (const block of blocks) {
    if ('metadata' in block) {
      if (to === 'vtt') output.push({ metadata: block.metadata });
      else count('dropped-' + block.kind);
      continue;
    }
    const { cue } = block;
    const offset = ++cueIndex >= fromCue ? shift : 0;
    const end = cue.end + offset;
    if (end <= 0) { count('removed-cues'); continue; }
    const start = Math.max(0, cue.start + offset);
    written++;
    if (from !== to && cue.settings) count('dropped-cue-settings');
    const id = to === 'srt' ? String(written) : cue.id;
    const settings = from === to && cue.settings ? ' ' + cue.settings : '';
    const payload = from === to ? cue.text : convertPayload(cue.text, to, () => count('dropped-tags'))
      .split('\n').filter(line => to === 'vtt' ? line !== '' : /[^ \t]/.test(line)).join('\n');
    const line = writeTime(start, to) + ' --> ' + writeTime(end, to) + settings;
    output.push({ start, text: [id, line, payload].filter(part => part !== undefined && part !== '').join('\n') });
  }
  // WebVTT requires cues in start-time order. Apply fromCue in the source
  // order first, then sort cue slots while retaining any metadata blocks.
  const sorted = to === 'vtt' ? output.filter(block => 'start' in block).sort((a, b) => a.start - b.start) : [];
  let next = 0;
  const content = output.length ? output.map(block =>
    'metadata' in block ? block.metadata : to === 'vtt' ? sorted[next++]!.text : block.text).join('\n\n') + '\n' : '';
  return {
    text: to === 'vtt' ? header + '\n\n' + content : content,
    warnings: Array.from(warnings, ([code, count]) => ({ code, detail: { count } })),
  };
}
