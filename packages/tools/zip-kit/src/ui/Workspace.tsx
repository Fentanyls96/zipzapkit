import { formatNumber } from '@repo/core';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import type { ArtifactRef, JsonValue, WorkspaceHost } from '@repo/core/contract';
import { fileBadge, formatCount, formatFileSize, resolveContent } from '@repo/core';
import { Guide, Outcome } from '../../../image-convert/src/ui/Guide';
import WorkspaceStrip from '../../../image-convert/src/ui/WorkspaceStrip';
import { BadgeCards, CheckOption, FileStrip, Foot, OptionField, PrivacyLine } from '../../../pdf-kit/src/ui/ToolLayout';
import { useCopy } from '../../../../../apps/web/src/locale-copy';
interface Entry { index:number; name:string; size:number; compressed:number; directory:boolean }
export default function Workspace({host,scene,duration,onOptionsChange}:{host:WorkspaceHost;scene?:ReactNode;duration?:string;onOptionsChange?:(operation:string,params:Record<string,JsonValue>,inputs:ArtifactRef[])=>void}) {
  const {messages}=useCopy();
  const c=resolveContent(host.manifest,host.locale),u=c.ui,l=c.paramLabels,unzip=host.initialParams.mode==='unzip';
  const [level,setLevel]=useState(String(host.initialParams.level??'6')),[keep,setKeep]=useState(host.initialParams.keepFolders!==false);
  const [entries,setEntries]=useState<Entry[]>([]),[selected,setSelected]=useState<number[]>([]),[busy,setBusy]=useState(false),[error,setError]=useState(''),[outputs,setOutputs]=useState<ArtifactRef[]>([]);
  const [files,setFiles]=useState(host.inputs);
  const [inspectionAttempt,setInspectionAttempt]=useState(0),[skipped,setSkipped]=useState(0);
  const [page,setPage]=useState(0),[total,setTotal]=useState(0),[allIndices,setAllIndices]=useState<number[]>([]);const initialized=useRef(false);
  useEffect(()=>{onOptionsChange?.(unzip?'inspect':'zip',{level,keepFolders:keep},files);},[host,level,keep,files]);
  const generation=useRef(0),lock=useRef(false);const msg=(e:unknown)=>c.errorMessages[(e as {code?:string})?.code??'internal-error'];
  useEffect(()=>{let ended=false;if(unzip){setBusy(true);setError('');void host.run('inspect',{inputs:host.inputs,params:{page}}).then(result=>{if(!ended){const summary=result.summary as unknown as {entries:Entry[];totalEntries:number;fileIndices:number[];skippedEntries:number};setSkipped(summary.skippedEntries);setEntries(summary.entries);setTotal(summary.totalEntries);setAllIndices(summary.fileIndices);if(!initialized.current){setSelected(summary.fileIndices);initialized.current=true;}}},e=>{if(!ended)setError(msg(e)??'');}).finally(()=>{if(!ended)setBusy(false);});}return()=>{ended=true;generation.current++;};},[host,page,inspectionAttempt]);
  async function run(indices=selected,download=false) {
    if(lock.current)return;lock.current=true;setBusy(true);setError('');const token=++generation.current;
    try {
      for(const ref of outputs)await host.files.remove(ref.id);setOutputs([]);
      const result=await host.run(unzip?'extract':'zip',{inputs:unzip?host.inputs:files,params:unzip?{selected:JSON.stringify(indices)}:{level,keepFolders:keep}});
      if(token!==generation.current){for(const ref of result.outputs)await host.files.remove(ref.id);return;}
      setOutputs(result.outputs);if(download)for(const ref of result.outputs)await host.download(ref);
    }catch(e){if(token===generation.current)setError(msg(e)??'');}finally{lock.current=false;if(token===generation.current)setBusy(false);}
  }
  function choose(indices:number[]){setSelected(indices);for(const ref of outputs)void host.files.remove(ref.id);setOutputs([]);}
  const download=async()=>{try{for(const ref of outputs)await host.download(ref);}catch(e){setError(msg(e)??'');}};
  const archive=host.inputs[0]!;
  const reset=()=>{generation.current++;host.reset();};
  const clear=()=>{for(const ref of outputs)void host.files.remove(ref.id);setOutputs([]);};
  const primary=unzip
    ?<button className="pdf-primary primary" disabled={busy||!selected.length&&!error} onClick={()=>{if(!initialized.current)setInspectionAttempt(n=>n+1);else void run(selected,true);}}>{error&&!initialized.current?u.retry:!selected.length?u['buttonPlain.unzip']:formatCount(u,'button.unzip',selected.length, undefined, host.locale)}</button>
    :<button className="pdf-primary primary" disabled={busy} onClick={()=>outputs.length?void download():void run()}>{outputs.length?u.download:formatCount(u,'button.zip',files.length, undefined, host.locale)}</button>;
  return <section className="workspace-result tool-layout zip-workspace" aria-label={u.workspace}>
    <div className="tool-files">
      {unzip?<>
        <FileStrip name={archive.name} other={u.fileBadgeOther!} meta={formatFileSize(archive.bytes,host.locale)} changeLabel={messages.changeFile} onChange={reset}/>
        <div className="table-wrap zip-entries"><table aria-label={u.entries}><thead><tr><th>{u.name}</th><th>{u.size}</th><th>{u.compressed}</th><th>{u.download}</th></tr></thead><tbody>{entries.map(e=><tr key={e.index}><th scope="row">{!e.directory&&<input type="checkbox" aria-label={u.select!.replace('{name}',e.name)} checked={selected.includes(e.index)} disabled={busy} onChange={event=>choose(event.target.checked?[...selected,e.index]:selected.filter(i=>i!==e.index))}/>} <span className={`type-badge type-${fileBadge(e.name,u.fileBadgeOther!).kind}`} aria-hidden="true">{fileBadge(e.name,u.fileBadgeOther!).label}</span> {e.name}</th><td>{formatFileSize(e.size,host.locale)}</td><td>{formatFileSize(e.compressed,host.locale)}</td><td>{e.directory?u.folder:<button className="secondary" disabled={busy} onClick={()=>void run([e.index],true)}>{u.downloadOne}</button>}</td></tr>)}</tbody></table>
          {!busy&&!entries.length&&!error&&<p>{u.empty}</p>}
          {total>100&&<nav aria-label={l.page}><button className="secondary" disabled={busy||page===0} onClick={()=>setPage(page-1)}>{u.previous}</button><span>{u.page!.replace('{start}',formatNumber(page*100+1,host.locale)).replace('{end}',formatNumber(Math.min((page+1)*100,total),host.locale)).replace('{total}',formatNumber(total,host.locale))}</span><button className="secondary" disabled={busy||(page+1)*100>=total} onClick={()=>setPage(page+1)}>{u.next}</button></nav>}
        </div>
      </>:<>
        <div className="tool-files-heading"><h2>{(files.length===1?messages.file:messages.files).replace('{n}',formatNumber(files.length,host.locale))}</h2></div>
        <BadgeCards other={u.fileBadgeOther!} busy={busy} items={files.map(ref=>({id:ref.id,name:ref.name,meta:[formatFileSize(ref.bytes,host.locale)]}))}
          onRemove={index=>{if(files.length===1){reset();return;}clear();setFiles(current=>current.filter((_,i)=>i!==index));}} removeLabel={messages.removeFile} removeSymbol="×"/>
      </>}
    </div>
    <div className="tool-side">
      <div className="tool-side-body">
        <WorkspaceStrip scene={scene} headline={busy?u.working:outputs.length?u.complete:u.ready} reset={u.reset} onReset={reset} finished={!!outputs.length} completion={outputs.length&&duration?u.done!.replace('{time}',duration):undefined}/>
        <Guide ui={u} action={unzip?'unzip':'zip'} done={!!outputs.length}/>
        <div className="tool-controls">
          {!unzip&&<><OptionField name="level" values={['0','1','6','9']} value={level} labels={l} ui={u} disabled={busy} cards onChange={value=>{setLevel(value);clear();}}/>
            <CheckOption label={l.keepFolders!} checked={keep} disabled={busy} onChange={value=>{setKeep(value);clear();}}/></>}
          {unzip&&<div className="zip-selection"><button className="secondary" disabled={busy||!allIndices.length} onClick={()=>void run(allIndices,true)}>{u.downloadAll}</button><button className="secondary" disabled={busy} onClick={()=>choose(allIndices)}>{u.selectAll}</button><button className="secondary" disabled={busy} onClick={()=>choose([])}>{u.selectNone}</button></div>}
          <p className="tool-note">{u.helpText}</p>
        </div>
        {host.inputs.some(ref=>ref.type==='application/msword')&&<p role="status">{u.legacyDoc}</p>}
        {error&&<p role="alert">{error}</p>}
        {unzip&&skipped>0&&<p role="status">{formatCount(u,'skippedEntries',skipped, undefined, host.locale)}</p>}
      </div>
      <Foot outcome={<Outcome text={unzip&&!initialized.current?u['outcomePlain.unzip']!:formatCount(u,unzip?'outcome.unzip':'outcome.zip',unzip?selected.length:files.length, undefined, host.locale)}/>} lock={<PrivacyLine text={messages.privacyTag}/>}>{primary}</Foot>
    </div>
  </section>;
}
