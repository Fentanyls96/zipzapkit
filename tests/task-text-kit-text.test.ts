// Planner's acceptance test for text-kit: subtitles, text encodings, comparing two files.
// Legacy-encoded samples are built here from the WHATWG decoders (TextDecoder) alone, not by the code under test.
import { describe, expect, it } from 'vitest';
import { applyPatch } from 'diff';
import { engine } from '../packages/tools/text-kit/src/engine/index';
import { manifest } from '../packages/tools/text-kit/src/manifest';
import { MemoryFileStore, RejectingAssetLoader, StaticEntitlements } from '../packages/core/src/platform/memory';
import type { EngineContext, JsonValue } from '../packages/core/src/contract';

function context(): EngineContext {
  return { files: new MemoryFileStore(), assets: new RejectingAssetLoader(), entitlements: new StaticEntitlements(), capabilities: { supported: [], tier: 'minimal', hardwareConcurrency: 1 }, signal: { aborted: false }, report() {} } as unknown as EngineContext;
}
const utf8 = (text: string) => new TextEncoder().encode(text);
const read = (bytes: Uint8Array) => new TextDecoder().decode(bytes);
async function run(operation: string, files: [string | Uint8Array, string, string][], params: Record<string, JsonValue> = {}) {
  const ctx = context();
  const inputs = [];
  for (const [data, type, name] of files) inputs.push(await ctx.files.write(typeof data === 'string' ? utf8(data) : data, { type, name }));
  const result = await engine.operations[operation]!({ inputs, params }, ctx);
  const outputs = await Promise.all(result.outputs.map(async ref => ({ ref, bytes: await ctx.files.read(ref) })));
  return { result, outputs, text: outputs[0] ? read(outputs[0].bytes) : '' };
}
const srt = (data: string | Uint8Array, params: Record<string, JsonValue> = {}) => run('subtitles', [[data, 'application/x-subrip', 'film.srt']], params);
const vtt = (data: string, params: Record<string, JsonValue> = {}) => run('subtitles', [[data, 'text/vtt', 'film.vtt']], params);

/** Encoder for a legacy encoding, built by decoding every 1- and 2-byte sequence. */
function encoderFor(label: string) {
  const decoder = new TextDecoder(label, { fatal: true }), map = new Map<string, number[]>();
  for (let a = 0; a < 256; a++) {
    try { const ch = decoder.decode(new Uint8Array([a])); if (!map.has(ch)) map.set(ch, [a]); } catch { /* lead byte */ }
    for (let b = 0x30; b < 256; b++) try { const ch = decoder.decode(new Uint8Array([a, b])); if ([...ch].length === 1 && !map.has(ch)) map.set(ch, [a, b]); } catch { /* invalid pair */ }
  }
  return (text: string) => new Uint8Array([...text].flatMap(ch => { const bytes = map.get(ch); if (!bytes) throw new Error(`${label} cannot encode ${ch}`); return bytes; }));
}

