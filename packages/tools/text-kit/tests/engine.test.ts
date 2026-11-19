import { readFile } from 'node:fs/promises';
import { describe, expect, it, vi } from 'vitest';
import { unzipSync } from 'fflate';
import { detectFileType, validateManifest } from '@repo/core';
import { MemoryFileStore, RejectingAssetLoader, StaticEntitlements } from '@repo/core/memory';
import { runEach } from '@repo/core/runtime';
import type { EngineContext, JsonValue } from '@repo/core/contract';
import { engine } from '../src/engine/index';
import { manifest, engineErrorCodes } from '../src/manifest';
const encode=(s:string)=>new TextEncoder().encode(s);
function setup():EngineContext{return {files:new MemoryFileStore(),assets:new RejectingAssetLoader(),entitlements:new StaticEntitlements(),capabilities:{supported:[],tier:'minimal',hardwareConcurrency:1},signal:{aborted:false},report:vi.fn()};}
async function run(operation:string,source:string|Uint8Array,params:Record<string,JsonValue>={},ctx=setup()){
  const type=manifest.operations.find(op=>op.id===operation)!.input[0]!,input=await ctx.files.write(typeof source==='string'?encode(source):source,{type,name:'example.'+(type==='application/yaml'?'yaml':type==='application/xml'?'xml':'json')});
  const result=await engine.operations[operation]!({inputs:[input],params},ctx);
  return {result,text:result.outputs[0]?new TextDecoder().decode(await ctx.files.read(result.outputs[0])):'',ctx};
}
const fixture=async(name:string)=>new Uint8Array(await readFile(new URL('../fixtures/'+name,import.meta.url)));

