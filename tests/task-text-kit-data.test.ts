// Planner's acceptance test for text-kit (JSON, YAML, XML). Inputs are written here by hand, not by the code under test.
import { describe, expect, it } from 'vitest';
import { engine } from '../packages/tools/text-kit/src/engine/index';
import { manifest } from '../packages/tools/text-kit/src/manifest';
import { MemoryFileStore, RejectingAssetLoader, StaticEntitlements } from '../packages/core/src/platform/memory';
import type { EngineContext, JsonValue } from '../packages/core/src/contract';

function context(): EngineContext {
  return { files: new MemoryFileStore(), assets: new RejectingAssetLoader(), entitlements: new StaticEntitlements(), capabilities: { supported: [], tier: 'minimal', hardwareConcurrency: 1 }, signal: { aborted: false }, report() {} } as unknown as EngineContext;
}
const encode = (text: string) => new TextEncoder().encode(text);
async function run(operation: string, input: string | Uint8Array, type: string, name: string, params: Record<string, JsonValue> = {}) {
  const ctx = context();
  const ref = await ctx.files.write(typeof input === 'string' ? encode(input) : input, { type, name });
  const result = await engine.operations[operation]!({ inputs: [ref], params }, ctx);
  const texts = await Promise.all(result.outputs.map(async out => new TextDecoder().decode(await ctx.files.read(out))));
  return { result, text: texts[0] ?? '', texts };
}
const json = (input: string | Uint8Array, params: Record<string, JsonValue> = {}) => run('json', input, 'application/json', 'data.json', params);
const yamlToJson = (input: string, params: Record<string, JsonValue> = {}) => run('yaml-json', input, 'application/yaml', 'config.yaml', params);
const jsonToYaml = (input: string, params: Record<string, JsonValue> = {}) => run('json-yaml', input, 'application/json', 'data.json', params);
const xml = (input: string | Uint8Array, params: Record<string, JsonValue> = {}) => run('xml', input, 'application/xml', 'doc.xml', params);
const xmlToJson = (input: string, params: Record<string, JsonValue> = {}) => run('xml-json', input, 'application/xml', 'doc.xml', params);
const jsonToXml = (input: string, params: Record<string, JsonValue> = {}) => run('json-xml', input, 'application/json', 'data.json', params);

