import { parseDocument } from 'htmlparser2';
import type { AnyNode } from 'domhandler';
export function escapeHtml(text: string) { return text.replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;'); }
const allowed = new Set(['p','h1','h2','h3','h4','h5','h6','ul','ol','li','table','thead','tbody','tfoot','tr','th','td','a','strong','b','em','i','blockquote','pre','code','br','hr','img','s','del','sup','sub']);
const blocked = new Set(['script','style','iframe','object','embed','svg','math','template','link','meta','base','form','input','button','textarea','select']);
function link(value: string) { return /^(?:https?:\/\/|mailto:|#[\w.-])/i.test(value) && !/[\x00-\x20]/.test(value); }
/** Rebuild from an allowlist. Raw HTML in Markdown never reaches the browser unchanged. */
/** `emphasis` maps a class attribute to bold and italic, for books that style text with classes instead of tags. */
export function cleanHtml(html: string, images: ReadonlySet<string> = new Set(), alsoBlocked: readonly string[] = [], emphasis?: (classes: string) => { bold: boolean; italic: boolean }) {
  const doc = parseDocument(html);
  function render(node: AnyNode, depth=0): string {
    if (depth > 100) throw {code:'document-limit'};
    if (node.type==='text') return escapeHtml(node.data);
    if (!('attribs' in node)) return '';
    const tag=node.name.toLowerCase(); if(blocked.has(tag)||alsoBlocked.includes(tag))return '';
    let children=node.children.map(child=>render(child,depth+1)).join('');
    if(emphasis&&node.attribs.class&&children.trim()&&!/^(?:h[1-6]|table|thead|tbody|tfoot|tr|ul|ol|pre)$/.test(tag)){const style=emphasis(node.attribs.class);if(style.italic)children=`<em>${children}</em>`;if(style.bold)children=`<strong>${children}</strong>`;}
    if(!allowed.has(tag))return children;
    if(tag==='img') { const src=node.attribs.src; return src && images.has(src) ? `<img src="${escapeHtml(src)}" alt="${escapeHtml(node.attribs.alt ?? '')}">` : ''; }
    const attrs=tag==='a' && node.attribs.href && link(node.attribs.href) ? ` href="${escapeHtml(node.attribs.href)}" rel="noreferrer noopener"` : '';
    return `<${tag}${attrs}>${children}${['br','hr'].includes(tag)?'':`</${tag}>`}`;
  }
  return doc.children.map(node=>render(node)).join('');
}
export const mdEscape=(s:string)=>s.replace(/[\\`*_[\]<>#|]/g,'\\$&');
export function toText(html:string, markdown:boolean) {
  const doc=parseDocument(html);
  function render(node:AnyNode,depth=0,listDepth=0):string {
    if(depth>100)throw {code:'document-limit'};
    if(node.type==='text')return markdown?mdEscape(node.data):node.data;
    if(!('attribs' in node))return '';
    const tag=node.name, children=()=>node.children.map(n=>render(n,depth+1,listDepth)).join(''), text=['table','ul','ol'].includes(tag)?'':children();
    if(tag==='pre'&&markdown){
      // Code keeps its characters: no escaping, and a fence longer than any run of backticks inside.
      const raw=(n:AnyNode,d=0):string=>d>100?'':n.type==='text'?n.data:'attribs' in n?(n.name==='br'?'\n':n.children.map(c=>raw(c,d+1)).join('')):'';
      const code=raw(node).replace(/\n+$/,''),ticks='`'.repeat(Math.max(3,...(code.match(/`+/g)??[]).map(run=>run.length+1)));
      return code.trim()?`\n\n${ticks}\n${code}\n${ticks}\n\n`:'';
    }
    if(/^h[1-6]$/.test(tag))return `\n\n${markdown?'#'.repeat(Number(tag[1]))+' ':''}${text}\n\n`;
    if(['p','blockquote','pre'].includes(tag))return `\n\n${tag==='blockquote'&&markdown?'> ':''}${text}\n\n`;
    if(tag==='br')return '\n';
    if(['strong','b','em','i'].includes(tag)&&markdown){const mark=['strong','b'].includes(tag)?'**':'*';return mark+text+mark;}
    if(tag==='code'&&markdown)return '`'+text.replace(/`/g,'\\`')+'`';
    if(tag==='a'&&node.attribs.href&&markdown)return `[${text}](${node.attribs.href.replace(/[()\s<>]/g,c=>'%'+c.charCodeAt(0).toString(16).toUpperCase())})`;
    if(tag==='img')return markdown?`![${mdEscape(node.attribs.alt??'')}](${node.attribs.src})`:'';
    if(tag==='ul'||tag==='ol')return '\n'+node.children.filter(n=>'attribs' in n&&n.name==='li').map((n,i)=>{
      const prefix=markdown?(tag==='ol'?`${i+1}. `:'- '):'• ';
      const body='children' in n?n.children.map(child=>render(child,depth+1,listDepth+1)).join('').trim():'';
      return '  '.repeat(listDepth)+prefix+body.replace(/\n{2,}/g,'\n')+'\n';
    }).join('')+'\n';
    if(tag==='table') {
      const rows:AnyNode[][]=[];
      const collect=(nodes:AnyNode[])=>{for(const n of nodes)if('attribs'in n){if(n.name==='tr')rows.push(n.children.filter(c=>'attribs'in c&&['td','th'].includes(c.name)));else collect(n.children);}};collect(node.children);
      const table=rows.map(row=>row.map(cell=>('children'in cell?cell.children.map(n=>render(n,depth+1,listDepth)).join(''):'').trim().replace(/\n+/g,markdown?'<br>':' ')));
      if(!markdown)return '\n\n'+table.map(row=>row.join('\t')).join('\n')+'\n\n';
      const width=Math.max(0,...table.map(row=>row.length));
      const line=(row:string[])=>'| '+Array.from({length:width},(_,i)=>row[i]??'').join(' | ')+' |';
      return table.length?'\n\n'+[line(table[0]!),line(Array(width).fill('---')),...table.slice(1).map(line)].join('\n')+'\n\n':'';
    }
    return text;
  }
  return doc.children.map(node=>render(node)).join('').replace(/\n{3,}/g,'\n\n').trim()+'\n';
}
export function htmlDocument(body:string) {
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src 'self' file:; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'"><title></title><style>body{font-family:system-ui,sans-serif;line-height:1.5;max-width:72ch;margin:32px auto;padding:16px;color:#0f172a;background:#fff}table{border-collapse:collapse;width:100%}td,th{border:1px solid #e2e8f0;padding:8px;text-align:left}img{max-width:100%;height:auto}pre{white-space:pre-wrap}a{overflow-wrap:anywhere}@page{margin:20mm}@media print{body{max-width:none;margin:0;padding:0;color:#000}h1,h2,h3{break-after:avoid}tr,img{break-inside:avoid}a{color:inherit;text-decoration:underline}}</style></head><body>${body}</body></html>`;
}
