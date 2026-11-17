import { useEffect, useRef, useState, type ReactNode } from 'react';
import type { ArtifactRef, JsonValue, WorkspaceHost } from '@repo/core/contract';
import { resolveContent } from '@repo/core';
import { Guide, Outcome } from './Guide';
import WorkspaceStrip from './WorkspaceStrip';
export default function Editor({host,scene,duration}:{host:WorkspaceHost;scene?:ReactNode;duration?:string}) {
  const c=resolveContent(host.manifest,host.locale),u=c.ui,l=c.paramLabels,mode=String(host.initialParams.mode);
  const [params,setParams]=useState(host.initialParams),[preview,setPreview]=useState(''),[previewBusy,setPreviewBusy]=useState(false),[output,setOutput]=useState<ArtifactRef>(),[busy,setBusy]=useState(false),[error,setError]=useState(''),[help,setHelp]=useState(false);
  const generation=useRef(0),lock=useRef(false),previewQueue=useRef(Promise.resolve()),attempt=useRef('');
  const message=(problem:unknown)=>c.errorMessages[(problem as {code?:string})?.code??'internal-error']??c.errorMessages['internal-error']!;
  function change(key:string,value:JsonValue) {setParams(old=>{const next={...old,[key]:value};if(typeof value==='number'&&Number.isFinite(value)){if(key==='cropX')next.cropWidth=Math.min(Number(old.cropWidth),100-value);if(key==='cropY')next.cropHeight=Math.min(Number(old.cropHeight),100-value);if(key==='cropWidth')next.cropX=Math.min(Number(old.cropX),100-value);if(key==='cropHeight')next.cropY=Math.min(Number(old.cropY),100-value);}return next;});if(output){void host.files.remove(output.id);setOutput(undefined);}setError('');}
  // A serial queue bounds live preview work; stale results and URLs are released.
  useEffect(()=>{
    let ended=false,url='',ref:ArtifactRef|undefined;
    if(mode==='svg') {
      if(output)void host.files.read(output).then(data=>{if(!ended){url=URL.createObjectURL(new Blob([new Uint8Array(data)],{type:'image/png'}));setPreview(url);}},problem=>{if(!ended)setError(message(problem));});
      return()=>{ended=true;if(url)URL.revokeObjectURL(url);};
    }
    const timer=setTimeout(()=>{setPreviewBusy(true);previewQueue.current=previewQueue.current.then(async()=>{
      if(ended)return;
      try{const result=await host.run('preview',{inputs:host.inputs,params});ref=result.outputs[0];if(!ref)return;const data=await host.files.read(ref);if(!ended){url=URL.createObjectURL(new Blob([new Uint8Array(data)],{type:'image/png'}));setPreview(url);}}
      catch(problem){if(!ended)setError(message(problem));}
      finally{if(ref)await host.files.remove(ref.id);if(!ended)setPreviewBusy(false);}
    });},180);
    return()=>{ended=true;clearTimeout(timer);if(url)URL.revokeObjectURL(url);};
  },[host,params,mode==='svg'?output?.id:undefined]);
  useEffect(()=>()=>{generation.current++;},[]);
  async function save(){if(lock.current)return;lock.current=true;setBusy(true);setError('');const token=++generation.current;try{const result=await host.run(mode,{inputs:host.inputs,params});if(token!==generation.current){for(const ref of result.outputs)await host.files.remove(ref.id);return;}if(output)await host.files.remove(output.id);setOutput(result.outputs[0]);}catch(problem){if(token===generation.current)setError(message(problem));}finally{lock.current=false;if(token===generation.current)setBusy(false);}}
  useEffect(()=>{
    let cancelled=false;
    const key=JSON.stringify([mode,params]);
    if((mode==='favicon'||mode==='svg')&&attempt.current!==key)queueMicrotask(()=>{if(!cancelled){attempt.current=key;void save();}});
    return()=>{cancelled=true;};
  },[host,mode,params]);
  async function download(){if(output)try{await host.download(output);}catch(problem){setError(message(problem));}}
  const number=(key:string,min:number,max:number,step=1)=><label key={key}>{l[key]}<input type="number" aria-label={l[key]} min={min} max={max} step={step} value={Number(params[key])} onChange={e=>change(key,e.target.valueAsNumber)}/></label>;
  return <section className="workspace-result image-workspace" aria-label={u.workspace}><WorkspaceStrip scene={scene} headline={busy?u.working:output?u.editComplete:u.ready} reset={u.reset} onReset={()=>{generation.current++;host.reset();}} finished={!!output} completion={output&&duration?u.done!.replace('{time}',duration):undefined}/><div className="workspace-sheet"><Guide ui={u} action={mode} done={!!output}/><div className="control-bar" role="group" aria-label={u.controls}><fieldset className="image-settings" disabled={busy}><legend className="sr-only">{u.settings}</legend>
    {mode==='crop'&&<><label>{l.aspect}<select value={String(params.aspect)} onChange={e=>change('aspect',e.target.value)}>{['free','1:1','4:3','16:9','custom'].map(v=><option key={v} value={v}>{l[v]}</option>)}</select></label>{['cropX','cropY','cropWidth','cropHeight'].map(key=>number(key,key==='cropX'||key==='cropY'?0:0.01,key==='cropX'||key==='cropY'?99.99:100,0.01))}{params.aspect==='custom'&&['ratioWidth','ratioHeight'].map(key=>number(key,1,20000))}</>}
    {mode==='rotate'&&<><label>{l.angle}<select value={String(params.angle)} onChange={e=>change('angle',e.target.value)}>{['0','90','180','270'].map(v=><option key={v} value={v}>{l[v]}</option>)}</select></label>{['flipX','flipY'].map(key=><label key={key}><input type="checkbox" checked={params[key]===true} onChange={e=>change(key,e.target.checked)}/>{l[key]}</label>)}</>}
    {mode==='svg'&&['svgWidth','svgHeight'].map(key=>number(key,1,20000))}</fieldset>
    <button className="primary" disabled={busy||previewBusy||!!error&&mode!=='favicon'} onClick={()=>output?void download():void save()}>{output?u.download:u[`buttonPlain.${mode}`]}</button><button className="secondary help-button" aria-label={u.help} aria-expanded={help} aria-controls="edit-help" onClick={()=>setHelp(!help)}>{u.helpSymbol}</button></div><Outcome text={u[`outcomePlain.${mode}`]!}/><div id="edit-help" hidden={!help}><p>{u[`${mode}Help`]}</p></div>
    {error&&<p role="alert">{error}</p>}<figure className="image-editor-preview" aria-busy={previewBusy}><figcaption>{u.livePreview}</figcaption>{preview?<img src={preview} alt={u.livePreview}/>:<p>{u.previewWorking}</p>}</figure>{mode==='favicon'&&<pre>{u.faviconSnippet}</pre>}</div></section>;
}
