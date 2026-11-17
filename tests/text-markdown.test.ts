import { expect, it, vi } from 'vitest';
import { unzipSync } from 'fflate';
import { MemoryFileStore, StaticEntitlements } from '@repo/core/memory';
import { runEach } from '@repo/core/runtime';
import type { EngineContext } from '@repo/core/contract';
import { detectFileType, matchingActions } from '../packages/core/src/detect';
import { independentFormat, selectionKind } from '../packages/core/src/selection';
import { engine } from '../packages/tools/doc-text/src/engine';
import { manifest } from '../packages/tools/doc-text/src/manifest';

const context = () => ({ files: new MemoryFileStore(), entitlements: new StaticEntitlements(), capabilities: { tier: 'minimal', supported: [], hardwareConcurrency: 1 }, signal: { aborted: false }, report: vi.fn() }) as unknown as EngineContext;
async function convert(source: string | Uint8Array, name: string, type?: string) {
  const ctx = context(), bytes = typeof source === 'string' ? new TextEncoder().encode(source) : source;
  const ref = await ctx.files.write(bytes, { name, type: type ?? detectFileType(bytes, name) });
  const result = await engine.operations.tomd!({ inputs: [ref], params: { mode: 'tomd', source: 'text' } }, ctx);
  return { text: new TextDecoder().decode(await ctx.files.read(result.outputs[0]!)), output: result.outputs[0]!, summary: result.summary };
}
it('passes plain text through, preserving paragraphs, blank lines, whitespace and Markdown characters', async () => {
  const source = '  First *paragraph* <tag> & `tick`.\n\n\nSecond paragraph.  \n\n    indented\n';
  const result = await convert(source, 'Notes.txt');
  expect(result.text).toBe(source);
  expect(result.output).toMatchObject({ name: 'Notes.md', type: 'text/markdown' });
  expect(result.summary).toMatchObject({ preview: source, format: 'md', characters: source.length });
  expect((await convert('no final newline', 'notes.txt')).text).toBe('no final newline');
});
it('normalises CRLF and lone CR without trimming blank lines or indentation', async () => {
  expect((await convert('one\r\n\r\n\r\n  two  \rthree\r\n', 'notes.txt')).text).toBe('one\n\n\n  two  \nthree\n');
  expect((await convert('def f():\r\n    return 1\r\n\r\n', 'a.py')).text).toBe('```python\ndef f():\n    return 1\n\n```\n');
});
it('wraps JSON without parsing or reformatting, even when it is incomplete', async () => {
  expect((await convert('{\n  "answer": 42, "text": "<script> & *"\n}\n', 'a.json')).text).toBe('```json\n{\n  "answer": 42, "text": "<script> & *"\n}\n```\n');
  expect((await convert('{"draft":', 'draft.json')).text).toBe('```json\n{"draft":\n```\n');
});
it.each([
  ['settings.yaml', 'name: tea\n  # comment', 'application/yaml', 'yaml'],
  ['settings.YML', 'enabled: true', 'application/yaml', 'yaml'],
  ['app.js', 'const a = 1;', 'text/javascript', 'javascript'],
  ['view.jsx', 'const View = () => <p>Hello</p>;', 'text/javascript', 'jsx'],
  ['app.ts', 'let a: number = 1;', 'text/typescript', 'typescript'],
  ['view.tsx', 'const View = () => <p>Hello</p>;', 'text/typescript', 'tsx'],
  ['a.PY', 'print("hello")', 'text/x-python', 'python'],
  ['a.rb', 'puts "hello"', 'text/x-ruby', 'ruby'],
  ['a.sh', 'echo hello', 'text/x-shellscript', 'bash'],
  ['a.c', 'int main() {}', 'text/x-c', 'c'],
  ['a.cpp', 'int main() {}', 'text/x-c++', 'cpp'],
  ['a.cs', 'class A {}', 'text/x-csharp', 'csharp'],
  ['a.java', 'class A {}', 'text/x-java-source', 'java'],
  ['a.go', 'package main', 'text/x-go', 'go'],
  ['a.rs', 'fn main() {}', 'text/x-rust', 'rust'],
  ['a.php', '<?php echo "hello";', 'text/x-php', 'php'],
  ['a.swift', 'let a = 1', 'text/x-swift', 'swift'],
  ['a.kt', 'val a = 1', 'text/x-kotlin', 'kotlin'],
  ['a.r', 'x <- 1', 'text/x-r', 'r'],
  ['a.sql', 'SELECT 1;', 'application/sql', 'sql'],
  ['a.css', 'p { color: red; }', 'text/css', 'css'],
  ['a.xml', '<a/>', 'application/xml', 'xml'],
  ['a.toml', 'title = "notes"', 'application/toml', 'toml'],
])('detects %s and emits a labelled block', async (name, source, type, language) => {
  expect(detectFileType(new TextEncoder().encode(source), name)).toBe(type);
  expect((await convert(source, name)).text).toBe('```' + language + '\n' + source + '\n```\n');
  const actions = matchingActions([{ type }], [manifest]);
  expect(actions.some(({ action }) => action.id === 'text-md')).toBe(true);
});
it('uses a fence longer than every run, including backticks away from line starts', async () => {
  expect((await convert('print("` `` ``` ````` ")\n\n', 'ticks.py')).text).toBe('``````python\nprint("` `` ``` ````` ")\n\n``````\n');
  const manyRuns = '`x'.repeat(150_000);
  expect((await convert(manyRuns, 'many.js')).text).toBe('```javascript\n' + manyRuns + '\n```\n');
});
it.each([
  [new Uint8Array([0xff, 0xfe, 0x2d, 0x4e, 0x0d, 0, 0x0a, 0, 0x87, 0x65]), '中文'.split('').join('\n')],
  [new Uint8Array([0xfe, 0xff, 0x4e, 0x2d, 0, 0x0d, 0, 0x0a, 0x65, 0x87]), '中文'.split('').join('\n')],
])('reads UTF-16 with either BOM', async (bytes, expected) => {
  expect((await convert(bytes, 'notes.txt')).text).toBe(expected);
  expect((await convert(bytes, 'notes.py')).text).toBe('```python\n' + expected + '\n```\n');
});
it('strips the UTF-8 BOM and handles empty text and code files', async () => {
  expect((await convert('\ufeffHello', 'notes.txt')).text).toBe('Hello');
  expect((await convert('', 'empty.txt')).text).toBe('');
  expect((await convert('', 'empty.json')).text).toBe('```json\n```\n');
});
it('rejects invalid encodings and an actual file beyond the text content limit', async () => {
  await expect(convert(new Uint8Array([0xc3, 0x28]), 'a.txt')).rejects.toMatchObject({ code: 'invalid-encoding' });
  await expect(convert(new Uint8Array([0xff, 0xfe, 0x41]), 'a.py')).rejects.toMatchObject({ code: 'invalid-encoding' });
  await expect(convert(new Uint8Array(20_000_001), 'large.txt')).rejects.toMatchObject({ code: 'document-limit' });
  const ctx = context(), ref = await ctx.files.write(new Uint8Array(), { name: 'large.txt', type: 'text/plain' });
  const read = vi.spyOn(ctx.files, 'read');
  await expect(engine.operations.tomd!({ inputs: [{ ...ref, bytes: manifest.accepts.maxBytes + 1 }], params: {} }, ctx)).rejects.toMatchObject({ code: 'intake-invalid' });
  expect(read).not.toHaveBeenCalled();
});
it('keeps signature detection ahead of a misleading source file extension and groups source types', () => {
  expect(detectFileType(new TextEncoder().encode('%PDF-1.7'), 'notes.py')).toBe('application/pdf');
  for (const type of ['application/yaml', 'application/javascript', 'application/sql', 'application/xml']) expect(selectionKind(type)).toBe('text');
  // JSON retains its existing table actions as well as the new Markdown action.
  expect(selectionKind('application/json')).toBe('tables');
  expect(independentFormat('doc-text', 'text-md')).toBe('text/markdown');
});
it('offers the mixed action for text, code and documents and converts each with a real ZIP result', async () => {
  const ctx = context(), inputs = [];
  for (const [name, source] of [['notes.txt', 'First\n\nSecond'], ['script.py', 'print("```")'], ['page.html', '<h1>Title</h1>']]) {
    const bytes = new TextEncoder().encode(source);
    inputs.push(await ctx.files.write(bytes, { name: name!, type: detectFileType(bytes, name) }));
  }
  const action = matchingActions(inputs, [manifest]).find(({ action }) => action.id === 'mixed-md')!.action;
  const result = await runEach(engine, { inputs, params: { operation: action.operation, options: action.params } }, ctx);
  expect(result.summary).toMatchObject({ completed: 3, failed: 0 });
  const archive = unzipSync(await ctx.files.read(result.outputs.find(output => output.type === 'application/zip')!));
  expect(Object.keys(archive)).toEqual(['notes.md', 'script.md', 'page.md']);
  expect(new TextDecoder().decode(archive['notes.md'])).toBe('First\n\nSecond');
  expect(new TextDecoder().decode(archive['script.md'])).toBe('````python\nprint("```")\n````\n');
  expect(new TextDecoder().decode(archive['page.md'])).toBe('# Title\n');
  expect(matchingActions(inputs.slice(0, 2), [manifest]).map(({ action }) => action.id)).toEqual(['mixed-md', 'text-md']);
  const page = manifest.presets.find(preset => preset.id === 'text-to-markdown')!;
  expect(page.content.en).toMatchObject({ title: 'Text to Markdown', steps: expect.any(Array), faq: expect.any(Array), answer: expect.stringContaining('JSON') });
});