describe('subtitles', () => {
  const crlf = '﻿1\r\n00:00:01,000 --> 00:00:02,500\r\n<i>Hello</i> & <font color="red">red</font>\r\n\r\n2\r\n00:00:03,000 --> 00:00:04,000\r\nA --> B < C\r\n\r\n3\r\n00:00:05,000 --> 00:00:06,000\r\nLine one\r\nLine two\r\n\r\n4\r\n00:00:07,000 --> 00:00:08,000\r\nLast';
  it('SRT to VTT keeps every cue, escapes text and drops unsupported tags with a warning', async () => {
    const { text, result, outputs } = await srt(crlf, { subFormat: 'vtt' });
    expect(text.startsWith('WEBVTT')).toBe(true);
    expect(outputs[0]!.ref.name).toBe('film.vtt');
    expect(text.match(/-->/g)!.length).toBe(4);
    expect(text).toContain('00:00:01.000 --> 00:00:02.500');
    expect(text).toContain('<i>Hello</i> &amp; red');
    expect(text).not.toContain('<font');
    expect(text).toContain('A --&gt; B &lt; C');
    expect(text).toContain('Line one\nLine two');
    expect(text).toContain('Last');
    expect(result.warnings?.length).toBeGreaterThan(0);
  });
  it('accepts a dot before the milliseconds', async () => {
    const { text } = await srt('1\n00:00:01.000 --> 00:00:02.000\nx\n', { subFormat: 'vtt' });
    expect(text).toContain('00:00:01.000 --> 00:00:02.000');
  });
  it('VTT to SRT drops STYLE, REGION, NOTE and cue settings, accepts hour-less times and renumbers', async () => {
    const source = 'WEBVTT - title\n\nSTYLE\n::cue { color: red }\n\nNOTE a comment\n\nREGION\nid:r1\n\n00:01.000 --> 00:02.000 align:start\n<v Mary>Hi</v>\n\nid2\n01:00:00.000 --> 01:00:01.500\nBye\n';
    const { text, result, outputs } = await vtt(source, { subFormat: 'srt' });
    expect(outputs[0]!.ref.name).toBe('film.srt');
    expect(text).toMatch(/^1\r?\n00:00:01,000 --> 00:00:02,000\r?\n/);
    expect(text).toMatch(/\r?\n2\r?\n01:00:00,000 --> 01:00:01,500\r?\nBye/);
    expect(text).toContain('Hi');
    expect(text).not.toMatch(/<v|align:|::cue|NOTE|REGION|STYLE/);
    expect(result.warnings?.length).toBeGreaterThan(0);
  });
  it('shifting earlier removes cues that end at or before zero, clamps starts and never writes a negative time', async () => {
    const source = '1\n00:00:00,200 --> 00:00:01,200\nA\n\n2\n00:00:01,000 --> 00:00:02,500\nB\n\n3\n00:00:10,000 --> 00:00:11,000\nC\n';
    const { text, result } = await srt(source, { subFormat: 'same', shiftMs: -1500 });
    expect(text).not.toContain('A\n');
    expect(text).toMatch(/^1\r?\n00:00:00,000 --> 00:00:01,000\r?\nB/);
    expect(text).toContain('00:00:08,500 --> 00:00:09,500');
    expect(text).not.toMatch(/-\d|\d-[^-]/);
    expect(result.warnings).toContainEqual(expect.objectContaining({ code: 'removed-cues', detail: expect.objectContaining({ count: 1 }) }));
  });
  it('fromCue shifts only that cue and later ones', async () => {
    const source = '1\n00:00:01,000 --> 00:00:02,000\nA\n\n2\n00:00:03,000 --> 00:00:04,000\nB\n\n3\n00:00:05,000 --> 00:00:06,000\nC\n';
    const { text } = await srt(source, { subFormat: 'same', shiftMs: 1000, fromCue: 3 });
    expect(text).toContain('00:00:01,000 --> 00:00:02,000');
    expect(text).toContain('00:00:03,000 --> 00:00:04,000');
    expect(text).toContain('00:00:06,000 --> 00:00:07,000');
  });
});

describe('text to UTF-8', () => {
  const samples: [string, string][] = [
    ['gbk', '这是一个用于检测编码的中文样本文件，包含常见的汉字和标点符号。我们希望转换后的文字与原文完全一致，没有乱码。'],
    ['big5', '這是一個用於檢測編碼的繁體中文樣本檔案，包含常見的漢字與標點符號。我們希望轉換後的文字與原文完全一致。'],
    ['shift_jis', 'これは文字コードを判定するための日本語のサンプルです。変換後の文章が元の文章と同じであることを確認します。'],
    ['euc-kr', '이것은 문자 인코딩을 감지하기 위한 한국어 예제 파일입니다. 변환된 텍스트가 원문과 같아야 합니다.'],
    ['windows-1252', 'Él está aquí: café, niño, façade, crème brûlée, déjà vu, naïve señor, über straße, garçon à côté.'],
    ['windows-1251', 'Это пример текста на русском языке для проверки определения кодировки. Текст после преобразования совпадает.'],
  ];
  it.each(samples)('%s is detected and converted to the original text', async (label, source) => {
    const bytes = encoderFor(label)(source);
    const { text, outputs } = await run('encoding', [[bytes, 'text/plain', 'notes.txt']], { sourceEncoding: 'auto' });
    expect(text).toBe(source);
    expect(outputs[0]!.ref.name).toBe('notes.txt');
    expect(Array.from(outputs[0]!.bytes.slice(0, 3))).not.toEqual([0xef, 0xbb, 0xbf]);
  });
  it('a chosen encoding overrides detection', async () => {
    const source = samples[0]![1];
    const { text } = await run('encoding', [[encoderFor('gbk')(source), 'text/plain', 'a.txt']], { sourceEncoding: 'gbk' });
    expect(text).toBe(source);
  });
  it('a very short file converts with a low-confidence warning and alternatives', async () => {
    const { result } = await run('encoding', [[encoderFor('gbk')('中文乱码测试'), 'text/plain', 'short.txt']], { sourceEncoding: 'auto' });
    expect(result.warnings?.map(w => w.code)).toContain('low-confidence');
    expect(JSON.stringify(result.summary)).toMatch(/alternatives/);
  });
  it('a file with a NUL byte is not text', async () => {
    await expect(run('encoding', [[new Uint8Array([65, 0, 66, 67]), 'text/plain', 'x.txt']], { sourceEncoding: 'auto' })).rejects.toMatchObject({ code: 'not-text' });
  });
  it('encodings browsers cannot decode are refused', async () => {
    await expect(run('encoding', [[utf8('abc'), 'text/plain', 'x.txt']], { sourceEncoding: 'utf-32' })).rejects.toMatchObject({ code: 'encoding-unsupported' });
  });
  it('BOM and line endings follow the options; CSV keeps its type and name', async () => {
    const source = 'name,city\nÁlvaro,Málaga\n';
    const { outputs } = await run('encoding', [[encoderFor('windows-1252')(source), 'text/csv', 'people.csv']], { sourceEncoding: 'windows-1252', bom: true, lineEndings: 'crlf' });
    expect(outputs[0]!.ref.name).toBe('people.csv');
    expect(Array.from(outputs[0]!.bytes.slice(0, 3))).toEqual([0xef, 0xbb, 0xbf]);
    expect(read(outputs[0]!.bytes.slice(3))).toBe('name,city\r\nÁlvaro,Málaga\r\n');
  });
});

