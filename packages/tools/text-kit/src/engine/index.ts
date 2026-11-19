import type { EngineContext, JsonValue, OperationRequest, OperationResult, ToolEngine } from '@repo/core/contract';
import { acceptsType } from '@repo/core';
import { manifest } from '../manifest.js';
import { parseJson } from './json.js';
import { jsonYaml, yamlJson } from './yaml.js';
import { formatXml, jsonXml, parseXml, xmlJson } from './xml.js';
import { writeJson } from './json.js';
import { canonicalEncoding, readText } from './read-text.js';
import { baseName, check, fileName, readFile, writeFiles } from './file-utils.js';
import { convertSubtitles } from './subtitles.js';
import { compareText } from './compare.js';

function options(operation:string,request:OperationRequest) {
  const schema=manifest.operations.find(op=>op.id===operation)!.params,params:Record<string,JsonValue>=Object.create(null);
  if(!request.params||typeof request.params!=='object'||Array.isArray(request.params))throw {code:'invalid-options'};
  for(const key of Object.keys(request.params))if(!Object.hasOwn(schema,key))throw {code:'invalid-options'};
  for(const [key,spec] of Object.entries(schema)){
    const requested = request.params[key] ?? spec.default;
    const value = key === 'sourceEncoding' && spec.type === 'enum'
      && typeof requested === 'string' && !spec.values.includes(requested) ? canonicalEncoding(requested) : requested;
    const valid = spec.type === 'enum' ? typeof value === 'string' && spec.values.includes(value)
      : spec.type === 'boolean' ? typeof value === 'boolean'
      : spec.type === 'number' && typeof value === 'number' && Number.isInteger(value) && value >= spec.min && value <= spec.max;
    if (value === undefined || !valid) throw { code: 'invalid-options' };
    params[key]=value;
  }
  return params;
}
async function run(operation:string,request:OperationRequest,ctx:EngineContext):Promise<OperationResult>{
  check(ctx);
  const params = options(operation, request);
  const spec = manifest.operations.find(op => op.id === operation)!;
  const count = operation === 'compare' ? 2 : 1;
  if (request.inputs.length !== count || request.inputs.some(ref => !acceptsType(spec.input, ref.type))) {
    throw { code: 'intake-invalid' };
  }
  const ref = request.inputs[0]!;
  const limits = manifest.freeLimits;
  if (operation === 'compare') {
    const original = readText(await readFile(ref, limits.compareBytes!, ctx), { keepBom: true });
    const modifiedRef = request.inputs[1]!;
    const modified = readText(await readFile(modifiedRef, limits.compareBytes!, ctx), { keepBom: true });
    const name = baseName(ref.name) + '-vs-' + baseName(modifiedRef.name);
    const diff = compareText(original.text, modified.text, fileName(ref.name), fileName(modifiedRef.name), {
      ignoreCase: params.ignoreCase === true, ignoreWhitespace: params.ignoreWhitespace === true,
      ignoreLineEndings: params.ignoreLineEndings === true, context: params.context as number,
    });
    if (!diff) return { outputs: [], summary: { identical: true } };
    const outputs = await writeFiles([
      { text: diff.patch, name: name + '.patch', type: 'text/x-diff' },
      { text: diff.html, name: name + '.html', type: 'text/html' },
    ], ctx);
    return { outputs, summary: { identical: false } };
  }
  if (operation === 'encoding') {
    const { text, label, confidence, alternatives, lowConfidence } = readText(await readFile(ref, limits.encodingBytes!, ctx), { encoding: params.sourceEncoding as string });
    const normalized = params.lineEndings === 'keep' ? text : text.replace(/\r\n|\r|\n/g, params.lineEndings === 'crlf' ? '\r\n' : '\n');
    let replacements = 0, preview = normalized.slice(0, 2_000);
    if (/[\uD800-\uDBFF]$/.test(preview)) preview = preview.slice(0, -1);
    for (let i = text.indexOf('\ufffd'); i >= 0; i = text.indexOf('\ufffd', i + 1)) replacements++;
    const outputs = await writeFiles([{ text: (params.bom ? '\uFEFF' : '') + normalized, name: ref.name, type: ref.type }], ctx);
    return { outputs, summary: { detected: label, confidence, alternatives, replacements, preview }, warnings: lowConfidence ? [{ code: 'low-confidence' }] : [] };
  }
  if (operation === 'subtitles') {
    const source = readText(await readFile(ref, limits.subtitleBytes!, ctx));
    const from = ref.type === 'text/vtt' ? 'vtt' : 'srt';
    const to = params.subFormat === 'same' ? from : params.subFormat as 'srt' | 'vtt';
    const result = convertSubtitles(source.text, from, to, params.shiftMs as number, params.fromCue as number);
    const warnings: NonNullable<OperationResult['warnings']> = result.warnings;
    if (source.lowConfidence) warnings.push({ code: 'low-confidence' });
    const outputs = await writeFiles([{ text: result.text, name: baseName(ref.name) + '.' + to, type: to === 'vtt' ? 'text/vtt' : 'application/x-subrip' }], ctx);
    return { outputs, warnings };
  }
  const limit = operation === 'yaml-json' ? limits.yamlBytes! : operation.startsWith('xml') ? limits.xmlBytes! : limits.jsonBytes!;
  const source = readText(await readFile(ref, limit, ctx), { strict: true, xml: operation === 'xml' || operation === 'xml-json' }).text;
  const indent = params.indent === 'tab' ? '\t' : params.indent === '4' ? '    ' : '  ';
  let text='',extension='json',type='application/json',warnings:NonNullable<OperationResult['warnings']>=[];
  if(operation==='json'||operation==='json-yaml'||operation==='json-xml'){
    let parsed;
    try{parsed=parseJson(source,operation==='json'?params.jsonMode as 'format'|'minify'|'validate':'validate',indent,operation!=='json');}
    catch(error){
      if(operation==='json'&&params.jsonMode==='validate'){
        const e=error as {code:string;detail:{line:number;col:number}};
        return {outputs:[],summary:{valid:false,errors:[{line:e.detail.line,col:e.detail.col,code:e.code}],duplicateKeys:0}};
      }
      throw error;
    }
    if(parsed.duplicateKeys)warnings.push({code:'duplicate-keys',detail:{count:parsed.duplicateKeys}});
    if(operation==='json'){
      if(params.jsonMode==='validate')return {outputs:[],summary:{valid:true,errors:[],duplicateKeys:parsed.duplicateKeys},warnings};
      text=parsed.text;
    }else if(operation==='json-yaml'){text=jsonYaml(parsed.value!,indent);extension='yaml';type='application/yaml';}
    else{text=jsonXml(parsed.value!,params.xmlStyle as 'simple'|'jsonml');extension='xml';type='application/xml';}
  }else if(operation==='yaml-json'){
    const converted=yamlJson(source,params.yamlVersion as '1.1'|'1.2',indent);text=converted.text;warnings=converted.warnings;
  }else{
    let document;
    try{document=parseXml(source);}
    catch(error){
      if(operation==='xml'&&params.xmlMode==='validate'){
        const e=error as {code:string;detail?:{line:number;col:number}};
        return {outputs:[],summary:{valid:false,errors:[{line:e.detail?.line??1,col:e.detail?.col??1,code:e.code}]}};
      }
      throw error;
    }
    if(operation==='xml'){
      if(params.xmlMode==='validate')return {outputs:[],summary:{valid:true,errors:[]}};
      text=formatXml(document,params.xmlMode as 'format'|'minify',indent,params.keepComments!==false);extension='xml';type='application/xml';
    }else text=writeJson(xmlJson(document.root,params.xmlStyle as 'simple'|'jsonml',params.arrays as 'auto'|'always'),indent);
  }
  check(ctx);
  const base=(ref.name.split(/[\\/]/).at(-1)??'').replace(/\.[^.]*$/,'').replace(/[\x00-\x1f\x7f]/g,'_').replace(/^\.+/,'').slice(0,160)||'data';
  const output=await ctx.files.write(new TextEncoder().encode(text),{name:`${base}.${extension}`,type});
  if(ctx.signal.aborted){await ctx.files.remove(output.id);check(ctx);}
  return {outputs:[output],warnings};
}
export const engine:ToolEngine={operations:Object.fromEntries(manifest.operations.map(({ id: operation })=>[operation,(request:OperationRequest,ctx:EngineContext)=>run(operation,request,ctx)]))};
