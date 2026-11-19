import { useEffect, useRef, useState, type ReactNode } from 'react';
import type { ArtifactRef, JsonValue, OperationResult, WorkspaceHost } from '@repo/core/contract';
import { fileBadge, formatCount, formatFileSize, resolveContent } from '@repo/core';
import { OptionField, PrivacyLine } from '../../../pdf-kit/src/ui/ToolLayout';
import { offeredEncodings } from '../encodings';
import { useCopy } from '../../../../../apps/web/src/locale-copy';
import { Outcome } from '../../../image-convert/src/ui/Guide';

interface Validation { valid:boolean;errors:{line:number;col:number;code:string}[];duplicateKeys?:number }
interface EncodingSummary {
  detected: string;
  confidence: number;
  alternatives: { label: string; confidence: number }[];
  replacements: number;
  preview: string;
}
interface Props {
  host:WorkspaceHost;scene?:ReactNode;duration?:string;onAddFiles?:()=>void;
  onStateChange?:(state:'idle'|'working'|'done'|'error')=>void;
  onOptionsChange?:(operation:string,params:Record<string,JsonValue>,inputs:ArtifactRef[])=>void;
}
export default function Workspace({host,scene,duration,onAddFiles,onStateChange,onOptionsChange}:Props) {
  const { messages } = useCopy();
  const c=resolveContent(host.manifest,host.locale),u=c.ui,l=c.paramLabels;
  const operation=String(host.initialParams.mode??'json'),schema=host.manifest.operations.find(op=>op.id===operation)!.params;
  const [params,setParams]=useState<Record<string,JsonValue>>(()=>Object.fromEntries(Object.entries(schema).map(([key,spec])=>[key,host.initialParams[key]??spec.default])));
  const [files,setFiles]=useState(host.inputs),[busy,setBusy]=useState(false),[error,setError]=useState(''),[result,setResult]=useState<OperationResult>();
  const generation=useRef(0),lock=useRef(false),attempted=useRef(false),outputs=useRef<ArtifactRef[]>([]);
  const validate=operation==='json'&&params.jsonMode==='validate'||operation==='xml'&&params.xmlMode==='validate';
  const compare = operation === 'compare';
  const action = operation === 'json' ? params.jsonMode === 'validate' ? 'json-validator' : params.jsonMode === 'minify' ? 'minify-json' : 'json-formatter'
    : operation === 'subtitles' ? host.initialParams.subFormat === 'vtt' ? 'srt-to-vtt' : host.initialParams.subFormat === 'srt' ? 'vtt-to-srt' : 'shift-subtitle-timing'
    : operation === 'encoding' ? host.initialParams.bom === true ? 'csv-utf8-for-excel' : 'convert-to-utf8'
    : host.manifest.actions.find(item => item.operation === operation)!.id;
  const ready = files.length === (compare ? 2 : 1);
  useEffect(()=>{onOptionsChange?.(operation,params,files);},[operation,params,files]);
  useEffect(()=>()=>{generation.current++;},[]);
  const message=(e:unknown)=>{
    const error=e as {code?:string;detail?:{line?:number;col?:number;path?:string}};
    let text=c.errorMessages[error?.code??'internal-error']??c.errorMessages['internal-error']!;
    if(error?.detail?.line)text+=' '+u.errorLocation!.replace('{line}',String(error.detail.line)).replace('{col}',String(error.detail.col));
    if(error?.detail?.path)text+=' '+u.errorPath!.replace('{path}',error.detail.path);
    return text;
  };
  function clear(){generation.current++;for(const ref of outputs.current)void host.files.remove(ref.id);outputs.current=[];setResult(undefined);setError('');}
  async function run(){
    if(lock.current||!ready)return;lock.current=true;attempted.current=true;clear();const token=generation.current;setBusy(true);onStateChange?.('working');
    try{
      const value=await host.run(operation,{inputs:files,params});
      if(token!==generation.current){for(const ref of value.outputs)await host.files.remove(ref.id);return;}
      outputs.current=value.outputs;setResult(value);
      onStateChange?.((value.summary as unknown as Validation|undefined)?.valid===false?'error':'done');
    }catch(e){if(token===generation.current){setError(message(e));onStateChange?.('error');}}
    finally{lock.current=false;if(token===generation.current)setBusy(false);}
  }
  useEffect(()=>{if(attempted.current)void run();},[params,files]);
  function change(key:string,value:JsonValue){clear();setParams(current=>({...current,[key]:value}));}
  function remove(index:number){if(files.length===1){host.reset();return;}clear();setFiles(current=>current.filter((_,i)=>i!==index));}
  async function download(ref: ArtifactRef) {
    try { await host.download(ref); }
    catch (e) { setError(message(e)); }
  }
  function swap() {
    clear();
    setFiles(current => [current[1]!, current[0]!]);
  }
  const validation=result?.summary as unknown as Validation|undefined;
  const warningText=(code:string,detail?:JsonValue)=>u[`warning.${code}`]?.replace('{count}',String((detail as {count?:number}|undefined)?.count??0));
  const encoding = operation === 'encoding' ? result?.summary as unknown as EncodingSummary | undefined : undefined;
  const identical = compare && (result?.summary as { identical?: boolean } | undefined)?.identical;
  const patch = result?.outputs[0], report = compare ? result?.outputs[1] : undefined;
  const confidence = (value: number) => new Intl.NumberFormat(host.locale, { style: 'percent' }).format(value / 100);
  const primary=patch?(compare?u.downloadPatch:u.download):operation==='xml'&&validate?l.validate:operation==='xml'&&params.xmlMode==='minify'?l.minify:u[`button.${action}`];
  return <section className="workspace-result tool-layout" aria-label={u.workspace}>
    <div className="tool-files"><div className="tool-files-heading"><h2>{formatCount(u,'fileCount',files.length)}</h2></div>
      <ol className="tool-file-cards" aria-label={u.files}>{files.map((file,index)=>{
        const badge=fileBadge(file.name,u.fileBadgeOther!);
        return <li className="tool-file-card" key={file.id}>
          <button className="tool-remove secondary" aria-label={u.removeFile!.replace('{name}',file.name)} disabled={busy} onClick={()=>remove(index)}>{u.removeSymbol}</button>
          <div className="tool-thumb"><span className={`type-badge type-${badge.kind}`} aria-hidden="true">{badge.label}</span></div>
          <p className="tool-file-name" title={file.name}>{file.name}</p><p className="tool-file-meta">{compare && <>{index === 0 ? u.compareOriginal : u.compareRevised} · </>}{formatFileSize(file.bytes,host.locale)}</p>
        </li>;
      })}{onAddFiles&&(!compare||files.length<2)&&<li className="tool-add-cell"><button className="tool-file-add secondary" disabled={busy} onClick={onAddFiles}><span aria-hidden="true">+</span>{u.addFiles ?? messages.selectionAdd}</button></li>}</ol>
      {compare && ready && <button className="secondary tool-sort" disabled={busy} onClick={swap}>{u.compareSwap}</button>}
    </div>
    <div className="tool-side"><div className="tool-side-body">
      <div className="workspace-heading">{scene}<div><h2 role="status">{busy?u.working:validation?.valid===false?u.invalid:result?u.complete:u.ready}</h2>{result&&duration&&<p className="muted">{u.done!.replace('{time}',duration)}</p>}</div><button className="text-button" onClick={()=>host.reset()}>{u.reset}</button></div>
      <h3>{u[`action.${action}`]}</h3>
      <div className="tool-controls">{Object.entries(schema).filter(([key])=>key!=='mode').map(([key,spec])=>{
        if (key === 'sourceEncoding' && spec.type === 'enum') return <label key={key}>{l[key]}
          <select value={String(params[key])} disabled={busy} onChange={event => change(key, event.currentTarget.value)}>
            {!offeredEncodings.some(label => label === params[key]) && <option value={String(params[key])}>{l[String(params[key])]}</option>}
            {offeredEncodings.map(label => <option key={label} value={label}>{l[label]}</option>)}
          </select>
        </label>;
        if (spec.type === 'number') return <label key={key}>{l[key]}
          <input type="number" min={spec.min} max={spec.max} step={spec.step} defaultValue={Number(params[key])} disabled={busy}
            onBlur={event => {
              const input = event.currentTarget;
              const number = input.valueAsNumber;
              const value = Number.isFinite(number) ? Math.max(spec.min, Math.min(spec.max, Math.round(number))) : Number(params[key]);
              input.value = String(value);
              if (value !== params[key]) change(key, value);
            }}
            onKeyDown={event => { if (event.key === 'Enter') event.currentTarget.blur(); }}/>
          {key === 'shiftMs' && <span className="muted">{u.shiftHelp}</span>}
        </label>;
        if(spec.type==='enum')return <OptionField key={key} name={key} values={[...spec.values]} value={String(params[key])} labels={l} ui={u} disabled={busy} onChange={value=>change(key,value)}/>;
        if(spec.type==='boolean')return <OptionField key={key} name={key} values={['true','false']} value={String(params[key])} labels={l} ui={u} disabled={busy} onChange={value=>change(key,value==='true')}/>;
        return null;
      })}</div>
      {operation==='json-yaml'&&params.indent==='tab'&&<p>{u.yamlIndentNote}</p>}
      {error&&<p role="alert">{error}</p>}
      {compare && !ready && <p>{u.compareNeedsFiles}</p>}
      {identical && <p role="status">{u.compareIdentical}</p>}
      {encoding && <div className="text-encoding-result" role="status">
        <p>{u.detectedEncoding!.replace('{label}', encoding.detected).replace('{confidence}', confidence(encoding.confidence))}</p>
        {encoding.alternatives.length > 0 && <p>{u.encodingAlternatives!.replace('{labels}',
          new Intl.ListFormat(host.locale).format(encoding.alternatives.map(item => item.label)))}</p>}
        <p>{u.encodingReplacements!.replace('{count}', new Intl.NumberFormat(host.locale).format(encoding.replacements))}</p>
        <p><strong>{u.encodingPreview}</strong></p>
        <pre>{encoding.preview}</pre>
      </div>}
      {validate&&validation&&<div aria-label={u.validationResult} role={validation.valid?'status':'alert'}>
        <p><strong>{validation.valid?u.valid:u.invalid}</strong></p>
        {validation.errors.map((item,i)=><p key={i}>{message({code:item.code,detail:item})}</p>)}
      </div>}
      {result?.warnings?.map((warning,i)=><p role="status" key={i}>{warningText(warning.code,warning.detail)}</p>)}
    </div><div className="tool-side-foot"><Outcome text={validate?u.validationHelp!:u[`outcome.${action}`]!}/>
      <button className="pdf-primary primary" disabled={busy || !ready || identical} onClick={() => void (patch ? download(patch) : run())}>{primary}</button>
      {report && <button className="secondary tool-sort" onClick={() => void download(report)}>{u.downloadReport}</button>}
      <PrivacyLine text={u.privacyLine!}/>
    </div></div>
  </section>;
}
