import { isCollection, isPair, LineCounter, parseAllDocuments, stringify } from 'yaml';
import { NumberText, type Value, writeJson } from './json.js';

export function yamlJson(source: string, version: '1.1' | '1.2', indent: string) {
  const lines = new LineCounter();
  let docs;
  try { docs = parseAllDocuments(source, {version,intAsBigInt:true,lineCounter:lines,logLevel:'silent',stringKeys:true,resolveKnownTags:false}); }
  catch (e) { if (e instanceof RangeError) throw {code:'too-deep'}; throw {code:'invalid-yaml',detail:{line:1,col:1}}; }
  const values: Value[] = [], warnings: {code:string}[] = [];
  for (const doc of docs) {
    const error = doc.errors[0];
    if (error) throw {code:'invalid-yaml',detail:lines.linePos(error.pos[0])};
    if (doc.warnings.some(w => w.code === 'TAG_RESOLVE_FAILED') && !warnings.length) warnings.push({code:'unknown-tags'});
    const pending: {node:unknown;depth:number}[] = [{node:doc.contents,depth:0}];
    while (pending.length) {
      const {node,depth} = pending.pop()!;
      if (isCollection(node)) {
        if (depth >= 200) throw {code:'too-deep'};
        for (const item of node.items) pending.push({node:item,depth:depth+1});
      } else if (isPair(node)) { pending.push({node:node.key,depth},{node:node.value,depth}); }
    }
    let value: unknown;
    try { value = doc.toJS({maxAliasCount:100,mapAsMap:true}); }
    catch { throw {code:'yaml-limit'}; }
    // Maps avoid prototype keys and give us explicit, safe JSON object construction.
    const active = new Set<object>();
    function plain(v: unknown, depth: number): Value {
      if (depth > 200) throw {code:'too-deep'};
      if (v && typeof v === 'object') {
        if (active.has(v)) throw {code:'yaml-limit'};
        active.add(v);
        let result: Value;
        if (v instanceof Map) {
          const object: Record<string, Value> = Object.create(null);
          for (const [key,item] of v) object[String(key)] = plain(item,depth+1);
          result = object;
        } else if (Array.isArray(v)) result = v.map(item=>plain(item,depth+1));
        else throw {code:'invalid-yaml',detail:{line:1,col:1}};
        active.delete(v); return result;
      }
      if (typeof v === 'number' && !Number.isFinite(v)) throw {code:'invalid-yaml',detail:{line:1,col:1}};
      return v as Value;
    }
    values.push(plain(value,0));
  }
  if (docs.length > 1) warnings.push({code:'multiple-documents'});
  return {text:writeJson(docs.length > 1 ? values : values[0] ?? null,indent),warnings};
}

export function jsonYaml(value: Value, indent: string): string {
  // YAML forbids tabs as indentation. The tab option uses two spaces for YAML.
  function plain(v: Value, depth: number): unknown {
    if (depth > 200) throw {code:'too-deep'};
    if (v instanceof NumberText) {
      if (/^-?\d+$/.test(v.raw) && v.raw !== '-0') return BigInt(v.raw);
      const number = Number(v.raw);
      if (!Number.isFinite(number)) throw {code:'invalid-json',detail:{line:1,col:1,reason:'number-range'}};
      return number;
    }
    if (Array.isArray(v)) return v.map(item=>plain(item,depth+1));
    if (v && typeof v === 'object') {
      const object: Record<string, unknown> = Object.create(null);
      for (const [key,item] of Object.entries(v)) object[key] = plain(item,depth+1);
      return object;
    }
    return v;
  }
  return stringify(plain(value,0),{indent:indent==='    '?4:2,lineWidth:0,compat:'yaml-1.1',logLevel:'silent'});
}
