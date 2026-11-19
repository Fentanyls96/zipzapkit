import { createScanner } from 'jsonc-parser';

/** A number's spelling is data too. Never pass it through a JS number. */
export class NumberText { constructor(readonly raw: string) {} }
export type Value = null | boolean | string | number | bigint | NumberText | Value[] | { [key: string]: Value };
type Frame = { kind: 'root' | 'object' | 'array'; state: string; keys?: Set<string>; key?: string; value?: Value };
const K = { object: 1, endObject: 2, array: 3, endArray: 4, comma: 5, colon: 6, nil: 7, yes: 8, no: 9, string: 10, number: 11, newline: 14, space: 15, eof: 17 };
export function parseJson(source: string, mode: 'format' | 'minify' | 'validate', indent: string, build = false) {
  const scanner = createScanner(source, false), stack: Frame[] = [{ kind: 'root', state: 'value' }], parts: string[] = [];
  let duplicateKeys = 0, previous = 0, depth = 0;
  const fail = (reason: string): never => { throw { code: 'invalid-json', detail: { line: scanner.getTokenStartLine() + 1, col: scanner.getTokenStartCharacter() + 1, reason } }; };
  const emit = (kind: number, raw: string) => {
    if (mode === 'validate') return;
    if (mode === 'format') {
      if (kind === K.endObject || kind === K.endArray) {
        depth--;
        if (previous !== K.object && previous !== K.array) parts.push('\n', indent.repeat(depth));
      } else if (previous === K.object || previous === K.array || previous === K.comma) parts.push('\n', indent.repeat(depth));
      if (previous === K.colon) parts.push(' ');
    }
    parts.push(raw);
    if (mode === 'format' && (kind === K.object || kind === K.array)) depth++;
    previous = kind;
  };
  const attach = (frame: Frame, value: Value) => {
    if (!build) return;
    if (frame.kind === 'root') frame.value = value;
    else if (frame.kind === 'array') (frame.value as Value[]).push(value);
    else (frame.value as Record<string, Value>)[frame.key!] = value;
  };
  for (;;) {
    const kind: number = scanner.scan(), raw = source.slice(scanner.getTokenOffset(), scanner.getPosition());
    if (scanner.getTokenError()) fail('invalid-token');
    if (kind === K.space || kind === K.newline) {
      if (!/^[\x20\t\r\n]*$/.test(raw)) fail('invalid-whitespace');
      continue;
    }
    const frame = stack[stack.length - 1]!;
    if (kind === K.eof) {
      if (stack.length !== 1 || frame.state !== 'done') fail('value-expected');
      return { text: parts.join(''), duplicateKeys, value: frame.value };
    }
    if (kind === 12 || kind === 13) fail('comments');
    if (kind === K.number && !/^-?(?:0|[1-9]\d*)(?:\.\d+)?(?:[eE][+-]?\d+)?$/.test(raw)) fail('invalid-number');
    if (frame.kind === 'object' && (frame.state === 'keyOrEnd' || frame.state === 'key')) {
      if (kind === K.endObject && frame.state === 'keyOrEnd') { stack.pop(); emit(kind, raw); continue; }
      if (kind !== K.string) fail('key-expected');
      const key = scanner.getTokenValue();
      if (frame.keys!.has(key)) duplicateKeys++; else frame.keys!.add(key);
      frame.key = key; frame.state = 'colon'; emit(kind, raw); continue;
    }
    if (frame.state === 'colon') {
      if (kind !== K.colon) fail('colon-expected');
      frame.state = 'value'; emit(kind, raw); continue;
    }
    if (frame.state === 'commaOrEnd') {
      if (kind === (frame.kind === 'array' ? K.endArray : K.endObject)) { stack.pop(); emit(kind, raw); continue; }
      if (kind !== K.comma) fail('comma-expected');
      frame.state = frame.kind === 'array' ? 'value' : 'key'; emit(kind, raw); continue;
    }
    if (frame.state === 'valueOrEnd' && kind === K.endArray) { stack.pop(); emit(kind, raw); continue; }
    if (frame.state !== 'value' && frame.state !== 'valueOrEnd') fail('extra-value');
    if (![K.object, K.array, K.string, K.number, K.nil, K.yes, K.no].includes(kind)) fail('value-expected');
    frame.state = frame.kind === 'root' ? 'done' : 'commaOrEnd';
    if (kind === K.object || kind === K.array) {
      const value: Value = kind === K.object ? Object.create(null) : [];
      attach(frame, value);
      stack.push(kind === K.object ? {kind:'object',state:'keyOrEnd',keys:new Set(),...(build?{value}:{})} : {kind:'array',state:'valueOrEnd',...(build?{value}:{})});
    } else if (build) attach(frame, kind === K.string ? scanner.getTokenValue() : kind === K.number ? new NumberText(raw) : kind === K.nil ? null : kind === K.yes);
    emit(kind, raw);
  }
}

/** Iterative writer shared by YAML and XML conversions; bigint is emitted literally. */
export function writeJson(value: Value, indent = '  '): string {
  type Job = { value: Value; depth: number } | string;
  const jobs: Job[] = [{value,depth:0}], out: string[] = [];
  while (jobs.length) {
    const job = jobs.pop()!;
    if (typeof job === 'string') { out.push(job); continue; }
    const {value:v,depth:d} = job;
    if (v instanceof NumberText) out.push(v.raw);
    else if (typeof v === 'bigint') out.push(String(v));
    else if (v === null || typeof v !== 'object') out.push(JSON.stringify(v));
    else {
      const array = Array.isArray(v), entries = Object.entries(v), close = array ? ']' : '}';
      out.push(array ? '[' : '{');
      if (!entries.length) { out.push(close); continue; }
      jobs.push(`\n${indent.repeat(d)}${close}`);
      for (let i = entries.length - 1; i >= 0; i--) {
        const [key,item] = entries[i]!;
        if (i < entries.length - 1) jobs.push(',');
        jobs.push({value:item,depth:d+1});
        jobs.push(`\n${indent.repeat(d+1)}${array ? '' : JSON.stringify(key)+': '}`);
      }
    }
  }
  return out.join('');
}
