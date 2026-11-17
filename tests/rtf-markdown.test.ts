import { expect, it, vi } from 'vitest';
import { MemoryFileStore, StaticEntitlements } from '@repo/core/memory';
import type { EngineContext } from '@repo/core/contract';
import { detectFileType } from '../packages/core/src/detect';
import { engine } from '../packages/tools/doc-text/src/engine';
import { RTF } from '../packages/tools/doc-text/src/engine/markdown';
import { manifest } from '../packages/tools/doc-text/src/manifest';

const context = () => ({ files: new MemoryFileStore(), entitlements: new StaticEntitlements(), capabilities: { tier: 'minimal', supported: [], hardwareConcurrency: 1 }, signal: { aborted: false }, report: vi.fn() }) as unknown as EngineContext;
const latin = (text: string) => Uint8Array.from(text, char => char.charCodeAt(0));
async function convert(source: string | Uint8Array, name = 'Notes.rtf') {
  const ctx = context(), ref = await ctx.files.write(typeof source === 'string' ? latin(source) : source, { name, type: RTF });
  const result = await engine.operations.tomd!({ inputs: [ref], params: {} }, ctx);
  return { text: new TextDecoder().decode(await ctx.files.read(result.outputs[0]!)), output: result.outputs[0]! };
}

// Written by hand in the shape Word saves: a style sheet with heading styles, \pntext list markers, a field and a table.
const word = String.raw`{\rtf1\ansi\ansicpg1252\deff0{\fonttbl{\f0\froman\fcharset0 Times New Roman;}{\f1\fnil\fcharset134 SimSun;}{\f2\fswiss\fcharset204 Arial CYR;}}
{\colortbl;\red0\green0\blue255;}{\stylesheet{\ql\f0\fs24 \snext0 Normal;}{\s1\ql\b\f0\fs32 \sbasedon0 \snext0 heading 1;}{\s2\ql\b\i\f0\fs28 \sbasedon0 \snext0 heading 2;}{\*\cs10 \additive Default Paragraph Font;}}
{\info{\title Secret title}{\author Someone}}{\header \pard Running head\par}
\pard\plain \s1\b\f0\fs32 Field notes\par
\pard\plain \f0\fs24 Water {\b boils} at {\i sea level}, {\b\i always}. Price: \'a35 \emdash  caf\'e9 {\v hidden words}~u8364?9. Braces \{ok\} and a back\\slash.\par
\pard\plain \s2\b\i\f0\fs28 Lists\par
{\pntext\pard\plain\f0 \'b7\tab}\pard\plain \ls1\ilvl0 \f0\fs24 First point\par
{\pntext\pard\plain\f0 \'b7\tab}\pard\plain \ls1\ilvl1 \f0\fs24 Nested point\par
{\listtext\pard\plain 1.\tab}\pard\plain \ls2\ilvl0 \f0\fs24 Step one\par
{\listtext\pard\plain 2.\tab}\pard\plain \ls2\ilvl0 \f0\fs24 Step two\par
\pard\plain \f0\fs24 See {\field{\*\fldinst{ HYPERLINK "https://example.org/a b" }}{\fldrslt{\ul\cf1 the source}}} and {\field{\*\fldinst{ HYPERLINK "javascript:alert(1)" }}{\fldrslt{this}}}. Page {\field{\*\fldinst PAGE}{\fldrslt 3}}.\par
\pard\plain \f1\fs24 \'d6\'d0\'ce\'c4 \f2 \'cf\'f0\'e8\'e2\'e5\'f2 \f0 done\par
{\pict\pngblip\picw10\pich10\bin4 }{\}}{\footnote Footnote words}\pard\plain \f0\fs24 After the picture\line second line\par
\trowd\cellx3000\cellx6000\pard\intbl Name\cell Note\cell\row
\trowd\cellx3000\cellx6000\pard\intbl Pipe | here\cell {\b Bold}\par second\cell\row
\pard\plain \f0\fs24 Closing line.\par}`.replace(/~u/g, '\\u');

it('converts Word-style rich text: heading styles, emphasis, lists, links, code pages and tables', async () => {
  const { text, output } = await convert(word);
  expect(output).toMatchObject({ name: 'Notes.md', type: 'text/markdown' });
  expect(text).toBe([
    '# Field notes', 'Water **boils** at *sea level*, ***always***. Price: £5 — café €9. Braces {ok} and a back\\\\slash.', '## Lists',
    '- First point\n  - Nested point', '1. Step one\n2. Step two',
    'See [the source](https://example.org/a%20b) and this. Page 3.', '中文 Привет done', 'After the picture\\\nsecond line',
    '| Name | Note |\n| --- | --- |\n| Pipe \\| here | **Bold**<br>second |', 'Closing line.',
  ].join('\n\n') + '\n');
  for (const gone of ['Secret title', 'Someone', 'Running head', 'hidden words', 'Footnote words', 'javascript:', 'Times New Roman', 'heading 1', 'Normal']) expect(text).not.toContain(gone);
});
it('reads Unicode escapes with their fallback characters, including pairs beyond the basic plane', async () => {
  const { text } = await convert(String.raw`{\rtf1\ansi\uc1 A~u20013?~u-10179?~u-8704?B{\uc2~u233 ??C}\uc0~u8226 D\par}`.replace(/~u/g, '\\u'));
  expect(text).toBe('A中😀BéC•D\n');
});
it('finds headings by clearly larger type when the file has no heading styles', async () => {
  const { text } = await convert(String.raw`{\rtf1\ansi{\fonttbl\f0\fswiss Helvetica;}\pard\f0\b\fs48 Big title\par\pard\b0\fs24 Body text that is set in the ordinary size and runs on for a while.\par\pard\fs36 Smaller head\par\pard\fs24 More body text in the ordinary size again.\par}`);
  expect(text).toBe('# Big title\n\nBody text that is set in the ordinary size and runs on for a while.\n\n## Smaller head\n\nMore body text in the ordinary size again.\n');
});
it('rejects a file that is not rich text and one nested too deeply', async () => {
  await expect(convert('plain words, not rtf')).rejects.toMatchObject({ code: 'document-invalid' });
  await expect(convert('{\\rtf1' + '{'.repeat(600) + 'x' + '}'.repeat(601))).rejects.toMatchObject({ code: 'document-invalid' });
});
it('recognises rich text by its first bytes and offers it its own action and the mixed action', () => {
  expect(detectFileType(latin('{\\rtf1\\ansi'), 'wrong-name.txt')).toBe(RTF); expect(detectFileType(new Uint8Array(4), 'letter.rtf')).toBe(RTF);
  expect(manifest.actions.find(action => action.id === 'rtf-md')).toMatchObject({ accepts: [RTF], presetId: 'rtf-to-markdown' });
  expect(manifest.actions.find(action => action.id === 'mixed-md')!.accepts).toContain(RTF);
  expect(manifest.presets.find(preset => preset.id === 'convert-to-markdown')!.content.en!.answer).toContain('RTF');
});
