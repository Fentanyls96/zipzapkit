import { useEffect, useRef, useState, type ReactNode } from 'react';
import type { ArtifactRef, JsonValue, WorkspaceHost } from '@repo/core/contract';
import { resolveContent } from '@repo/core';
import { Guide, Outcome } from './Guide';
import WorkspaceStrip from './WorkspaceStrip';
import { CheckOption, Foot, ImageStrip, OptionField, PrivacyLine } from './Layout';
/** One-image editors: the file strip and the live preview on the left, the choices on the right. */
export default function Editor({host,scene,duration}:{host:WorkspaceHost;scene?:ReactNode;duration?:string}) {
  const c=resolveContent(host.manifest,host.locale),u=c.ui,l=c.paramLabels,mode=String(host.initialParams.mode);
  const [params,setParams]=useState(host.initialParams),[preview,setPreview]=useState(''),[previewBusy,setPreviewBusy]=useState(false),[output,setOutput]=useState<ArtifactRef>(),[busy,setBusy]=useState(false),[error,setError]=useState('');
  // After the first save, changing a choice saves again.
  const [saved,setSaved]=useState(false);
  const generation=useRef(0),lock=useRef(false),previewQueue=useRef(Promise.resolve()),attempt=useRef('');
  const file=host.inputs[0]!;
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
  async function save(){if(lock.current)return;lock.current=true;setBusy(true);setError('');const token=++generation.current;try{const result=await host.run(mode,{inputs:host.inputs,params});if(token!==generation.current){for(const ref of result.outputs)await host.files.remove(ref.id);return;}if(output)await host.files.remove(output.id);setOutput(result.outputs[0]);setSaved(true);}catch(problem){if(token===generation.current)setError(message(problem));}finally{lock.current=false;if(token===generation.current)setBusy(false);}}
  useEffect(()=>{
    let cancelled=false;
    const key=JSON.stringify([mode,params]);
    if((mode==='favicon'||mode==='svg')&&attempt.current!==key)queueMicrotask(()=>{if(!cancelled){attempt.current=key;void save();}});
    return()=>{cancelled=true;};
  },[host,mode,params]);
  // Crop and rotate: once saved, a changed choice is saved again after the preview settles.
  useEffect(()=>{
    if(mode==='favicon'||mode==='svg'||!saved||output||busy||previewBusy||error)return;
    const timer=setTimeout(()=>{void save();},280);
    return()=>clearTimeout(timer);
  },[mode,saved,output,busy,previewBusy,error,params]);
  async function download(){if(output)try{await host.download(output);}catch(problem){setError(message(problem));}}
  const number=(key:string,min:number,max:number,step=1)=><label key={key}>{l[key]}<input type="number" aria-label={l[key]} min={min} max={max} step={step} value={Number(params[key])} onChange={e=>change(key,e.target.valueAsNumber)}/></label>;
  return <section className="workspace-result tool-layout image-workspace image-editor" aria-label={u.workspace}>
    <div className="tool-files">
      <ImageStrip file={file} locale={host.locale} other={u.menuBadge!} changeLabel={u.changeFile!} onChange={()=>{generation.current++;host.reset();}}/>
      <figure className="image-editor-preview" aria-busy={previewBusy}><figcaption>{u.livePreview}</figcaption>{preview?<img src={preview} alt={u.livePreview}/>:<p>{u.previewWorking}</p>}</figure>
      {mode==='favicon'&&<pre className="image-snippet">{u.faviconSnippet}</pre>}
    </div>
    <div className="tool-side">
      <div className="tool-side-body">
        <WorkspaceStrip scene={scene} headline={busy?u.working:output?u.editComplete:u[`action.${mode}`]} reset={u.reset} onReset={()=>{generation.current++;host.reset();}} finished={!!output} completion={output&&duration?u.done!.replace('{time}',duration):undefined}/>
        <Guide ui={u} action={mode} done={!!output}/>
        <p className="tool-note">{u[`${mode}Help`]}</p>
        <fieldset className="extra-settings" disabled={busy}><legend className="sr-only">{u.settings}</legend><div className="tool-controls">
          {mode==='crop'&&<><OptionField name="aspect" values={['free','1:1','4:3','16:9','custom']} value={String(params.aspect)} labels={l} ui={u} disabled={busy} cards onChange={value=>change('aspect',value)}/>
            <div className="tool-pair">{['cropX','cropY','cropWidth','cropHeight'].map(key=>number(key,key==='cropX'||key==='cropY'?0:0.01,key==='cropX'||key==='cropY'?99.99:100,0.01))}</div>
            {params.aspect==='custom'&&<div className="tool-pair">{['ratioWidth','ratioHeight'].map(key=>number(key,1,20000))}</div>}</>}
          {mode==='rotate'&&<><OptionField name="angle" values={['0','90','180','270']} value={String(params.angle)} labels={l} ui={u} disabled={busy} cards onChange={value=>change('angle',value)}/>
            {['flipX','flipY'].map(key=><CheckOption key={key} label={l[key]!} checked={params[key]===true} onChange={value=>change(key,value)}/>)}</>}
          {mode==='svg'&&<div className="tool-pair">{['svgWidth','svgHeight'].map(key=>number(key,1,20000))}</div>}
        </div></fieldset>
        {error&&<p role="alert">{error}</p>}
      </div>
      <Foot outcome={<Outcome text={u[`outcomePlain.${mode}`]!}/>} lock={<PrivacyLine text={u['extra.lock']!}/>}>
        <button type="button" className="pdf-primary primary" disabled={busy||previewBusy||!!error&&mode!=='favicon'} onClick={()=>output?void download():void save()}>{output?u.download:u[`buttonPlain.${mode}`]}</button>
      </Foot>
    </div>
  </section>;
}
