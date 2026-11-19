import { describe, expect, it } from 'vitest';
import { applyPatch } from 'diff';
import { detectFileType, selectionKind } from '@repo/core';
import { compareText } from '../src/engine/compare';
import { readText } from '../src/engine/read-text';
import { convertSubtitles } from '../src/engine/subtitles';

describe('text intake', () => {
  it.each([
    ['scene.SRT', 'application/x-subrip'], ['scene.vtt', 'text/vtt'],
    ['changes.patch', 'text/x-diff'], ['changes.diff', 'text/x-diff'],
  ])('detects %s and groups it with text', (name, type) => {
    expect(detectFileType(new Uint8Array(), name)).toBe(type);
    expect(selectionKind(type)).toBe('text');
  });
});

describe('encoding', () => {
  it('distinguishes UTF-16 code units from a NUL character', () => {
    expect(readText(Uint8Array.of(0xff, 0xfe, 0x41, 0, 0x2d, 0x4e))).toMatchObject({
      text: 'A中', label: 'utf-16le', confidence: 100,
    });
    expect(() => readText(Uint8Array.of(0xfe, 0xff, 0, 65, 0, 0))).toThrow(expect.objectContaining({ code: 'not-text' }));
  });
});

describe('subtitle conversion', () => {
  it('keeps payload after a line made empty by removed markup', () => {
    const input = '00:00:01,000 --> 00:00:02,000\nFirst line\n<font color="green">\nSecond line</font>\n';
    const { text } = convertSubtitles(input, 'srt', 'vtt', 0, 1);
    expect(text).toContain('First line\nSecond line');
  });
  it('sorts WebVTT cues after applying the shift in source order', () => {
    const input = 'WEBVTT\n\nfirst\n00:03.000 --> 00:04.000 line:90%\nA\n\nsecond\n00:05.000 --> 00:06.000\nB\n';
    const { text, warnings } = convertSubtitles(input, 'vtt', 'vtt', -3000, 2);
    expect(text).toContain('second\n00:00:02.000 --> 00:00:03.000\nB\n\nfirst\n00:00:03.000 --> 00:00:04.000 line:90%\nA');
    expect(warnings).toEqual([]);
  });
});

describe('comparison exports', () => {
  const options = { ignoreCase: true, ignoreWhitespace: true, ignoreLineEndings: true, context: 0 };
  it('ignores requested changes in the report while preserving an exact patch', () => {
    const original = '  CASE\r\nColor red\r\n';
    const revised = 'case\nColor blue\n';
    const { patch, html } = compareText(original, revised, 'before.txt', 'after.txt', options)!;
    expect(applyPatch(original, patch)).toBe(revised);
    expect(html).not.toContain('CASE');
    expect(html).toContain('<mark>red</mark>');
    expect(html).toContain('<mark>blue</mark>');
  });
  it('keeps EOF markers for the two sides when neither ends with a newline', () => {
    const { patch } = compareText('old', 'new', 'before.txt', 'after.txt', options)!;
    expect(patch.match(/No newline at end of file/g)).toHaveLength(2);
    expect(applyPatch('old', patch)).toBe('new');
  });
  it('checks the logical line limit even when the two files are identical', () => {
    const input = 'x\n'.repeat(200_000) + 'x';
    expect(() => compareText(input, input, 'before.txt', 'after.txt', options)).toThrow(expect.objectContaining({ code: 'file-too-large' }));
  });
});
