import {useEffect,useRef,useState,type ReactNode} from 'react';
import {resolveContent} from '@repo/core';
import type {ArtifactRef,JsonValue,WorkspaceHost} from '@repo/core/contract';
import type {PhotoDetails} from '../engine/details';
import {Guide,Outcome} from './Guide';
export default function PhotoWorkspace({host,scene,onStateChange,onOptionsChange}:{host:WorkspaceHost;scene?:ReactNode;onStateChange?:(state:'idle'|'working'|'done'|'error')=>void;onOptionsChange?:(operation:string,params:Record<string,JsonValue>,inputs:ArtifactRef[])=>void}){
  const c=resolveContent(host.manifest,host.locale),u=c.ui;
  const [photos,setPhotos]=useState<(PhotoDetails&{id:string})[]>([]),[output,setOutput]=useState<ArtifactRef>(),[error,setError]=useState(''),[busy,setBusy]=useState(true),[attempt,setAttempt]=useState(0);
  const generation=useRef(0),lock=useRef(false);
  const message=(e:unknown)=>c.errorMessages[(e as {code?:string})?.code??'internal-error']??c.errorMessages['internal-error']!;
  useEffect(()=>{onOptionsChange?.('remove-details',{mode:'remove-details'},host.inputs);},[host]);
  useEffect(()=>{let ended=false;setBusy(true);setError('');void host.run('photo-details',{inputs:host.inputs,params:{}}).then(result=>{if(!ended)setPhotos((result.summary as unknown as {photos:(PhotoDetails&{id:string})[]}).photos);},e=>{if(!ended)setError(message(e));}).finally(()=>{if(!ended)setBusy(false);});return()=>{ended=true;generation.current++;};},[host,attempt]);
  async function run(){if(lock.current)return;lock.current=true;setBusy(true);setError('');onStateChange?.('working');const token=++generation.current;
    try{const result=await host.run('remove-details',{inputs:host.inputs,params:{}});if(token!==generation.current){for(const ref of result.outputs)await host.files.remove(ref.id);return;}setOutput(result.outputs[0]);onStateChange?.('done');}
    catch(e){if(token===generation.current){setError(message(e));onStateChange?.('error');}}finally{lock.current=false;if(token===generation.current)setBusy(false);}
  }
  return <section className="workspace-result" aria-label={u.photoWorkspace}><div className="workspace-heading">{scene}<h2 role="status">{busy?u.working:output?u['done.remove-details']:u.photoFound}</h2><button className="text-button" onClick={()=>host.reset()}>{u.reset}</button></div>
    <Guide ui={u} action="remove-details" done={!!output}/>
    {output&&<p className="step-help">{u.photoRemoved}</p>}
    {photos.map(photo=><div className="step-guide" key={photo.id}><h3>{host.inputs.find(ref=>ref.id===photo.id)?.name}</h3><dl>{(['camera','date','location','software','comment'] as const).map(key=><div key={key}><dt>{u[`photo.${key}`]}</dt><dd>{key==='location'?u[photo.location?'photoYes':'photoNo']:photo[key]||u.photoUnknown}</dd></div>)}</dl>{photo.orientation!==1&&<p className="step-help">{u.photoOrientation}</p>}</div>)}
    {error&&<p role="alert">{error}</p>}
    <button className="primary" disabled={busy} onClick={()=>{if(output)void host.download(output).catch(e=>setError(message(e)));else if(!photos.length)setAttempt(n=>n+1);else void run();}}>{output?u.download:!photos.length&&error?u.retry:u['button.remove-details']}</button>
    <Outcome text={u[host.inputs.length>1?'outcome.remove-details':'outcome.remove-detailsOne']!}/>
  </section>;
}
