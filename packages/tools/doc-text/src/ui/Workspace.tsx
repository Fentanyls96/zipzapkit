import { useEffect, useRef, useState, type ReactNode } from 'react';
import type { ArtifactRef, JsonValue, WorkspaceHost } from '@repo/core/contract';
import { formatFileSize, resolveContent } from '@repo/core';
import { FileStrip, Foot, OptionField, PrivacyLine } from '../../../pdf-kit/src/ui/ToolLayout';
import { useCopy } from '../../../../../apps/web/src/locale-copy';
import { Guide, Outcome } from '../../../image-convert/src/ui/Guide';
import WorkspaceStrip from '../../../image-convert/src/ui/WorkspaceStrip';
export default function Workspace({host,scene,duration,onOptionsChange}:{host:WorkspaceHost;scene?:ReactNode;duration?:string;onOptionsChange?:(operation:string,params:Record<string,JsonValue>,inputs:ArtifactRef[])=>void}) {
  const {messages}=useCopy();
  const c=resolveContent(host.manifest,host.locale),u=c.ui,l=c.paramLabels,mode=String(host.initialParams.mode??'word');
  const [format,setFormat]=useState(String(host.initialParams.format??'text')),[busy,setBusy]=useState(false),[error,setError]=useState(''),[outputs,setOutputs]=useState<ArtifactRef[]>([]),[preview,setPreview]=useState(''),[html,setHtml]=useState('');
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
  const file=host.inputs[0]!;
  const choose=(value:string)=>{setFormat(value);for(const ref of outputs)void host.files.remove(ref.id);setOutputs([]);setPreview('');};
  return <section className="workspace-result tool-layout doc-workspace" aria-label={u.workspace}>
    <div className="tool-files">
      <FileStrip name={file.name} other={u.menuBadge!} meta={formatFileSize(file.bytes,host.locale)} changeLabel={messages.changeFile} onChange={()=>{generation.current++;host.reset();}}/>
      <pre className="document-preview" aria-label={u.preview}>{outputs.length?preview:u.previewEmpty}</pre>
    </div>
    <div className="tool-side">
      <div className="tool-side-body">
        <WorkspaceStrip scene={scene} headline={busy?u.working:outputs.length?u.complete:u.ready} reset={u.reset} onReset={()=>{generation.current++;host.reset();}} finished={!!outputs.length} completion={outputs.length&&duration?u.done!.replace('{time}',duration):undefined}/>
        <Guide ui={u} action={action} done={!!outputs.length}/>
        <div className="tool-controls">
          {mode==='word'&&<OptionField name="format" values={['text','md','html']} value={format} labels={l} ui={u} disabled={busy} cards onChange={choose}/>}
          {mode==='print'&&<p className="tool-note">{u.printNote}</p>}
          {mode==='word'&&format==='html'&&outputs.length>0&&<p className="tool-note">{u.htmlNote}</p>}
          <p className="tool-note">{u.helpText}</p>
        </div>
        {error&&<p role="alert">{error}</p>}
      </div>
      <Foot outcome={<Outcome text={u[`outcomePlain.${action}`]!}/>} lock={<PrivacyLine text={messages.privacyTag}/>}>
        <button className="pdf-primary primary" disabled={busy} onClick={()=>outputs.length?mode==='print'?print():void download():void run()}>{outputs.length?mode==='print'?u.print:u.download:u[`buttonPlain.${action}`]}</button>
      </Foot>
    </div>
  </section>;
}
