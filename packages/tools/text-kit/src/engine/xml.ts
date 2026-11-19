import { SaxesParser } from 'saxes';
import { NumberText, type Value } from './json.js';

type TextNode = {kind:'text'|'cdata'|'comment'|'pi'|'declaration'|'doctype';value:string;raw:string};
export interface Element {kind:'element';name:string;attrs:Record<string,string>;children:Node[];preserve:boolean;empty:boolean}
type Node = Element | TextNode;
export interface XmlDocument { nodes:Node[]; root:Element }
const blank = (text:string) => /^[\x20\t\r\n]*$/.test(text);
const escapeText = (text:string) => text.replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/\r/g,'&#13;');
const escapeAttribute = (text:string) => escapeText(text).replace(/"/g,'&quot;').replace(/\t/g,'&#9;').replace(/\n/g,'&#10;');
function formatText(raw:string):string {
  let offset=0;const pieces:string[]=[];
  for(const match of raw.matchAll(/&(#x[\da-fA-F]+|#\d+|amp|lt|gt|quot|apos);/g)){
    // Literal source line endings stay literal. A referenced CR must stay a
    // reference or reparsing would normalise it to LF and change its value.
    pieces.push(escapeText(raw.slice(offset,match.index)).replace(/&#13;/g,'\r'));
    const ref=match[1]!;
    const character=ref[0]==='#'?String.fromCodePoint(ref[1]==='x'?parseInt(ref.slice(2),16):parseInt(ref.slice(1),10)):({amp:'&',lt:'<',gt:'>',quot:'"',apos:"'"} as Record<string,string>)[ref]!;
    pieces.push(escapeText(character));offset=match.index!+match[0].length;
  }
  pieces.push(escapeText(raw.slice(offset)).replace(/&#13;/g,'\r'));return pieces.join('');
}

export function parseXml(source:string):XmlDocument {
  const parser = new SaxesParser({xmlns:false,position:true}), nodes:Node[] = [], stack:Element[] = [];
  let cursor=0, root:Element|undefined;
  const append=(node:Node)=>{(stack.at(-1)?.children??nodes).push(node);};
  const rawMarkup=(terminator:string)=>{
    const start=source.indexOf('<',cursor), end=source.indexOf(terminator,start)+terminator.length;
    cursor=end;return source.slice(start,end);
  };
  parser.on('error',error=>{
    if (/undefined entity/.test(error.message)) throw {code:'xml-entities'};
    throw {code:'invalid-xml',detail:{line:parser.line,col:Math.max(1,parser.column)}};
  });
  parser.on('doctype',value=>{
    // No entity declarations (general or parameter), even unused ones. Saxes
    // has no external resolver; external identifiers can never cause a fetch.
    if (/<!ENTITY\s/i.test(value)) throw {code:'xml-entities'};
    const start=source.indexOf('<',cursor), end=parser.position;
    cursor=end;append({kind:'doctype',value,raw:source.slice(start,end)});
  });
  parser.on('xmldecl',()=>{
    // All generated files are UTF-8, so do not leave a legacy encoding label.
    const raw=rawMarkup('?>').replace(/(encoding\s*=\s*)(["'])[^"']*\2/i,'$1"UTF-8"');
    append({kind:'declaration',value:'',raw});
  });
  parser.on('processinginstruction',value=>append({kind:'pi',value:value.body,raw:rawMarkup('?>')}));
  parser.on('comment',value=>append({kind:'comment',value,raw:rawMarkup('-->')}));
  parser.on('cdata',value=>append({kind:'cdata',value,raw:rawMarkup(']]>')}));
  parser.on('text',value=>{
    const end=source.indexOf('<',cursor), stop=end<0?source.length:end;
    const raw=source.slice(cursor,stop);cursor=stop;
    append({kind:'text',value,raw});
  });
  parser.on('opentag',tag=>{
    cursor=parser.position;
    const attrs:Record<string,string>=Object.create(null);
    for(const [name,value] of Object.entries(tag.attributes))attrs[name]=String(value);
    const space=attrs['xml:space'];
    const element:Element={kind:'element',name:tag.name,attrs,children:[],preserve:space==='preserve'||space!=='default'&&(stack.at(-1)?.preserve??false),empty:tag.isSelfClosing};
    append(element);root??=element;stack.push(element);
  });
  parser.on('closetag',()=>{stack.pop();cursor=parser.position;});
  parser.write(source).close();
  if(!root)throw {code:'invalid-xml',detail:{line:1,col:1}};
  return {nodes,root};
}

/** Formatting decisions are local; the traversal itself never recurses. */
export function formatXml(document:XmlDocument,mode:'format'|'minify',indent:string,keepComments:boolean):string {
  type Job={node:Node;depth:number;inline:boolean}|string;
  const out:string[]=[], jobs:Job[]=[];
  const top=document.nodes.filter(node=>node.kind!=='text'&&(keepComments||node.kind!=='comment'));
  for(let i=top.length-1;i>=0;i--){jobs.push({node:top[i]!,depth:0,inline:false});if(i>0&&mode==='format')jobs.push('\n');}
  while(jobs.length){
    const job=jobs.pop()!;
    if(typeof job==='string'){out.push(job);continue;}
    const {node,depth,inline}=job;
    if(node.kind!=='element'){
      if(node.kind==='text')out.push(formatText(node.raw));
      else if(node.kind!=='comment'||keepComments)out.push(node.raw);
      continue;
    }
    const attrs=Object.entries(node.attrs).map(([key,value])=>` ${key}="${escapeAttribute(value)}"`).join('');
    let children=node.children.filter(child=>keepComments||child.kind!=='comment');
    if(!children.length&&node.empty){out.push(`<${node.name}${attrs}/>`);continue;}
    out.push(`<${node.name}${attrs}>`);
    const structure=children.some(child=>child.kind!=='text');
    const preserve=inline||node.preserve||children.some(child=>child.kind==='cdata'||child.kind==='text'&&!blank(child.value));
    const block=structure&&!preserve;
    if(block)children=children.filter(child=>child.kind!=='text'||!blank(child.value));
    jobs.push(`${block&&mode==='format'?'\n'+indent.repeat(depth):''}</${node.name}>`);
    for(let i=children.length-1;i>=0;i--){
      jobs.push({node:children[i]!,depth:depth+1,inline:preserve});
      if(block&&mode==='format')jobs.push('\n'+indent.repeat(depth+1));
    }
  }
  return out.join('');
}

export function xmlJson(root:Element,style:'simple'|'jsonml',arrays:'auto'|'always'):Value {
  const converted=new Map<Element,Value>(), pending:{node:Element;visited:boolean}[]=[{node:root,visited:false}];
  while(pending.length){
    const {node,visited}=pending.pop()!;
    if(!visited){pending.push({node,visited:true});for(const child of node.children)if(child.kind==='element')pending.push({node:child,visited:false});continue;}
    const object:Record<string,Value>=Object.create(null);
    for(const [key,value] of Object.entries(node.attrs))object[style==='simple'?'@'+key:key]=value;
    if(style==='jsonml'){
      const list:Value[]=[node.name];if(Object.keys(object).length)list.push(object);
      for(const child of node.children){if(child.kind==='element')list.push(converted.get(child)!);else if(child.kind==='text'||child.kind==='cdata')list.push(child.value);}
      converted.set(node,list);continue;
    }
    const children=node.children.filter((child):child is Element=>child.kind==='element');
    const text=node.children.filter(child=>child.kind==='text'||child.kind==='cdata').map(child=>(child as TextNode).value).join('');
    if(!children.length&&!Object.keys(object).length){converted.set(node,text);continue;}
    const repeated=new Set<string>();
    for(const child of children){
      const value=converted.get(child)!;
      if(Object.hasOwn(object,child.name)){
        if(!repeated.has(child.name)){object[child.name]=[object[child.name]!];repeated.add(child.name);}
        (object[child.name] as Value[]).push(value);
      }else {object[child.name]=arrays==='always'?[value]:value;if(arrays==='always')repeated.add(child.name);}
    }
    if(text && (!children.length||!blank(text)||node.preserve))object['#text']=text;
    converted.set(node,object);
  }
  if(style==='jsonml')return converted.get(root)!;
  const object:Record<string,Value>=Object.create(null);object[root.name]=converted.get(root)!;return object;
}

// XML 1.0 fifth edition NameStartChar / NameChar, including supplementary names.
const start=':A-Z_a-z\\u00C0-\\u00D6\\u00D8-\\u00F6\\u00F8-\\u02FF\\u0370-\\u037D\\u037F-\\u1FFF\\u200C-\\u200D\\u2070-\\u218F\\u2C00-\\u2FEF\\u3001-\\uD7FF\\uF900-\\uFDCF\\uFDF0-\\uFFFD\\u{10000}-\\u{EFFFF}';
const namePattern=new RegExp(`^[${start}][${start}0-9.\\-\\u00B7\\u0300-\\u036F\\u203F-\\u2040]*$`,'u');
function xmlName(name:string,path:string){if(!namePattern.test(name))throw {code:'xml-name',detail:{path}};return name;}
const record=(value:Value):value is Record<string,Value>=>!!value&&typeof value==='object'&&!Array.isArray(value)&&!(value instanceof NumberText);
function scalar(value:Value):string {
  if(value instanceof NumberText)return value.raw;
  if(value===null)return '';
  if(typeof value==='object')throw {code:'xml-shape'};
  const text=String(value);
  if(/[^\u0009\u000A\u000D\u0020-\uD7FF\uE000-\uFFFD\u{10000}-\u{10FFFF}]/u.test(text))throw {code:'xml-shape'};
  return text;
}
export function jsonXml(value:Value,style:'simple'|'jsonml'):string {
  type Job={value:Value;name:string;path:string}|string;
  const out:string[]=[],jobs:Job[]=[];
  if(style==='jsonml')jobs.push({value,name:'',path:'$'});
  else if(record(value)&&Object.keys(value).length===1){const key=Object.keys(value)[0]!;jobs.push({value:value[key]!,name:key,path:`$[${JSON.stringify(key)}]`});}
  else jobs.push({value,name:'root',path:'$'});
  while(jobs.length){
    const job=jobs.pop()!;if(typeof job==='string'){out.push(job);continue;}
    const {value:v,path}=job;
    if(style==='jsonml'){
      if(!Array.isArray(v)||typeof v[0]!=='string')throw {code:'xml-shape'};
      const name=xmlName(v[0],path+'[0]'),attrs=record(v[1]??null)?v[1] as Record<string,Value>:undefined;
      let open=`<${name}`;
      if(attrs)for(const [key,item] of Object.entries(attrs))open+=` ${xmlName(key,path+'[1]['+JSON.stringify(key)+']')}="${escapeAttribute(scalar(item))}"`;
      const offset=attrs?2:1;
      if(v.length===offset){out.push(open+'/>');continue;}
      out.push(open+'>');jobs.push(`</${name}>`);
      for(let i=v.length-1;i>=offset;i--){const child=v[i]!;if(Array.isArray(child))jobs.push({value:child,name:'',path:`${path}[${i}]`});else if(typeof child==='string')jobs.push(escapeText(scalar(child)));else throw {code:'xml-shape'};}
      continue;
    }
    const name=xmlName(job.name,path);
    if(Array.isArray(v)){for(let i=v.length-1;i>=0;i--)jobs.push({value:v[i]!,name,path:`${path}[${i}]`});continue;}
    if(!record(v)){const text=scalar(v);out.push(text?`<${name}>${escapeText(text)}</${name}>`:`<${name}/>`);continue;}
    let open=`<${name}`;const children:Job[]=[];
    for(const [key,item] of Object.entries(v)){
      const childPath=`${path}[${JSON.stringify(key)}]`;
      if(key.startsWith('@'))open+=` ${xmlName(key.slice(1),childPath)}="${escapeAttribute(scalar(item))}"`;
      else if(key==='#text')children.push(escapeText(scalar(item)));
      else {xmlName(key,childPath);children.push({value:item,name:key,path:childPath});}
    }
    if(!children.length){out.push(open+'/>');continue;}
    out.push(open+'>');jobs.push(`</${name}>`);for(let i=children.length-1;i>=0;i--)jobs.push(children[i]!);
  }
  const text=out.join('');
  // Check all generated markup, including root cardinality and XML characters.
  parseXml(text);return text;
}
