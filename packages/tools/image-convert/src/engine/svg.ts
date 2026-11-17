import { SaxesParser } from 'saxes';
const tags=new Set(['svg','g','defs','path','rect','circle','ellipse','line','polyline','polygon','text','tspan','title','desc','linearGradient','radialGradient','stop','clipPath','mask','use','symbol']);
const attrs=new Set(['id','x','y','x1','y1','x2','y2','cx','cy','r','rx','ry','width','height','viewBox','preserveAspectRatio','d','points','transform','fill','fill-opacity','fill-rule','stroke','stroke-width','stroke-linecap','stroke-linejoin','stroke-miterlimit','stroke-dasharray','stroke-dashoffset','stroke-opacity','opacity','clip-path','clip-rule','mask','offset','stop-color','stop-opacity','gradientUnits','gradientTransform','spreadMethod','fx','fy','font-family','font-size','font-weight','text-anchor','dominant-baseline','dx','dy','rotate','lengthAdjust','textLength']);
const escape=(s:string)=>s.replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');
/** Strict XML parsing, then rebuilding from safe vector elements and attributes only. */
export function sanitizeSvg(source:string,width:number,height:number) {
  if(source.length>2_000_000)throw {code:'svg-invalid'};
  if(!Number.isInteger(width)||!Number.isInteger(height)||width<1||height<1||width*height>40_000_000)throw {code:'image-too-large'};
  let output='',root=false,count=0;const stack:{tag:string;allowed:boolean}[]=[];
  const parser=new SaxesParser({xmlns:false});
  parser.on('doctype',()=>{throw {code:'svg-invalid'};});
  parser.on('processinginstruction',()=>{throw {code:'svg-invalid'};});
  parser.on('opentag',node=>{
    if(++count>100_000||stack.length>100)throw {code:'svg-invalid'};
    if(!stack.length){if(root||node.name!=='svg')throw {code:'svg-invalid'};root=true;}
    const allowed=tags.has(node.name)&&(!stack.length||stack.at(-1)!.allowed);stack.push({tag:node.name,allowed});if(!allowed)return;
    let values='';
    for(const [key,value] of Object.entries(node.attributes)) {
      if(key==='href'||key==='xlink:href'){if(/^#[\w.-]+$/.test(value))values+=` href="${escape(value)}"`;continue;}
      if(!attrs.has(key)||/[\\;\x00-\x1f]/.test(value)||/(?:javascript|data|https?|file):|@|\/\//i.test(value))continue;
      if(/url\s*\(/i.test(value)&&!/^url\(\s*#[\w.-]+\s*\)$/i.test(value))continue;
      if(stack.length===1&&['width','height'].includes(key))continue;
      values+=` ${key}="${escape(value)}"`;
    }
    if(stack.length===1){
      if(!('viewBox'in node.attributes)){const w=parseFloat(node.attributes.width??''),h=parseFloat(node.attributes.height??'');values+=` viewBox="0 0 ${w>0&&Number.isFinite(w)?w:width} ${h>0&&Number.isFinite(h)?h:height}"`;}
      values+=` xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}"`;
    }
    output+=`<${node.name}${values}>`;
  });
  parser.on('closetag',()=>{const node=stack.pop()!;if(node.allowed)output+=`</${node.tag}>`;});
  parser.on('text',text=>{if(stack.at(-1)?.allowed)output+=escape(text);});
  parser.on('cdata',text=>{if(stack.at(-1)?.allowed)output+=escape(text);});
  parser.on('error',()=>{throw {code:'svg-invalid'};});
  try{parser.write(source).close();}catch{throw {code:'svg-invalid'};}
  if(!root)throw {code:'svg-invalid'};return output;
}