describe('JSON', () => {
  const big = '{"id":12345678901234567890,"price":1.10,"s":"\\u4e2d","list":[1,2,{"x":null}]}';
  it('format keeps number literals and escapes exactly, two-space indent by default', async () => {
    const { text, result } = await json(big, { jsonMode: 'format' });
    expect(text).toContain('12345678901234567890');
    expect(text).toContain('1.10');
    expect(text).toContain('"\\u4e2d"');
    expect(text).toContain('\n  "id": 12345678901234567890,');
    expect(result.outputs[0]!.name).toBe('data.json');
    expect(JSON.parse(text)).toEqual(JSON.parse(big));
  });
  it('indent 4 and tab', async () => {
    expect((await json(big, { jsonMode: 'format', indent: '4' })).text).toContain('\n    "id"');
    expect((await json(big, { jsonMode: 'format', indent: 'tab' })).text).toContain('\n\t"id"');
  });
  it('minify removes whitespace between tokens only', async () => {
    const { text } = await json('{ "a" : [ 1 , 2 ] ,\n "b" : "x  y" , "n": 1.10 }', { jsonMode: 'minify' });
    expect(text).toBe('{"a":[1,2],"b":"x  y","n":1.10}');
  });
  it('a syntax error is reported with a 1-based line and column', async () => {
    await expect(json('{\n  "a": 1\n  "b": 2\n}', { jsonMode: 'format' })).rejects.toMatchObject({ code: 'invalid-json', detail: { line: 3, col: 3 } });
  });
  it.each([
    ['trailing comma', '{"a":1,}'], ['comment', '{"a":1 // note\n}'], ['single quotes', "{'a':1}"],
    ['two values', '{} {}'], ['empty', ''], ['leading zero', '[01]'], ['NaN', '[NaN]'],
  ])('rejects %s', async (_name, input) => {
    await expect(json(input, { jsonMode: 'format' })).rejects.toMatchObject({ code: 'invalid-json' });
  });
  it('accepts a top-level scalar', async () => {
    expect((await json('"just a string"', { jsonMode: 'format' })).text.trim()).toBe('"just a string"');
  });
  it('validate gives a summary and no file, for valid and invalid input', async () => {
    const ok = await json('{"a":1,"a":2}', { jsonMode: 'validate' });
    expect(ok.result.outputs).toHaveLength(0);
    expect(ok.result.summary).toMatchObject({ valid: true, duplicateKeys: 1 });
    const bad = await json('[1,\n2,,3]', { jsonMode: 'validate' });
    expect(bad.result.outputs).toHaveLength(0);
    expect(bad.result.summary).toMatchObject({ valid: false, errors: [{ line: 2, code: expect.any(String) }] });
  });
  it('duplicate keys warn with a count when formatting', async () => {
    const { result } = await json('{"a":1,"a":2,"b":{"c":1,"c":2}}', { jsonMode: 'format' });
    expect(result.warnings).toContainEqual(expect.objectContaining({ code: 'duplicate-keys', detail: expect.objectContaining({ count: 2 }) }));
  });
  it('100,000 levels of nesting format without a stack error', async () => {
    const deep = '['.repeat(100000) + ']'.repeat(100000);
    const { text } = await json(deep, { jsonMode: 'minify' });
    expect(text).toBe(deep);
  });
  it('a UTF-8 BOM is accepted and not written back', async () => {
    const bytes = new Uint8Array([0xef, 0xbb, 0xbf, ...encode('{"a":"中"}')]);
    const { text } = await json(bytes, { jsonMode: 'minify' });
    expect(text).toBe('{"a":"中"}');
  });
});

describe('YAML to JSON', () => {
  it('YAML 1.2 by default keeps NO, yes and on as strings; 1.1 makes them booleans', async () => {
    const source = 'a: NO\nb: yes\nc: on\nd: plain\n';
    expect(JSON.parse((await yamlToJson(source)).text)).toEqual({ a: 'NO', b: 'yes', c: 'on', d: 'plain' });
    expect(JSON.parse((await yamlToJson(source, { yamlVersion: '1.1' })).text)).toEqual({ a: false, b: true, c: true, d: 'plain' });
  });
  it('keeps 20-digit integers exactly', async () => {
    const { text } = await yamlToJson('id: 12345678901234567890\nname: x\n');
    expect(text).toContain('12345678901234567890');
    expect(text).not.toContain('12345678901234567000');
  });
  it('an alias bomb is refused', async () => {
    const bomb = ['a: &a ["x","x","x","x","x","x","x","x","x"]', ...'bcdefgh'.split('').map((key, i) => `${key}: &${key} [${Array(9).fill(`*${'abcdefgh'[i]}`).join(',')}]`)].join('\n');
    await expect(yamlToJson(bomb)).rejects.toMatchObject({ code: 'yaml-limit' });
  });
  it('duplicate keys are an error with a line', async () => {
    await expect(yamlToJson('a: 1\nb: 2\na: 3\n')).rejects.toMatchObject({ code: 'invalid-yaml', detail: expect.objectContaining({ line: 3 }) });
  });
  it('several documents become an array, with a warning', async () => {
    const { text, result } = await yamlToJson('a: 1\n---\nb: 2\n');
    expect(JSON.parse(text)).toEqual([{ a: 1 }, { b: 2 }]);
    expect(result.warnings?.map(w => w.code)).toContain('multiple-documents');
  });
  it('unknown tags become plain values, with a warning', async () => {
    const { text, result } = await yamlToJson('Bucket: !Ref MyBucket\n');
    expect(JSON.parse(text)).toEqual({ Bucket: 'MyBucket' });
    expect(result.warnings?.map(w => w.code)).toContain('unknown-tags');
  });
  it('files over the YAML limit are refused before parsing', async () => {
    const huge = 'k: ' + 'x'.repeat(manifest.freeLimits.yamlBytes! + 10) + '\n';
    await expect(yamlToJson(huge)).rejects.toMatchObject({ code: 'file-too-large' });
  });
});

