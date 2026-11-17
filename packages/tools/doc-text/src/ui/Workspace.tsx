import { useEffect, useRef, useState, type ReactNode } from 'react';
import type { ArtifactRef, JsonValue, WorkspaceHost } from '@repo/core/contract';
import { resolveContent } from '@repo/core';
import { Guide, Outcome } from '../../../image-convert/src/ui/Guide';
import WorkspaceStrip from '../../../image-convert/src/ui/WorkspaceStrip';
export default function Workspace({host,scene,duration,onOptionsChange}:{host:WorkspaceHost;scene?:ReactNode;duration?:string;onOptionsChange?:(operation:string,params:Record<string,JsonValue>,inputs:ArtifactRef[])=>void}) {
  const c=resolveContent(host.manifest,host.locale),u=c.ui,l=c.paramLabels,mode=String(host.initialParams.mode??'word');
  const [format,setFormat]=useState(String(host.initialParams.format??'text')),[busy,setBusy]=useState(false),[error,setError]=useState(''),[help,setHelp]=useState(false),[outputs,setOutputs]=useState<ArtifactRef[]>([]),[preview,setPreview]=useState(''),[html,setHtml]=useState('');
  const lock=useRef(false),generation=useRef(0),attempt=useRef('');useEffect(()=>()=>{generation.current++;},[]);
  useEffect(()=>{onOptionsChange?.(mode==='word'?'word':mode==='tomd'?'tomd':'markdown',{mode,format},host.inputs);},[host,mode,format]);
  const message=(e:unknown)=>c.errorMessages[(e as {code?:string})?.code??'internal-error']??c.errorMessages['internal-error']!;
  async function run(){if(lock.current)return;lock.current=true;setBusy(true);setError('');const token=++generation.current;try{for(const ref of outputs)await host.files.remove(ref.id);setOutputs([]);setHtml('');setPreview('');const result=await host.run(mode==='word'?'word':mode==='tomd'?'tomd':'markdown',{inputs:host.inputs,params:{format}});if(token!==generation.current){for(const ref of result.outputs)await host.files.remove(ref.id);return;}setOutputs(result.outputs);setPreview((result.summary as {preview:string}).preview);if(mode==='print')setHtml(new TextDecoder().decode(await host.files.read(result.outputs[0]!)));}catch(e){if(token===generation.current)setError(message(e));}finally{lock.current=false;if(token===generation.current)setBusy(false);}}
  const action=mode==='word'?format:mode==='tomd'?`${String(host.initialParams.source??'html')}-md`:mode;
  useEffect(()=>{
    let cancelled=false;
    if(mode!=='print'&&attempt.current!==action){
      queueMicrotask(()=>{if(!cancelled){attempt.current=action;void run();}});
    }
    return()=>{cancelled=true;};
  },[action,host]);
  async function download(){try{for(const ref of outputs)await host.download(ref);}catch(e){setError(message(e));}}
  function print(){const popup=window.open('','_blank');if(!popup){setError(u.printFailed!);return;}try{popup.opener=null;popup.document.open();popup.document.write(html);popup.document.close();popup.focus();popup.print();}catch{popup.close();setError(u.printFailed!);}}
  return <section className="workspace-result" aria-label={u.workspace}><WorkspaceStrip scene={scene} headline={busy?u.working:outputs.length?u.complete:u.ready} reset={u.reset} onReset={()=>{generation.current++;host.reset();}} finished={!!outputs.length} completion={outputs.length&&duration?u.done!.replace('{time}',duration):undefined}/><div className="workspace-sheet"><Guide ui={u} action={action} done={!!outputs.length}/><div className="control-bar" role="group" aria-label={u.controls}>
    {mode==='word'&&<label>{l.format}<select value={format} disabled={busy} onChange={e=>{setFormat(e.target.value);for(const ref of outputs)void host.files.remove(ref.id);setOutputs([]);setPreview('');}}>{['text','md','html'].map(f=><option key={f} value={f}>{l[f]}</option>)}</select></label>}
    <button className="primary" disabled={busy} onClick={()=>outputs.length?mode==='print'?print():void download():void run()}>{outputs.length?mode==='print'?u.print:u.download:u[`buttonPlain.${action}`]}</button><button className="secondary help-button" aria-label={u.help} aria-expanded={help} aria-controls="doc-help" onClick={()=>setHelp(!help)}>{u.helpSymbol}</button></div>
    <Outcome text={u[`outcomePlain.${action}`]!}/>{mode==='print'&&<p>{u.printNote}</p>}{mode==='word'&&format==='html'&&outputs.length>0&&<p>{u.htmlNote}</p>}<div id="doc-help" hidden={!help}><p>{u.helpText}</p></div>{error&&<p role="alert">{error}</p>}<pre className="document-preview" aria-label={u.preview}>{outputs.length?preview:u.previewEmpty}</pre></div></section>;
}
