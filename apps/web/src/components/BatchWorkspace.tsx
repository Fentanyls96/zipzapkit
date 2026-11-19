import { useEffect, useState, type ReactNode } from 'react';
import { formatCount, independentFormat } from '@repo/core';
import type { ActionSpec, ArtifactRef, JsonValue, WorkspaceHost } from '@repo/core/contract';
import type { EachSummary } from '@repo/core/runtime';
import { messages as m } from '../messages/en';
const countMessages=Object.fromEntries(Object.entries(m).filter((entry):entry is [string,string]=>typeof entry[1]==='string'));
export default function BatchWorkspace({host,action,scene,onUnlockFirst}:{host:WorkspaceHost;action:ActionSpec;scene?:ReactNode;onUnlockFirst?:()=>void}) {
  const format=m.batchFormats[independentFormat(host.manifest.id,action.id)! as keyof typeof m.batchFormats];
  const [result,setResult]=useState<{outputs:ArtifactRef[];summary:EachSummary}>(),[progress,setProgress]=useState(''),[error,setError]=useState(''),[attempt,setAttempt]=useState(0),[downloadError,setDownloadError]=useState('');
  useEffect(()=>{
    let ended=false;setResult(undefined);setError('');setDownloadError('');
    const schema=host.manifest.operations.find(operation=>operation.id===action.operation)!.params;
    const options={...action.params,...Object.fromEntries(Object.entries(host.initialParams).filter(([key])=>Object.hasOwn(schema,key)))};
    void host.run('__for-each',{inputs:host.inputs,params:{operation:action.operation,options}},p=>{
      if(!ended)setProgress(m.batchProgress.replace('{done}',String(Math.min((p.done??0)+1,host.inputs.length))).replace('{total}',String(host.inputs.length)).replace('{name}',host.inputs[Math.min(p.done??0,host.inputs.length-1)]!.name));
    }).then(value=>{if(!ended)setResult({outputs:value.outputs,summary:value.summary as unknown as EachSummary});},()=>{if(!ended)setError(m.batchError);});
    return()=>{ended=true;};
  },[host,action,attempt]);
  const archive=result?.outputs.find(ref=>ref.id===result.summary.archive);
  const u=host.manifest.content.en.ui;
  const validating=host.manifest.id==='text-kit'&&(action.operation==='json'&&host.initialParams.jsonMode==='validate'||action.operation==='xml'&&host.initialParams.xmlMode==='validate');
  function detailText(detail?:JsonValue){const location=detail as {line?:number;col?:number;path?:string}|undefined;return location?.line?u.errorLocation?.replace('{line}',String(location.line)).replace('{col}',String(location.col)):location?.path?u.errorPath?.replace('{path}',location.path):'';}
  function validation(summary?:JsonValue){
    const value=summary as {valid?:boolean;errors?:{code:string;line:number;col:number}[]}|undefined;
    if(typeof value?.valid!=='boolean')return null;
    return <div role={value.valid?'status':'alert'}><p>{value.valid?u.valid:u.invalid}</p>{value.errors?.map((error,i)=><p key={i}>{host.manifest.content.en.errorMessages[error.code]} {detailText(error)}</p>)}</div>;
  }
  const download=(ref:ArtifactRef)=>{setDownloadError('');void host.download(ref).catch(()=>setDownloadError(m.batchDownloadError));};
  return <section className="workspace-result" aria-label={host.manifest.content.en.ui[`action.${action.id}`]}>
    <div className="workspace-heading">{scene}<h2 role="status">{result?formatCount(countMessages,'batchReady',result.summary.completed):error?m.error:progress||m.working}</h2><button className="text-button" onClick={()=>host.reset()}>{host.manifest.content.en.ui.reset||m.homeBack}</button></div>
    <div className="step-guide"><h2 className="step-question">{validating?u.validationResult:m.batchQuestion.replace('{format}',format)}</h2><p className="step-help">{m.batchHelp}</p></div>
    <p className="step-outcome">{(validating?u.validationHelp!:formatCount(countMessages,result?.summary.archiveError?'batchOutcomeFiles':'batchOutcome',result?.summary.completed??host.inputs.length,{format})).split('**').map((part,i)=>i%2?<strong key={i}>{part}</strong>:part)}</p>
    {onUnlockFirst&&result?.summary.files.some(file=>file.error==='locked-pdf')&&<button className="secondary" onClick={onUnlockFirst}>{host.manifest.content.en.ui.unlockFirst}</button>}
    {downloadError&&<p role="alert">{downloadError}</p>}
    {result?.summary.archiveError&&<p role="alert">{m.batchArchiveError}</p>}
    {archive&&<button className="primary" onClick={()=>download(archive)}>{m.batchZip}</button>}
    {(error||result&&!result.summary.completed)&&<><p role="alert">{error||m.batchEmpty}</p><button className="primary" onClick={()=>setAttempt(n=>n+1)}>{m.batchRetry}</button></>}
    {result&&<ul>{result.summary.files.map(file=>{const input=host.inputs.find(ref=>ref.id===file.input)!;return <li key={file.input}>{file.error?<p role="status">{input.name}{m.selectionSeparator}{host.manifest.content.en.errorMessages[file.error]||m.batchError} {detailText(file.errorDetail)}</p>:<>
      {!file.outputs.length&&<p>{input.name}</p>}{validation(file.summary)}
      {file.outputs.map(id=>{const ref=result.outputs.find(ref=>ref.id===id)!;return <button className={!archive&&id===result.outputs[0]?.id?'primary':'secondary'} key={id} onClick={()=>download(ref)}>{m.batchDownload.replace('{name}',ref.name)}</button>;})}
      {file.warnings?.map((warning,i)=><p role="status" key={i}>{u[`warning.${warning.code}`]?.replace('{count}',String((warning.detail as {count?:number}|undefined)?.count??0))}</p>)}
    </>}</li>;})}</ul>}
  </section>;
}