describe('JSON to YAML', () => {
  it('quotes strings that would read as other types, keeps big integers, no folding', async () => {
    const long = 'word '.repeat(60).trim();
    const { text } = await jsonToYaml(JSON.stringify({ a: 'yes', b: '0123', c: 'null', long }).replace('}', ',"d":12345678901234567890}'));
    expect(text).toMatch(/^a: ["']yes["']$/m);
    expect(text).toMatch(/^b: ["']0123["']$/m);
    expect(text).toMatch(/^c: ["']null["']$/m);
    expect(text).toMatch(/^d: 12345678901234567890$/m);
    expect(text).toContain(`long: ${long}\n`);
  });
  it('JSON → YAML → JSON round-trips', async () => {
    const source = '{"n":12345678901234567890,"f":1.5,"t":true,"z":null,"s":"multi\\nline","arr":[1,"2",{"k":[]}],"empty":{}}';
    const yamlText = (await jsonToYaml(source)).text;
    const back = (await yamlToJson(yamlText)).text;
    expect((await json(back, { jsonMode: 'minify' })).text).toBe(source);
  });
});

describe('XML', () => {
  it('a malformed document is reported with its line', async () => {
    await expect(xml('<a>\n  <b></a>', { xmlMode: 'format' })).rejects.toMatchObject({ code: 'invalid-xml', detail: expect.objectContaining({ line: 2 }) });
  });
  it('formatting keeps mixed content, CDATA, comments, processing instructions and preserved space', async () => {
    const source = '<?xml version="1.0"?><doc><?pi data?><!-- note --><p>one <b>two</b> three</p><c><![CDATA[x < y]]></c><pre xml:space="preserve">  a\n   b  </pre></doc>';
    const { text } = await xml(source, { xmlMode: 'format' });
    expect(text).toContain('<p>one <b>two</b> three</p>');
    expect(text).toContain('<![CDATA[x < y]]>');
    expect(text).toContain('<!-- note -->');
    expect(text).toContain('<?pi data?>');
    expect(text).toContain('<pre xml:space="preserve">  a\n   b  </pre>');
    expect(text).toMatch(/\n  <p>/);
    expect((await xml(source, { xmlMode: 'format', keepComments: false })).text).not.toContain('note');
  });
  it('validate gives a summary and no file', async () => {
    const good = await xml('<a><b/></a>', { xmlMode: 'validate' });
    expect(good.result.outputs).toHaveLength(0);
    expect(good.result.summary).toMatchObject({ valid: true });
    const bad = await xml('<a>\n<b>\n</a>', { xmlMode: 'validate' });
    expect(bad.result.summary).toMatchObject({ valid: false });
  });
  it('entity expansion and external entities are refused without expanding', async () => {
    const laughs = '<?xml version="1.0"?><!DOCTYPE lolz [<!ENTITY lol "lol"><!ENTITY lol2 "&lol;&lol;&lol;&lol;&lol;&lol;&lol;&lol;&lol;&lol;"><!ENTITY lol3 "&lol2;&lol2;&lol2;&lol2;&lol2;&lol2;&lol2;&lol2;&lol2;&lol2;">]><lolz>&lol3;</lolz>';
    await expect(xml(laughs, { xmlMode: 'format' })).rejects.toMatchObject({ code: 'xml-entities' });
    await expect(xml('<!DOCTYPE a [<!ENTITY x SYSTEM "file:///etc/passwd">]><a>&x;</a>', { xmlMode: 'format' })).rejects.toMatchObject({ code: 'xml-entities' });
  });
  it('character references come out as characters', async () => {
    expect((await xml('<a>&#x4e2d;&amp;&lt;</a>', { xmlMode: 'minify' })).text).toContain('<a>中&amp;&lt;</a>');
  });
  it('the declared legacy encoding is honoured', async () => {
    const gbk = new Uint8Array([...encode('<?xml version="1.0" encoding="GB2312"?><a>'), 0xd6, 0xd0, ...encode('</a>')]);
    expect((await xml(gbk, { xmlMode: 'minify' })).text).toContain('<a>中</a>');
  });
});

describe('XML and JSON', () => {
  it('simple style: @attributes, arrays for repeats, text kept as strings', async () => {
    const { text } = await xmlToJson('<r id="1"><i>a</i><i>b</i><n>007</n><e k="v">t</e></r>', { xmlStyle: 'simple' });
    expect(JSON.parse(text)).toEqual({ r: { '@id': '1', i: ['a', 'b'], n: '007', e: { '@k': 'v', '#text': 't' } } });
  });
  it('arrays: always puts every child element in an array', async () => {
    const { text } = await xmlToJson('<r><i>a</i></r>', { xmlStyle: 'simple', arrays: 'always' });
    expect(JSON.parse(text)).toEqual({ r: { i: ['a'] } });
  });
  it('element names like __proto__ and constructor are safe', async () => {
    const { text } = await xmlToJson('<constructor><__proto__>x</__proto__></constructor>', { xmlStyle: 'simple' });
    expect(text).toContain('__proto__');
    expect(({} as Record<string, unknown>).x).toBeUndefined();
    expect(JSON.parse(text).constructor['__proto__']).toBe('x');
  });
  it('jsonml style round-trips mixed content', async () => {
    const source = '<doc a="1"><p>one <b>two</b> three</p><!-- c --><q/></doc>';
    const viaJson = (await xmlToJson(source, { xmlStyle: 'jsonml' })).text;
    expect(JSON.parse(viaJson)[0]).toBe('doc');
    const back = (await jsonToXml(viaJson, { xmlStyle: 'jsonml' })).text;
    expect((await xml(back, { xmlMode: 'minify', keepComments: false })).text).toBe((await xml(source, { xmlMode: 'minify', keepComments: false })).text);
  });
  it('JSON to XML refuses names that are not valid XML, with the JSON path', async () => {
    await expect(jsonToXml('{"root":{"ok":"x","1bad":"y"}}', { xmlStyle: 'simple' })).rejects.toMatchObject({ code: 'xml-name', detail: expect.objectContaining({ path: expect.stringContaining('1bad') }) });
  });
  it('JSON to XML simple style writes attributes, repeats and text', async () => {
    const { text } = await jsonToXml('{"r":{"@id":"1","i":["a","b"],"e":{"@k":"v","#text":"t & u"}}}', { xmlStyle: 'simple' });
    const min = (await xml(text, { xmlMode: 'minify' })).text;
    expect(min).toContain('<r id="1"><i>a</i><i>b</i><e k="v">t &amp; u</e></r>');
  });
});

describe('manifest', () => {
  const slugs = ['json-formatter', 'json-validator', 'minify-json', 'yaml-to-json', 'json-to-yaml', 'xml-formatter', 'xml-to-json', 'json-to-xml'];
  it.each(slugs)('landing page %s has its own copy', slug => {
    const preset = manifest.presets.find(p => p.slug === slug);
    expect(preset, slug).toBeDefined();
    const content = preset!.content.en!;
    expect(content.title && content.h1 && content.description && content.answer).toBeTruthy();
    expect(content.steps?.length).toBeGreaterThanOrEqual(3);
    expect(content.faq?.length).toBeGreaterThanOrEqual(3);
  });
  it('declares its network use and every dependency', () => {
    expect(manifest.network).toBe('none');
    const names = manifest.dependencies.map(d => d.name);
    for (const name of ['yaml', 'saxes', 'jsonc-parser']) expect(names).toContain(name);
    expect(manifest.benchmarks).toEqual([]);
  });
});
