import type { OperationRequest, EngineContext, ToolEngine } from '@repo/core/contract';
import { Archive, check, inspectArchive, entryChunks, one, pause } from '@repo/core/archive';
import mammoth from 'mammoth';
import { marked } from 'marked';
import { cleanHtml, htmlDocument, toText } from './text.js';
import { manifest } from '../manifest.js';
import { markdownSources, toMarkdown } from './markdown.js';
const DOCX='application/vnd.openxmlformats-officedocument.wordprocessingml.document';
function input(request:OperationRequest) {const ref=request.inputs[0];if(request.inputs.length!==1||!ref||ref.bytes>manifest.accepts.maxBytes||ref.bytes<0)throw {code:'intake-invalid'};if(ref.type==='application/msword')throw {code:'legacy-doc'};return ref;}
export const engine:ToolEngine={operations:{
  async word(request,ctx) {
    const ref=input(request);if(ref.type!==DOCX)throw {code:'intake-invalid'};const format=String(request.params.format??'text');if(!['text','md','html'].includes(format))throw {code:'invalid-options'};
    const owned=new Set<string>();let archive:Archive|undefined;
    try {
      const entries=await inspectArchive(ctx,ref,100_000_000);
      if(!entries.some(entry=>entry.name==='word/document.xml'))throw {code:'document-invalid'};
      // Verify actual expansion and CRC before Mammoth's ZIP reader allocates content.
      for(const entry of entries)for await(const _ of entryChunks(ctx,ref,entry)){check(ctx);}
      await pause(ctx);const bytes=await ctx.files.read(ref);check(ctx);
      const images:{name:string;data:Uint8Array}[]=[];let imageLimit=false;
      const result=await mammoth.convertToHtml({arrayBuffer:bytes.slice().buffer as ArrayBuffer,buffer:bytes},{externalFileAccess:false,includeEmbeddedStyleMap:false,convertImage:mammoth.images.imgElement(async image=>{
        check(ctx); const data=new Uint8Array(await image.readAsArrayBuffer());
        if(images.length>=500){imageLimit=true;throw {code:'document-limit'};}
        const ext:Record<string,string>={'image/png':'png','image/jpeg':'jpg','image/gif':'gif','image/webp':'webp','image/tiff':'tiff','image/bmp':'bmp'};
        const name=`images/image-${images.length+1}.${ext[image.contentType]??'bin'}`;images.push({name,data});return {src:name};
      })});
      check(ctx);if(imageLimit)throw {code:'document-limit'};const body=cleanHtml(result.value,new Set(images.filter(image=>!image.name.endsWith('.bin')).map(image=>image.name)));
      const text=format==='html'?htmlDocument(body):toText(body,format==='md');
      if(text.length>20_000_000)throw {code:'document-limit'};
      const data=new TextEncoder().encode(text),name=`document.${format==='text'?'txt':format==='md'?'md':'html'}`;
      let output;
      if(images.length){archive=await new Archive(ctx,'document.zip',owned).open();await archive.entry(name,one(data));for(const image of images){await pause(ctx);await archive.entry(image.name,one(image.data));}output=await archive.finish();}
      else {output=await ctx.files.write(data,{name,type:format==='html'?'text/html':format==='md'?'text/markdown':'text/plain'});owned.add(output.id);}
      check(ctx);return {outputs:[output],summary:{preview:format==='html'?toText(body,false).slice(0,20_000):text,images:images.length,format}};
    } catch(error) {for(const id of owned)await ctx.files.remove(id);const code=(error as {code?:unknown})?.code;if(code==='archive-size')throw {code:'document-limit'};if(typeof code==='string')throw error;throw {code:'document-invalid'};} finally{archive?.stop();}
  },
  /** Web pages, e-books, slides, OpenDocument text, notebooks and tables become one Markdown file each. */
  async tomd(request,ctx) {
    const ref=input(request);if(ref.type===DOCX)return engine.operations.word!({...request,params:{format:'md'}},ctx);
    if(!markdownSources.includes(ref.type))throw {code:'intake-invalid'};
    let text;try{text=await toMarkdown(ctx,ref);}catch(error){const code=(error as {code?:unknown})?.code;if(code==='archive-size'||code==='archive-ratio'||code==='archive-limit')throw {code:'document-limit'};if(typeof code==='string')throw error;throw {code:'document-invalid'};}
    check(ctx);const base=(ref.name.split(/[\\/]/).at(-1)??'').replace(/\.[^.]*$/,'').replace(/[\x00-\x1f\x7f]/g,'_').replace(/^\.+/,'').slice(0,120)||'document';
    const output=await ctx.files.write(new TextEncoder().encode(text),{name:`${base}.md`,type:'text/markdown'});
    if(ctx.signal.aborted){await ctx.files.remove(output.id);check(ctx);}
    return {outputs:[output],summary:{preview:text.length>200_000?text.slice(0,200_000):text,format:'md',characters:text.length}};
  },
  async markdown(request,ctx) {
    const ref=input(request);if(ref.type!=='text/markdown')throw {code:'intake-invalid'};
    if(ref.bytes>5_000_000)throw {code:'document-limit'};
    let text;try{text=new TextDecoder('utf-8',{fatal:true}).decode(await ctx.files.read(ref));}catch{throw {code:'invalid-encoding'};}
    await pause(ctx);const body=cleanHtml(await marked.parse(text,{gfm:true,async:false}));check(ctx);
    const html=htmlDocument(body);if(html.length>20_000_000)throw {code:'document-limit'};
    const output=await ctx.files.write(new TextEncoder().encode(html),{name:'document.html',type:'text/html'});
    if(ctx.signal.aborted){await ctx.files.remove(output.id);check(ctx);}
    return {outputs:[output],summary:{preview:toText(body,false).slice(0,20_000)}};
  },
}};