describe('compare two files', () => {
  const compare = (a: string, b: string, params: Record<string, JsonValue> = {}, names = ['a.txt', 'b.txt']) =>
    run('compare', [[a, 'text/plain', names[0]!], [b, 'text/plain', names[1]!]], params);
  it('gives a unified patch that turns the first file into the second, and an HTML report', async () => {
    const a = 'one\ntwo\nthree\n', b = 'one\n2\nthree\nfour\n';
    const { outputs } = await compare(a, b);
    const patch = outputs.find(o => o.ref.name === 'a-vs-b.patch')!, html = outputs.find(o => o.ref.name === 'a-vs-b.html')!;
    expect(patch && html).toBeTruthy();
    expect(applyPatch(a, read(patch.bytes))).toBe(b);
  });
  it('the report escapes content, carries no script and forbids loading anything', async () => {
    const { outputs } = await compare('safe\n', '<script>alert(1)</script></style><img src=x onerror=alert(2)>\n');
    const html = read(outputs.find(o => o.ref.name.endsWith('.html'))!.bytes);
    expect(html).toContain('&lt;script&gt;');
    expect(html).not.toMatch(/<script|<img|onerror=/i);
    expect(html).toMatch(/Content-Security-Policy[^>]*default-src 'none'/);
  });
  it('identical files give no files and say so', async () => {
    const { outputs, result } = await compare('same\n', 'same\n');
    expect(outputs).toHaveLength(0);
    expect(result.summary).toMatchObject({ identical: true });
  });
  it('line endings are ignored by default and compared when asked', async () => {
    expect((await compare('a\r\nb\r\n', 'a\nb\n')).result.summary).toMatchObject({ identical: true });
    expect((await compare('a\r\nb\r\n', 'a\nb\n', { ignoreLineEndings: false })).outputs.length).toBeGreaterThan(0);
  });
  it('a missing final newline is marked in the patch', async () => {
    const { outputs } = await compare('x\ny\n', 'x\nz');
    expect(read(outputs.find(o => o.ref.name.endsWith('.patch'))!.bytes)).toContain('\\ No newline at end of file');
  });
  it('two unrelated large files end with too-different, no partial output', async () => {
    const a = Array.from({ length: 200000 }, (_, i) => `alpha ${i * 7919 % 100003}`).join('\n');
    const b = Array.from({ length: 200000 }, (_, i) => `beta ${i * 104729 % 99991}`).join('\n');
    await expect(compare(a, b)).rejects.toMatchObject({ code: 'too-different' });
  }, 60000);
  it('files over the size limit are refused', async () => {
    await expect(compare('x'.repeat(manifest.freeLimits.compareBytes! + 1), 'y')).rejects.toMatchObject({ code: 'file-too-large' });
  });
});

describe('manifest', () => {
  it.each(['srt-to-vtt', 'vtt-to-srt', 'shift-subtitle-timing', 'convert-to-utf8', 'csv-utf8-for-excel', 'compare-text-files'])('landing page %s', slug => {
    const preset = manifest.presets.find(p => p.slug === slug);
    expect(preset, slug).toBeDefined();
    expect(preset!.content.en!.faq!.length).toBeGreaterThanOrEqual(3);
    expect(preset!.content.en!.answer).toBeTruthy();
  });
  it('declares chardet and diff', () => {
    const names = manifest.dependencies.map(d => d.name);
    expect(names).toEqual(expect.arrayContaining(['chardet', 'diff']));
  });
});
