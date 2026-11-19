import ExtraWorkspace from './ExtraWorkspace';
import { isExtraMode } from '../extra-options.js';
import {formatNumber} from '@repo/core';
import Editor from './Editor';
import PhotoWorkspace from './PhotoDetails';
import { Guide, Outcome } from './Guide';
import { useEffect, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { formatCount, formatFileSize, resolveContent } from '@repo/core';
import type { ArtifactRef, JsonValue, Progress, WorkspaceHost } from '@repo/core/contract';
import WorkspaceStrip from './WorkspaceStrip';
import type { ConvertedFile } from '../engine/index.js';

function ConverterWorkspace({ host, duration, scene, onStateChange, onOptionsChange }: { host: WorkspaceHost; duration?: string; scene?: ReactNode; onStateChange?: (state: 'idle' | 'over' | 'working' | 'done' | 'error') => void; onOptionsChange?: (operation:string,params:Record<string,JsonValue>,inputs:ArtifactRef[])=>void }) {
  const content = resolveContent(host.manifest,host.locale), ui = content.ui, labels = content.paramLabels;
  const [helpOpen,setHelpOpen] = useState(false);
  const [params,setParams] = useState(host.initialParams);
  const [support,setSupport] = useState<{decodes:string[];encodes:string[]}>();
  const [outputs,setOutputs] = useState<ArtifactRef[]>([]);
  const [details,setDetails] = useState<ConvertedFile[]>([]);
  const [failures,setFailures] = useState<Record<string,string>>({});
  const [selected,setSelected] = useState(host.inputs[0]!.id);
  const [preview,setPreview] = useState<{before:string;after?:string}>();
  const [previewError,setPreviewError] = useState(false);
  const [running,setRunning] = useState(false), [bundling,setBundling] = useState(false);
  const [finished,setFinished] = useState(false);
  const [resultsCurrent,setResultsCurrent] = useState(false);
  const [progress,setProgress] = useState<Progress>(), [error,setError] = useState('');
  const lock = useRef(false), generation = useRef(0);
  useEffect(()=>{onOptionsChange?.('convert',params,host.inputs);},[host,params,host.inputs]);
  const source = host.inputs.find(ref => ref.id === selected)!;
  const info = details.find(file => file.inputId === selected);
  const output = outputs.find(ref => ref.id === info?.outputId);
  const message = (problem:unknown, fallback='internal-error') => content.errorMessages[(problem as {code?:string})?.code ?? fallback] ?? content.errorMessages[fallback]!;
  const change = (key:string,value:JsonValue) => {setParams(previous=>({...previous,[key]:value}));setResultsCurrent(false);};
  const byteSize = (ref:ArtifactRef) => {
    const exact = formatCount(ui,'byteSize',ref.bytes,{bytes:new Intl.NumberFormat(host.locale).format(ref.bytes)}, host.locale);
    return <span title={exact} aria-label={exact}>{formatFileSize(ref.bytes,host.locale)}</span>;
  };
  const dimensions = (width:number,height:number) => ui.dimensions!.replace('{width}',formatNumber(width,host.locale)).replace('{height}',formatNumber(height,host.locale));
  useEffect(()=>{
    let ended=false;
    void host.run('capabilities',{inputs:[],params:{}}).then(result=>{if(!ended)setSupport(result.summary as unknown as {decodes:string[];encodes:string[]});},problem=>{if(!ended)setError(message(problem));});
    return ()=>{ended=true;generation.current++;};
  },[host]);
  useEffect(()=>{
    let ended=false;const urls:string[]=[];
    setPreview(undefined);setPreviewError(false);
    async function url(ref:ArtifactRef) {const data=await host.files.read(ref);if(ended)return '';const value=URL.createObjectURL(new Blob([new Uint8Array(data)],{type:ref.type}));urls.push(value);return value;}
    void (async()=>{try{const before=await url(source),after=output ? await url(output) : undefined;if(!ended)setPreview({before,...after ? {after} : {}});}catch{if(!ended)setPreviewError(true);}})();
    return ()=>{ended=true;for(const value of urls)URL.revokeObjectURL(value);};
  },[host,source,output]);
  async function convert() {
    if(lock.current)return;lock.current=true;setRunning(true);setFinished(false);setResultsCurrent(false);setError('');setFailures({});setProgress(undefined);
    const token=++generation.current;
    const old=outputs;setOutputs([]);setDetails([]);
    try {
      await Promise.all(old.map(ref=>host.files.remove(ref.id)));
      const result=await host.run('convert',{inputs:host.inputs,params},value=>{if(token===generation.current)setProgress(value);});
      if(token!==generation.current){await Promise.all(result.outputs.map(ref=>host.files.remove(ref.id)));return;}
      setOutputs(result.outputs);setDetails((result.summary as unknown as {files:ConvertedFile[]}).files);
      setFailures(Object.fromEntries((result.warnings ?? []).map(warning=>[(warning.detail as {inputId:string}).inputId,content.errorMessages[warning.code] ?? content.errorMessages['image-invalid']!])));
      setFinished(true);
      setResultsCurrent(true);
    } catch(problem){if(token===generation.current){setError(message(problem));setFinished(true);}}
    finally{lock.current=false;if(token===generation.current)setRunning(false);}
  }
  async function downloadAll() {
    if(lock.current)return;lock.current=true;setBundling(true);setError('');
    let zip:ArtifactRef|undefined;const token=generation.current;
    try {const result=await host.run('bundle',{inputs:outputs,params:{}});zip=result.outputs[0];if(zip && token===generation.current)await host.download(zip);}
    catch(problem){if(token===generation.current)setError(message(problem,'export-failed'));}
    finally{if(zip)await host.files.remove(zip.id);lock.current=false;if(token===generation.current)setBundling(false);}
  }
  const busy=running||bundling;
  const skipped=Object.keys(failures).length;
  const completed=ui[skipped ? 'batchSummary' : 'complete']!.replace('{converted}',formatNumber(outputs.length,host.locale)).replace('{skipped}',formatNumber(skipped,host.locale));
  const headline=busy ? ui.working : finished ? outputs.length ? completed : ui.failed : formatCount(ui,'inBox',host.inputs.length, undefined, host.locale);
  const downloadPrimary=outputs.length>0 && resultsCurrent;
  const valid=Number.isFinite(Number(params.quality))&&Number(params.quality)>=0&&Number(params.quality)<=1&&(params.resize!==true||['maxWidth','maxHeight'].every(key=>Number.isInteger(params[key])&&Number(params[key])>=1&&Number(params[key])<=20000));
  const downloadOne=()=>{const ref=outputs[0];if(ref)void host.download(ref).catch(problem=>setError(message(problem,'export-failed')));};
  useEffect(()=>{if(error || previewError)onStateChange?.('error');},[error,previewError,onStateChange]);
  return <section className="workspace-result image-workspace" aria-label={ui.workspace} data-testid="image-workspace">
    <WorkspaceStrip scene={scene} headline={headline} reset={ui.reset} onReset={()=>{generation.current++;host.reset();}} finished={finished} completion={finished && duration ? ui.done!.replace('{time}',duration) : undefined} />
    <div className="workspace-sheet">
    <Guide ui={ui} action="convert" done={downloadPrimary}/>
    <div className="control-bar" role="group" aria-label={ui.controls}>
      <fieldset className="image-settings" disabled={busy}><legend className="sr-only">{ui.settings}</legend>
        <label>{labels.format}<select aria-label={labels.format} value={String(params.format)} onChange={event=>change('format',event.target.value)}>{['image/jpeg','image/png','image/webp'].map(type=><option key={type} value={type} disabled={support && !support.encodes.includes(type)}>{labels[type]}</option>)}</select></label>
        <label>{labels.quality}<input aria-label={labels.quality} type="number" min="0" max="1" step="0.01" value={Number(params.quality)} disabled={params.format==='image/png'} onChange={event=>change('quality',event.target.valueAsNumber)} /></label>
        <label className="toggle"><input type="checkbox" checked={params.resize===true} onChange={event=>change('resize',event.target.checked)} />{labels.resize}</label>
        {params.resize===true && <><label>{labels.maxWidth}<input type="number" aria-label={labels.maxWidth} min="1" max="20000" step="1" value={Number(params.maxWidth)} onChange={event=>change('maxWidth',event.target.valueAsNumber)} /></label><label>{labels.maxHeight}<input type="number" aria-label={labels.maxHeight} min="1" max="20000" step="1" value={Number(params.maxHeight)} onChange={event=>change('maxHeight',event.target.valueAsNumber)} /></label><label className="toggle"><input type="checkbox" checked={params.keepAspect===true} onChange={event=>change('keepAspect',event.target.checked)} />{labels.keepAspect}</label></>}
        {params.format==='image/jpeg' && <label>{labels.background}<input type="color" aria-label={labels.background} value={String(params.background)} onChange={event=>change('background',event.target.value)} /></label>}
      </fieldset>
      <button className={downloadPrimary ? 'secondary' : 'primary'} disabled={busy||!valid||!support||!support.encodes.includes(String(params.format))} onClick={()=>void convert()}>{formatCount(ui,'button.convert',host.inputs.length, undefined, host.locale)}</button>
      {outputs.length>1 && <button className="secondary" disabled={!output||busy} onClick={()=>{if(output)void host.download(output).catch(problem=>setError(message(problem,'export-failed')));}}>{ui.downloadSelected}</button>}
      <button className={downloadPrimary ? 'primary' : 'secondary'} disabled={!outputs.length||busy} onClick={()=>outputs.length===1 ? downloadOne() : void downloadAll()}>{outputs.length>1 ? ui.downloadAll : ui.download}</button>
      <button className="secondary help-button" aria-label={ui.help} aria-expanded={helpOpen} aria-controls="image-help" onClick={()=>setHelpOpen(value=>!value)}>{ui.helpSymbol}</button>
    </div>
    <Outcome text={formatCount(ui,downloadPrimary?'outcomeReady.convert':'outcome.convert',downloadPrimary?outputs.length:host.inputs.length,{format:labels[String(params.format)]!}, host.locale)}/>
    <div id="image-help" className="workspace-help" hidden={!helpOpen}><div className="image-support">{support ? <><p>{ui.decodes}: {support.decodes.map(type=>ui[type]).join(', ')||ui.none}</p><p>{ui.encodes}: {support.encodes.map(type=>ui[type]).join(', ')||ui.none}</p></> : <p>{ui.detecting}</p>}</div><p>{ui.formatNote}</p><p>{ui.qualityNote}</p></div>

      <div className="image-results"><div className="table-wrap"><table aria-label={ui.files}><thead><tr><th scope="col">{ui.name}</th><th scope="col">{ui.original}</th><th scope="col">{ui.result}</th></tr></thead><tbody>{host.inputs.map((ref,index)=>{
        const detail=details.find(file=>file.inputId===ref.id), result=outputs.find(out=>out.id===detail?.outputId);
        const done=progress?.done??0, current=running && index===done, checked=running && index<done;
        return <tr key={ref.id} aria-selected={ref.id===selected} data-testid={`image-file-${index}`}><th scope="row"><button className="text-button" aria-label={ui.select!.replace('{name}',ref.name)} aria-pressed={ref.id===selected} onClick={()=>setSelected(ref.id)}>{ref.name}</button></th><td>{byteSize(ref)}{detail && <p>{dimensions(detail.originalWidth,detail.originalHeight)}</p>}</td><td>{result ? <>{byteSize(result)}<p>{dimensions(detail!.width,detail!.height)}</p>{result.bytes>ref.bytes && <p>{ui.larger}</p>}</> : failures[ref.id] ? <p role="status">{failures[ref.id]}</p> : running ? <><span>{checked ? ui.checked : current ? progress?.stage==='encode' ? ui.encoding : ui.decoding : ui.waiting}</span></> : ui.pending}</td></tr>;
      })}</tbody></table></div>
      <div className="image-comparison" aria-busy={!preview && !previewError}>{[false,true].map(after=><figure key={String(after)}><figcaption>{after ? ui.after : ui.before}</figcaption>{(after ? preview?.after : preview?.before) ? <img src={after ? preview!.after : preview!.before} alt={`${after ? ui.after : ui.before}: ${source.name}`} onError={()=>setPreviewError(true)} /> : <p className="muted">{after ? ui.previewEmpty : ui.previewLoading}</p>}</figure>)}</div>
      {previewError && <p role="status">{ui.previewError}</p>}
      </div>
    {running && <div role="status"><p>{ui.progress!.replace('{done}',formatNumber(Math.min((progress?.done??0)+1,host.inputs.length),host.locale)).replace('{total}',formatNumber(host.inputs.length,host.locale))}</p></div>}
    {error && <p role="alert">{error}</p>}
    </div>
  </section>;
}

export default function Workspace(props: Parameters<typeof ConverterWorkspace>[0] & { onAddFiles?: () => void }) {
  const mode = props.host.initialParams.mode;
  if (isExtraMode(mode)) return <ExtraWorkspace key={props.host.inputs.map(file => file.id).join(',')} {...props} mode={mode} />;
  if(props.host.initialParams.mode==='remove-details')return <PhotoWorkspace {...props}/>;
  return props.host.initialParams.mode && props.host.initialParams.mode !== 'convert' ? <Editor {...props} /> : <ConverterWorkspace {...props} />;
}
