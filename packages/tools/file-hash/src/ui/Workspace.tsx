import {useEffect,useRef,useState,type ReactNode} from 'react';
import {resolveContent} from '@repo/core';
import type {ArtifactRef,JsonValue,WorkspaceHost} from '@repo/core/contract';
import {Guide,Outcome} from '../../../image-convert/src/ui/Guide';
export default function Workspace({host,scene,onStateChange,onOptionsChange}:{host:WorkspaceHost;scene?:ReactNode;onStateChange?:(state:'idle'|'working'|'done'|'error')=>void;onOptionsChange?:(operation:string,params:Record<string,JsonValue>,inputs:ArtifactRef[])=>void}){
  const c=resolveContent(host.manifest,host.locale),u=c.ui,l=c.paramLabels;
  const [algorithm,setAlgorithm]=useState(String(host.initialParams.algorithm??'sha256')),[expected,setExpected]=useState(String(host.initialParams.expected??'')),[rows,setRows]=useState<{id:string;name:string;value:string}[]>([]),[output,setOutput]=useState<ArtifactRef>(),[busy,setBusy]=useState(true),[error,setError]=useState(''),[attempt,setAttempt]=useState(0);
  const generation=useRef(0),cache=useRef<{key:string;task:ReturnType<WorkspaceHost['run']>}|undefined>(undefined);
  const message=(e:unknown)=>c.errorMessages[(e as {code?:string})?.code??'internal-error']??c.errorMessages['internal-error']!;
  useEffect(()=>{onOptionsChange?.('hash',{algorithm,expected},host.inputs);},[host,algorithm,expected]);
  useEffect(()=>{
    const token=++generation.current;let ended=false;setBusy(true);setError('');setRows([]);setOutput(undefined);onStateChange?.('working');
    const key=JSON.stringify([algorithm,attempt,host.inputs.map(ref=>ref.id)]);
    if(cache.current?.key!==key)cache.current={key,task:host.run('hash',{inputs:host.inputs,params:{algorithm}})};
    void cache.current.task.then(result=>{if(!ended&&token===generation.current){setRows((result.summary as unknown as {rows:{id:string;name:string;value:string}[]}).rows);setOutput(result.outputs[0]);onStateChange?.('done');}},e=>{if(!ended){setError(message(e));onStateChange?.('error');}}).finally(()=>{if(!ended)setBusy(false);});
    return()=>{ended=true;};
  },[host,algorithm,attempt]);
  const normalized=expected.trim().toLowerCase(),valid=!normalized||new RegExp(`^[a-f0-9]{${{sha1:40,sha256:64,sha512:128}[algorithm]}}$`).test(normalized);
  return <section className="workspace-result" aria-label={u.workspace}><div className="workspace-heading">{scene}<h2 role="status">{busy?u.working:u.ready}</h2><button className="text-button" onClick={()=>host.reset()}>{u.reset}</button></div>
    <Guide ui={u} action="checksum" done={!!output}/><div className="control-bar"><label>{l.algorithm}<select value={algorithm} disabled={busy} onChange={e=>{if(output)void host.files.remove(output.id);setAlgorithm(e.target.value);}}>{['sha256','sha1','sha512'].map(value=><option key={value} value={value}>{l[value]}</option>)}</select></label><label>{l.expected}<input value={expected} maxLength={256} spellCheck={false} aria-invalid={!valid} onChange={e=>setExpected(e.target.value)}/></label>
    <button className="primary" disabled={busy} onClick={()=>{if(output)void host.download(output).catch(e=>setError(message(e)));else setAttempt(n=>n+1);}}>{output?u.download:error?u.retry:u['button.checksum']}</button></div>
    {!valid&&<p role="alert">{u.invalidExpected}</p>}{error&&<p role="alert">{error}</p>}
    {!!rows.length&&<div className="table-wrap"><table><thead><tr><th scope="col">{u.file}</th><th scope="col">{u.value}</th><th scope="col">{l.expected}</th></tr></thead><tbody>{rows.map(row=><tr key={row.id}><th scope="row">{row.name}</th><td style={{overflowWrap:'anywhere'}}>{row.value}</td><td role="status">{valid&&normalized?row.value===normalized?u.match:u.mismatch:u.none}</td></tr>)}</tbody></table></div>}
    <Outcome text={u['outcome.checksum']!}/></section>;
}
