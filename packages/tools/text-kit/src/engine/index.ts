import type { EngineContext, JsonValue, OperationRequest, OperationResult, ToolEngine } from '@repo/core/contract';
import { manifest } from '../manifest.js';
import { parseJson } from './json.js';
import { jsonYaml, yamlJson } from './yaml.js';
import { formatXml, jsonXml, parseXml, xmlJson } from './xml.js';
import { writeJson } from './json.js';

function check(ctx:EngineContext){if(ctx.signal.aborted)throw {code:'cancelled'};}
function decode(bytes:Uint8Array,xml:boolean):string {
  let encoding='utf-8';
  if(bytes[0]===0xff&&bytes[1]===0xfe)encoding='utf-16le';
  else if(bytes[0]===0xfe&&bytes[1]===0xff)encoding='utf-16be';
  else if(xml){
    if(bytes[0]===0x3c&&bytes[1]===0&&bytes[2]===0x3f&&bytes[3]===0)encoding='utf-16le';
    else if(bytes[0]===0&&bytes[1]===0x3c&&bytes[2]===0&&bytes[3]===0x3f)encoding='utf-16be';
    else {
      const head=new TextDecoder('windows-1252').decode(bytes.subarray(0,1024));
      encoding=/^<\?xml\s[^?]*\bencoding\s*=\s*["']([^"']+)["']/i.exec(head)?.[1]??encoding;
    }
  }
  try{return new TextDecoder(encoding,{fatal:true}).decode(bytes).replace(/^\uFEFF/,'');}
  catch{throw {code:'invalid-encoding'};}
}
function options(operation:string,request:OperationRequest) {
  const schema=manifest.operations.find(op=>op.id===operation)!.params,params:Record<string,JsonValue>=Object.create(null);
  if(!request.params||typeof request.params!=='object'||Array.isArray(request.params))throw {code:'invalid-options'};
  for(const key of Object.keys(request.params))if(!Object.hasOwn(schema,key))throw {code:'invalid-options'};
  for(const [key,spec] of Object.entries(schema)){
    const value=request.params[key]??spec.default;
    if(spec.type==='enum'?(typeof value!=='string'||!spec.values.includes(value)):spec.type==='boolean'?typeof value!=='boolean':true)throw {code:'invalid-options'};
    params[key]=value;
  }
  return params;
}
async function run(operation:string,request:OperationRequest,ctx:EngineContext):Promise<OperationResult>{
  check(ctx);const params=options(operation,request),spec=manifest.operations.find(op=>op.id===operation)!;
  const ref=request.inputs[0];
  if(request.inputs.length!==1||!ref||!spec.input.includes(ref.type)||!Number.isSafeInteger(ref.bytes)||ref.bytes<0)throw {code:'intake-invalid'};
  const limit=operation==='yaml-json'?manifest.freeLimits.yamlBytes!:operation.startsWith('xml')?manifest.freeLimits.xmlBytes!:manifest.freeLimits.jsonBytes!;
  if(ref.bytes>limit)throw {code:'file-too-large'};
  const bytes=await ctx.files.read(ref);check(ctx);if(bytes.length>limit)throw {code:'file-too-large'};
  const source=decode(bytes,operation==='xml'||operation==='xml-json'),indent=params.indent==='tab'?'\t':params.indent==='4'?'    ':'  ';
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
export const engine:ToolEngine={operations:Object.fromEntries(['json','yaml-json','json-yaml','xml','xml-json','json-xml'].map(operation=>[operation,(request:OperationRequest,ctx:EngineContext)=>run(operation,request,ctx)]))};
