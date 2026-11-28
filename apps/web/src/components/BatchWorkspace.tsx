import { formatNumber } from '@repo/core';
import { resolveContent } from '@repo/core';
import { lazy, Suspense, useEffect, useState, type ReactNode } from 'react';
import { formatCount, formatFileSize, independentFormat } from '@repo/core';
import { BadgeCards, Foot, PrivacyLine } from '../../../../packages/tools/pdf-kit/src/ui/ToolLayout';
import type { ActionSpec, ArtifactRef, JsonValue, WorkspaceHost } from '@repo/core/contract';
import type { EachSummary } from '@repo/core/runtime';
import { useCopy, stringMessages } from '../locale-copy';

const CsvTextOptions = lazy(() => import('../../../../packages/tools/sheet-kit/src/ui/CsvTextOptions'));

export default function BatchWorkspace({host,action,scene,onUnlockFirst}:{host:WorkspaceHost;action:ActionSpec;scene?:ReactNode;onUnlockFirst?:()=>void}) {
  const {messages:m, locale} = useCopy();
  const countMessages = stringMessages(m);
  const content=resolveContent(host.manifest,host.locale);
  const format=m.batchFormats[independentFormat(host.manifest.id,action.id)! as keyof typeof m.batchFormats];
  const [result,setResult]=useState<{outputs:ArtifactRef[];summary:EachSummary}>(),[progress,setProgress]=useState(''),[error,setError]=useState(''),[attempt,setAttempt]=useState(0),[downloadError,setDownloadError]=useState('');
  const [keepText, setKeepText] = useState<boolean>();
  const [downloadsInProgress, setDownloadsInProgress] = useState(0);
  const schema = host.manifest.operations.find(operation => operation.id === action.operation)!.params;
  const writesCsv = !!schema.keepText;
  useEffect(()=>{
    let ended=false;setResult(undefined);setError('');setDownloadError('');
    const options={...action.params,...Object.fromEntries(Object.entries(host.initialParams).filter(([key])=>Object.hasOwn(schema,key)))};
    if (writesCsv && keepText !== undefined) options.keepText = keepText;
    void host.run('__for-each',{inputs:host.inputs,params:{operation:action.operation,options}},p=>{
      if(!ended)setProgress(m.batchProgress.replace('{done}',formatNumber(Math.min((p.done??0)+1,host.inputs.length), locale)).replace('{total}',formatNumber(host.inputs.length,locale)).replace('{name}',host.inputs[Math.min(p.done??0,host.inputs.length-1)]!.name));
    }).then(value=>{if(!ended)setResult({outputs:value.outputs,summary:value.summary as unknown as EachSummary});},()=>{if(!ended)setError(m.batchError);});
    return()=>{ended=true;};
  },[host,action,attempt,schema,writesCsv,keepText]);
  const archive=result?.outputs.find(ref=>ref.id===result.summary.archive);
  const u=content.ui;
  const validating=host.manifest.id==='text-kit'&&(action.operation==='json'&&host.initialParams.jsonMode==='validate'||action.operation==='xml'&&host.initialParams.xmlMode==='validate');
  function detailText(detail?:JsonValue){const location=detail as {line?:number;col?:number;path?:string}|undefined;return location?.line?u.errorLocation?.replace('{line}',String(location.line)).replace('{col}',String(location.col)):location?.path?u.errorPath?.replace('{path}',location.path):'';}
  function validation(summary?:JsonValue){
    const value=summary as {valid?:boolean;errors?:{code:string;line:number;col:number}[]}|undefined;
    if(typeof value?.valid!=='boolean')return null;
    return <div role={value.valid?'status':'alert'}><p>{value.valid?u.valid:u.invalid}</p>{value.errors?.map((error,i)=><p key={i}>{content.errorMessages[error.code]} {detailText(error)}</p>)}</div>;
  }
  async function download(ref: ArtifactRef) {
    setDownloadError('');
    setDownloadsInProgress(count => count + 1);
    try { await host.download(ref); }
    catch { setDownloadError(m.batchDownloadError); }
    finally { setDownloadsInProgress(count => count - 1); }
  }
  function changeKeepText(value: boolean) {
    for (const ref of result?.outputs ?? []) void host.files.remove(ref.id);
    setResult(undefined);
    setError('');
    setProgress('');
    setKeepText(value);
  }
  const first = result && !archive ? result.outputs.find(ref => result.summary.files.some(file => file.outputs[0] === ref.id)) : undefined;
  const failed = !!error || !!result && !result.summary.completed;
  const primary = failed ? <button className="pdf-primary primary" onClick={()=>setAttempt(n=>n+1)}>{m.batchRetry}</button>
    : archive ? <button className="pdf-primary primary" onClick={()=>void download(archive)}>{m.batchZip}</button>
    : first ? <button className="pdf-primary primary" onClick={()=>void download(first)}>{m.batchDownload.replace('{name}',first.name)}</button>
    : result ? null : <button className="pdf-primary primary" disabled>{m.working}</button>;
  const count = (n: number) => (n === 1 ? m.file : m.files).replace('{n}', formatNumber(n, locale));
  return <section className="workspace-result tool-layout batch-workspace" aria-label={content.ui[`action.${action.id}`]}>
    <div className="tool-files">
      <div className="tool-files-heading"><h2>{count(host.inputs.length)}</h2></div>
      <BadgeCards other={m.fileBadgeOther} busy={false} items={host.inputs.map(input => {
        const file = result?.summary.files.find(item => item.input === input.id);
        return { id: input.id, name: input.name, meta: [formatFileSize(input.bytes, locale)], extra: file && (file.error
          ? <p role="status" className="tool-file-meta">{input.name}{m.selectionSeparator}{content.errorMessages[file.error]||m.batchError} {detailText(file.errorDetail)}</p>
          : <>{validation(file.summary)}
            {file.outputs.filter(id => id !== first?.id).map(id => { const ref = result!.outputs.find(ref => ref.id === id)!; return <button type="button" className="secondary batch-download" key={id} onClick={() => void download(ref)}>{m.batchDownload.replace('{name}', ref.name)}</button>; })}
            {file.warnings?.map((warning,i)=><p role="status" className="tool-file-meta" key={i}>{u[`warning.${warning.code}`]?.replace('{count}',String((warning.detail as {count?:number}|undefined)?.count??0))}</p>)}
          </>) };
      })}/>
    </div>
    <div className="tool-side">
      <div className="tool-side-body">
        <div className="workspace-heading">{scene}<h2 role="status">{result?formatCount(countMessages,'batchReady',result.summary.completed, undefined, locale):error?m.error:progress||m.working}</h2><button className="text-button" onClick={()=>host.reset()}>{content.ui.reset||m.homeBack}</button></div>
        <div className="step-guide"><h2 className="step-question">{validating?u.validationResult:m.batchQuestion.replace('{format}',format)}</h2><p className="step-help">{m.batchHelp}</p></div>
        {writesCsv && <Suspense fallback={null}>
          <CsvTextOptions label={content.paramLabels.keepText!} ui={u} keepText={keepText ?? (host.initialParams.keepText === true)}
            disabled={(!result && !error) || downloadsInProgress > 0} onChange={changeKeepText}/>
        </Suspense>}
        {onUnlockFirst&&result?.summary.files.some(file=>file.error==='locked-pdf')&&<button className="secondary" onClick={onUnlockFirst}>{content.ui.unlockFirst}</button>}
        {downloadError&&<p role="alert">{downloadError}</p>}
        {result?.summary.archiveError&&<p role="alert">{m.batchArchiveError}</p>}
        {failed&&<p role="alert">{error||m.batchEmpty}</p>}
      </div>
      <Foot outcome={<p className="step-outcome">{(validating?u.validationHelp!:formatCount(countMessages,result?.summary.archiveError?'batchOutcomeFiles':'batchOutcome',result?.summary.completed??host.inputs.length,{format}, locale)).split('**').map((part,i)=>i%2?<strong key={i}>{part}</strong>:part)}</p>}
        lock={<PrivacyLine text={m.privacyTag}/>}>{primary}</Foot>
    </div>
  </section>;
}