describe('strict JSON and safe conversion',()=>{
  it.each(['[1,]','{"a":1,}','/*x*/null','[Infinity]','[+1]','[.1]','[1.]','[1e]','[0x10]','[00]','["\u0000"]','["\t"]','["\\x20"]','["\\u123x"]','"unterminated','{}[]','\u00a0null'])('refuses invalid JSON %j',async source=>{
    await expect(run('json',source)).rejects.toMatchObject({code:'invalid-json',detail:{line:expect.any(Number),col:expect.any(Number),reason:expect.any(String)}});
  });
  it.each(['null','false','-0','1e9999','"\u2028"','{"constructor":1,"__proto__":2}'])('allows a strict scalar or object %j',async source=>expect((await run('json',source,{jsonMode:'minify'})).text).toBe(source));
  it('reads both UTF-16 BOM byte orders without writing a BOM',async()=>{
    const source='{"word":"中😀"}';
    for(const little of [true,false]){
      const bytes=new Uint8Array(2+source.length*2);bytes.set(little?[255,254]:[254,255]);const view=new DataView(bytes.buffer);
      for(let i=0;i<source.length;i++)view.setUint16(2+i*2,source.charCodeAt(i),little);
      expect((await run('json',bytes,{jsonMode:'minify'})).text).toBe(source);
    }
  });
  it('counts equivalent escaped keys and scopes duplicates to each object',async()=>{
    const {result}=await run('json','{"a":0,"\\u0061":1,"b":{"a":2},"c":{"a":3}}');
    expect(result.warnings).toEqual([{code:'duplicate-keys',detail:{count:1}}]);
  });
  it('keeps the handwritten number literals and escapes',async()=>{
    const {text}=await run('json',await fixture('literals.json'),{jsonMode:'minify'});
    expect(text).toContain('12345678901234567890');expect(text).toContain('1.10');expect(text).toContain('"\\u4e2d"');expect(text).toContain('a\\/b');expect(JSON.parse(text)['__proto__'].constructor).toBe('plain key');
  });
});
describe('YAML conversion boundaries',()=>{
  it('does not log warnings or execute unknown scalar, mapping or sequence tags',async()=>{
    const warn=vi.spyOn(console,'warn'),log=vi.spyOn(console,'log');
    try{
      const {result,text}=await run('yaml-json','a: !Ref Thing\nb: !Sub [one, two]\nc: !!js/function "function () { return 1 }"\n');
      expect(JSON.parse(text)).toEqual({a:'Thing',b:['one','two'],c:'function () { return 1 }'});expect(result.warnings).toEqual([{code:'unknown-tags'}]);expect(warn).not.toHaveBeenCalled();expect(log).not.toHaveBeenCalled();
    }finally{warn.mockRestore();log.mockRestore();}
  });
  it('quotes ambiguous strings as both keys and values, and never folds long lines',async()=>{
    const source='{"yes":"no","on":"null","0123":"1e3","tilde":"~","off":"off"}';
    const {text}=await run('json-yaml',source,{indent:'tab'});
    expect(text).toMatch(/['"]yes['"]: ['"]no['"]/);expect(text).toMatch(/['"]on['"]: ['"]null['"]/);
    expect(JSON.parse((await run('yaml-json',text,{yamlVersion:'1.1'})).text)).toEqual(JSON.parse(source));
  });
  it('keeps dangerous-looking keys ordinary in both directions',async()=>{
    const {text}=await run('yaml-json','__proto__: safe\nconstructor: plain\n');
    expect(JSON.parse(text)['__proto__']).toBe('safe');expect(JSON.parse(text).constructor).toBe('plain');expect(({} as Record<string,unknown>).safe).toBeUndefined();
  });
  it('allows 200 collection levels and refuses the next',async()=>{
    expect((await run('yaml-json','['.repeat(200)+'0'+']'.repeat(200))).result.outputs).toHaveLength(1);
    await expect(run('yaml-json','['.repeat(201)+'0'+']'.repeat(201))).rejects.toMatchObject({code:'too-deep'});
  });
  it.each(['a: &a [*a]','a: 1\na: 2','a: [unterminated'])('refuses cycles, duplicate keys or syntax errors: %s',async source=>{
    await expect(run('yaml-json',source)).rejects.toMatchObject({code:source.includes('&a')?'yaml-limit':'invalid-yaml'});
  });
});
describe('XML structure and text',()=>{
  it('keeps the handwritten mixed content, PI, CDATA and preserved spaces',async()=>{
    const {text}=await run('xml',await fixture('content.xml'));
    expect(text).toContain('<p>one <b>two</b> three</p>');expect(text).toContain('<?view exact  spacing?>');expect(text).toContain('<![CDATA[x < y]]>');expect(text).toContain('<pre xml:space="preserve">  a\n   b  </pre>');expect(text).toContain('id="007"');
  });
  it.each(['<r>&undefined;</r>','<!DOCTYPE r [<!ENTITY unused "x">]><r/>','<!DOCTYPE r [<!ENTITY % remote SYSTEM "https://invalid.example/entity">%remote;]><r/>'])('rejects entities before producing output',async source=>{
    await expect(run('xml',source)).rejects.toMatchObject({code:'xml-entities'});
  });
  it.each(['<r><a></r>','<r a="x" a="y"/>','<r/>trailing','<r>&#0;</r>','<r>&#xD800;</r>',''])('refuses malformed XML without repair: %s',async source=>{
    await expect(run('xml',source)).rejects.toMatchObject({code:'invalid-xml',detail:{line:expect.any(Number),col:expect.any(Number)}});
  });
  it('decodes BMP and supplementary references, escapes attributes and updates the output encoding',async()=>{
    const source='<?xml version="1.0" encoding="ISO-8859-1"?><r a="&#34;&#x9;&amp;">caf'+String.fromCharCode(233)+' &#x1F600;</r>';
    const bytes=Uint8Array.from(source,char=>char.charCodeAt(0));
    const {text}=await run('xml',bytes,{xmlMode:'minify'});
    expect(text).toContain('encoding="UTF-8"');expect(text).toContain('<r a="&quot;&#9;&amp;">café 😀</r>');
    expect((await run('xml-json',text)).text).toContain('café 😀');
  });
  it('removes only element-separating whitespace, including comment choices',async()=>{
    const {text}=await run('xml','<r>\n <a> </a>\n <!--keep?-->\n <b/>\n</r>',{xmlMode:'minify',keepComments:false});expect(text).toBe('<r><a> </a><b/></r>');
  });
  it('retains JsonML text order and simple always arrays even for prototype keys',async()=>{
    const {text}=await run('xml-json','<constructor x="1">a<__proto__>007</__proto__>b<__proto__>two</__proto__>c</constructor>',{xmlStyle:'jsonml'});
    expect(JSON.parse(text)).toEqual(['constructor',{x:'1'},'a',['__proto__','007'],'b',['__proto__','two'],'c']);
    const back=await run('json-xml',text,{xmlStyle:'jsonml'});expect(back.text).toContain('a<__proto__>007</__proto__>b');
    const simple=JSON.parse((await run('xml-json',back.text,{arrays:'always'})).text);expect(simple.constructor['__proto__']).toEqual(['007','two']);
  });
  it.each(['{"r":{"1bad":"x"}}','{"r":{"@bad key":"x"}}','{"r":{"":"x"}}'])('reports a JSON path for invalid XML names',async source=>{
    await expect(run('json-xml',source)).rejects.toMatchObject({code:'xml-name',detail:{path:expect.stringContaining('$')}});
  });
  it('accepts Unicode XML names and adds a wrapper for several top keys',async()=>{
    expect((await run('json-xml','{"中文":"007","other":"&<"}')).text).toBe('<root><中文>007</中文><other>&amp;&lt;</other></root>');
  });
});
describe('limits, intake, options and batch flow',()=>{
  it('refuses every over-limit input before reading',async()=>{
    for(const [operation,limit,type] of [['json',manifest.freeLimits.jsonBytes,'application/json'],['xml',manifest.freeLimits.xmlBytes,'application/xml'],['yaml-json',manifest.freeLimits.yamlBytes,'application/yaml']] as const){
      const ctx=setup(),read=vi.spyOn(ctx.files,'read');await expect(engine.operations[operation]!({inputs:[{id:'x',bytes:limit!+1,name:'x',type}],params:{}},ctx)).rejects.toMatchObject({code:'file-too-large'});expect(read).not.toHaveBeenCalled();
    }
  });
  it('rejects bad encoding, intake, options and cancelled jobs',async()=>{
    await expect(run('json',new Uint8Array([255,128]))).rejects.toMatchObject({code:'invalid-encoding'});
    await expect(engine.operations.json!({inputs:[],params:{}},setup())).rejects.toMatchObject({code:'intake-invalid'});
    await expect(run('json','{}',{xmlMode:'format'})).rejects.toMatchObject({code:'invalid-options'});
    await expect(run('json','{}',{jsonMode:'other'})).rejects.toMatchObject({code:'invalid-options'});
    const ctx=setup();(ctx.signal as {aborted:boolean}).aborted=true;await expect(run('json','{}',{},ctx)).rejects.toMatchObject({code:'cancelled'});
  });
  it.each(['{}','["r", {"@bad":"x"}, {}]'])('reports incompatible JsonML shapes',async source=>await expect(run('json-xml',source,{xmlStyle:'jsonml'})).rejects.toMatchObject({code:source==='{}'?'xml-shape':'xml-name'}));
  it('skips a broken file, preserves later output, warnings and line details, and ZIPs only successes',async()=>{
    const ctx=setup(),inputs=await Promise.all(['{"x":1,"x":2}','{\n"a":1\n"b":2}','{"n":1.10}'].map((source,i)=>ctx.files.write(encode(source),{name:`part${i}.json`,type:'application/json'})));
    const result=await runEach(engine,{inputs,params:{operation:'json',options:{}}},ctx);
    expect(result.summary).toMatchObject({completed:2,failed:1,files:[{warnings:[{code:'duplicate-keys',detail:{count:1}}]},{error:'invalid-json',errorDetail:{line:3,col:1}},{outputs:[expect.any(String)]}]});
    const zip=unzipSync(await ctx.files.read(result.outputs[2]!));expect(Object.keys(zip)).toEqual(['part0.json','part2.json']);expect(new TextDecoder().decode(zip['part2.json'])).toContain('1.10');
  });
  it('batch validation never makes a ZIP or output files',async()=>{
    const ctx=setup(),inputs=await Promise.all(['{}','[1,,2]'].map((s,i)=>ctx.files.write(encode(s),{name:`${i}.json`,type:'application/json'})));
    const result=await runEach(engine,{inputs,params:{operation:'json',options:{jsonMode:'validate'}}},ctx);
    expect(result.outputs).toEqual([]);expect(result.summary).toMatchObject({files:[{summary:{valid:true}},{summary:{valid:false,errors:[{line:1,col:4}]}}]});
  });
  it('exposes formats and actionable copy for every code',()=>{
    for(const name of ['a.yml','a.yaml','A.YAML'])expect(detectFileType(encode('country: NO'),name)).toBe('application/yaml');expect(detectFileType(encode('<r/>'),'a.xml')).toBe('application/xml');
    expect(validateManifest(manifest,engineErrorCodes,[],['text-kit','sheet-kit'])).toEqual([]);
    for(const code of engineErrorCodes){expect(manifest.content.en.errorMessages[code]).toMatch(/\. /);expect(manifest.content.en.errorMessages[code]).toMatch(/try|Try|Choose|Correct|Remove|Rename|Reduce|Replace|Save/);}
  });
});
