import {useEffect,useRef,useState,type ReactNode} from 'react';
import {formatCount,formatFileSize,resolveContent} from '@repo/core';
import type {ArtifactRef,JsonValue,WorkspaceHost} from '@repo/core/contract';
import type {PhotoDetails} from '../engine/details';
import {Guide,Outcome} from './Guide';
import WorkspaceStrip from './WorkspaceStrip';
import {changeLine,Foot,ImageCards,PrivacyLine,type CardItem} from './Layout';
/** The details found are listed on each photo's card; the panel removes them. */
export default function PhotoWorkspace({host,scene,duration,onStateChange,onOptionsChange,onAddFiles}:{host:WorkspaceHost;scene?:ReactNode;duration?:string|undefined;onStateChange?:(state:'idle'|'working'|'done'|'error')=>void;onOptionsChange?:(operation:string,params:Record<string,JsonValue>,inputs:ArtifactRef[])=>void;onAddFiles?:(()=>void)|undefined}){
  const c=resolveContent(host.manifest,host.locale),u=c.ui;
  const [files,setFiles]=useState(host.inputs);
  const [photos,setPhotos]=useState<(PhotoDetails&{id:string})[]>([]),[output,setOutput]=useState<ArtifactRef>(),[error,setError]=useState(''),[busy,setBusy]=useState(true),[attempt,setAttempt]=useState(0);
  const generation=useRef(0),lock=useRef(false);
  const message=(e:unknown)=>c.errorMessages[(e as {code?:string})?.code??'internal-error']??c.errorMessages['internal-error']!;
  useEffect(()=>{onOptionsChange?.('remove-details',{mode:'remove-details'},files);},[host,files]);
  useEffect(()=>{let ended=false;setBusy(true);setError('');void host.run('photo-details',{inputs:host.inputs,params:{}}).then(result=>{if(!ended)setPhotos((result.summary as unknown as {photos:(PhotoDetails&{id:string})[]}).photos);},e=>{if(!ended)setError(message(e));}).finally(()=>{if(!ended)setBusy(false);});return()=>{ended=true;generation.current++;};},[host,attempt]);
  async function run(){if(lock.current)return;lock.current=true;setBusy(true);setError('');onStateChange?.('working');const token=++generation.current;
    try{const result=await host.run('remove-details',{inputs:files,params:{}});if(token!==generation.current){for(const ref of result.outputs)await host.files.remove(ref.id);return;}setOutput(result.outputs[0]);onStateChange?.('done');}
    catch(e){if(token===generation.current){setError(message(e));onStateChange?.('error');}}finally{lock.current=false;if(token===generation.current)setBusy(false);}
  }
  function remove(ref:ArtifactRef){
    if(files.length===1){generation.current++;host.reset();return;}
    if(output){void host.files.remove(output.id);setOutput(undefined);}
    setFiles(current=>current.filter(file=>file.id!==ref.id));
  }
  const single=output&&files.length===1?files[0]:undefined;
  const items:CardItem[]=files.map(ref=>{
    const photo=photos.find(item=>item.id===ref.id);
    return {file:ref,meta:[single?changeLine(u.sizeChange!,formatFileSize(ref.bytes,host.locale),<b>{formatFileSize(output!.bytes,host.locale)}</b>):formatFileSize(ref.bytes,host.locale)],
      status:photo?<><dl className="photo-details">{(['camera','date','location','software','comment'] as const).map(key=><div key={key}><dt>{u[`photo.${key}`]}</dt><dd>{key==='location'?u[photo.location?'photoYes':'photoNo']:photo[key]||u.photoUnknown}</dd></div>)}</dl>{photo.orientation!==1&&<p className="tool-file-meta">{u.photoOrientation}</p>}</>:undefined};
  });
  return <section className="workspace-result tool-layout image-workspace photo-workspace" aria-label={u.photoWorkspace} data-testid="image-workspace">
    <div className="tool-files">
      <div className="tool-files-heading"><h2>{formatCount(u,'inBox',files.length,undefined,host.locale)}</h2></div>
      <ImageCards host={host} items={items} selectLabel={u.select!} onRemove={remove} removeLabel={u['extra.remove']!} removeSymbol={u['extra.removeSymbol']!} busy={busy}
        onAdd={onAddFiles&&files.length<50?onAddFiles:undefined} addLabel={u['extra.add']!}/>
    </div>
    <div className="tool-side">
      <div className="tool-side-body">
        <WorkspaceStrip scene={scene} headline={busy?u.working:output?u.editComplete:u.photoFound} reset={u.reset} onReset={()=>{generation.current++;host.reset();}} finished={!!output} completion={output&&duration?u.done!.replace('{time}',duration):undefined}/>
        <Guide ui={u} action="remove-details" done={!!output}/>
        {output&&<p className="tool-note">{u.photoRemoved}</p>}
        {error&&<p role="alert">{error}</p>}
      </div>
      <Foot outcome={<Outcome text={u[files.length>1?'outcome.remove-details':'outcome.remove-detailsOne']!}/>} lock={<PrivacyLine text={u['extra.lock']!}/>}>
        <button type="button" className="pdf-primary primary" disabled={busy} onClick={()=>{if(output)void host.download(output).catch(e=>setError(message(e)));else if(!photos.length)setAttempt(n=>n+1);else void run();}}>{output?u.download:!photos.length&&error?u.retry:u['button.remove-details']}</button>
      </Foot>
    </div>
  </section>;
}
