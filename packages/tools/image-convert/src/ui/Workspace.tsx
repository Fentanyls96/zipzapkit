import ExtraWorkspace from './ExtraWorkspace';
import { isExtraMode } from '../extra-options.js';
import Editor from './Editor';
import PhotoWorkspace from './PhotoDetails';
import { Guide, Outcome } from './Guide';
import { useEffect, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { formatCount, formatFileSize, formatNumber, resolveContent } from '@repo/core';
import type { ArtifactRef, JsonValue, Progress, WorkspaceHost } from '@repo/core/contract';
import WorkspaceStrip from './WorkspaceStrip';
import { changeLine, CheckOption, Comparison, Foot, ImageCards, OptionField, PrivacyLine, usePicture, type CardItem } from './Layout';
import type { ConvertedFile } from '../engine/index.js';

const outputTypes = ['image/jpeg', 'image/png', 'image/webp'];

function ConverterWorkspace({ host, presetId, duration, scene, onStateChange, onOptionsChange, onAddFiles }: { host: WorkspaceHost; presetId?: string; duration?: string; scene?: ReactNode; onStateChange?: (state: 'idle' | 'over' | 'working' | 'done' | 'error') => void; onOptionsChange?: (operation:string,params:Record<string,JsonValue>,inputs:ArtifactRef[])=>void; onAddFiles?: (() => void) | undefined }) {
  const content = resolveContent(host.manifest,host.locale), ui = content.ui, labels = content.paramLabels;
  const [params,setParams] = useState(host.initialParams);
  const [files,setFiles] = useState(host.inputs);
  const [support,setSupport] = useState<{decodes:string[];encodes:string[]}>();
  const [outputs,setOutputs] = useState<ArtifactRef[]>([]);
  const [details,setDetails] = useState<ConvertedFile[]>([]);
  const [failures,setFailures] = useState<Record<string,string>>({});
  const [selected,setSelected] = useState(host.inputs[0]!.id);
  const [previewError,setPreviewError] = useState(false);
  const [running,setRunning] = useState(false), [bundling,setBundling] = useState(false);
  const [finished,setFinished] = useState(false);
  const [resultsCurrent,setResultsCurrent] = useState(false);
  // A choice changed after a run: the work runs again by itself.
  const [dirty,setDirty] = useState(false);
  const [progress,setProgress] = useState<Progress>(), [error,setError] = useState('');
  const lock = useRef(false), generation = useRef(0);
  useEffect(()=>{onOptionsChange?.('convert',params,files);},[host,params,files]);
  const source = files.find(ref => ref.id === selected) ?? files[0]!;
  const info = resultsCurrent ? details.find(file => file.inputId === source.id) : undefined;
  const output = info ? outputs.find(ref => ref.id === info.outputId) : undefined;
  const before = usePicture(host, source), after = usePicture(host, output);
  const message = (problem:unknown, fallback='internal-error') => content.errorMessages[(problem as {code?:string})?.code ?? fallback] ?? content.errorMessages[fallback]!;
  const change = (key:string,value:JsonValue) => {setParams(previous=>({...previous,[key]:value}));setResultsCurrent(false);if(finished)setDirty(true);};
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
  useEffect(()=>{if(before?.failed||after?.failed)setPreviewError(true);},[before?.failed,after?.failed]);
  async function convert() {
    if(lock.current)return;lock.current=true;setRunning(true);setFinished(false);setResultsCurrent(false);setDirty(false);setError('');setFailures({});setProgress(undefined);setPreviewError(false);
    const token=++generation.current;
    const old=outputs;setOutputs([]);setDetails([]);
    try {
      await Promise.all(old.map(ref=>host.files.remove(ref.id)));
      const result=await host.run('convert',{inputs:files,params},value=>{if(token===generation.current)setProgress(value);});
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
  const downloadOne=(ref:ArtifactRef|undefined=outputs[0])=>{if(ref)void host.download(ref).catch(problem=>setError(message(problem,'export-failed')));};
  const busy=running||bundling;
  const skipped=Object.keys(failures).length;
  const completed=ui[skipped ? 'batchSummary' : 'complete']!.replace('{converted}',formatNumber(outputs.length,host.locale)).replace('{skipped}',formatNumber(skipped,host.locale));
  // A page for one conversion names itself and asks only what is still open: its output type is already decided.
  const preset=host.manifest.presets.find(item=>item.id===presetId)?.params, page=preset?.format===undefined ? undefined : preset;
  const ask=!page ? 'convert' : page.resize===true ? 'resize' : page.quality!==undefined ? 'compress' : 'convertFixed';
  const headline=busy ? ui.working : finished ? outputs.length ? completed : ui.failed : page ? content.title : ui['action.convert'];
  const downloadPrimary=outputs.length>0 && resultsCurrent;
  const format=String(params.format);
  const fixedFormat=!!page&&page.format===format&&page.resize!==true&&(!support||support.encodes.includes(format));
  const valid=Number.isFinite(Number(params.quality))&&Number(params.quality)>=0&&Number(params.quality)<=1&&(params.resize!==true||['maxWidth','maxHeight'].every(key=>Number.isInteger(params[key])&&Number(params[key])>=1&&Number(params[key])<=20000));
  const canRun=valid&&!!support&&support.encodes.includes(format)&&files.length>0;
  useEffect(()=>{
    if(!dirty||busy||!canRun)return;
    const timer=setTimeout(()=>{void convert();},280);
    return ()=>clearTimeout(timer);
  },[dirty,busy,canRun,params,files]);
  useEffect(()=>{if(error || previewError)onStateChange?.('error');},[error,previewError,onStateChange]);
  function remove(ref:ArtifactRef) {
    if(files.length===1){generation.current++;host.reset();return;}
    setFiles(current=>current.filter(file=>file.id!==ref.id));setResultsCurrent(false);if(finished)setDirty(true);
  }
  const resultFor=(ref:ArtifactRef)=>{const detail=resultsCurrent?details.find(file=>file.inputId===ref.id):undefined;return {detail,result:detail&&outputs.find(out=>out.id===detail.outputId)};};
  const items:CardItem[]=files.map((ref,index)=>{
    const {detail,result}=resultFor(ref);
    const done=progress?.done??0, current=running && index===done, checked=running && index<done;
    if(result&&detail)return {file:ref,name:result.name,meta:[changeLine(ui.sizeChange!,byteSize(ref),<b>{byteSize(result)}</b>),changeLine(ui.sizeChange!,dimensions(detail.originalWidth,detail.originalHeight),dimensions(detail.width,detail.height))],
      status:result.bytes>ref.bytes?<p>{ui.larger}</p>:undefined,
      extra:outputs.length>1?<button className="secondary" type="button" disabled={busy} onClick={()=>downloadOne(result)}>{ui.downloadSelected}</button>:undefined};
    return {file:ref,meta:[byteSize(ref)],status:resultsCurrent&&failures[ref.id]?<p role="status">{failures[ref.id]}</p>:running?<p className="tool-file-meta">{checked ? ui.checked : current ? progress?.stage==='encode' ? ui.encoding : ui.decoding : ui.waiting}</p>:undefined};
  });
  const converted=files.filter(ref=>resultFor(ref).result);
  const total=(refs:ArtifactRef[])=>formatFileSize(refs.reduce((sum,ref)=>sum+ref.bytes,0),host.locale);
  return <section className="workspace-result tool-layout image-workspace" aria-label={ui.workspace} data-testid="image-workspace">
    <div className="tool-files">
      <div className="tool-files-heading"><h2>{formatCount(ui,'inBox',files.length, undefined, host.locale)}</h2>{files.length>1&&<p>{ui.compareHint}</p>}</div>
      <ImageCards host={host} items={items} selected={source.id} onSelect={setSelected} selectLabel={ui.select!} onRemove={remove} removeLabel={ui['extra.remove']!} removeSymbol={ui['extra.removeSymbol']!} busy={busy}
        onAdd={onAddFiles&&files.length<50?onAddFiles:undefined} addLabel={ui['extra.add']!} />
      <Comparison before={before?.url} after={after?.url} beforeLabel={ui.before!} afterLabel={ui.after!} beforeCaption={`${source.name} · ${formatFileSize(source.bytes,host.locale)}`}
        afterCaption={output?`${output.name} · ${formatFileSize(output.bytes,host.locale)}`:undefined} name={source.name} empty={ui.previewEmpty!} loading={ui.previewLoading!} onError={()=>setPreviewError(true)} />
      {previewError && <p role="status">{ui.previewError}</p>}
    </div>
    <div className="tool-side">
      <div className="tool-side-body">
        <WorkspaceStrip scene={scene} headline={headline} reset={ui.reset} onReset={()=>{generation.current++;host.reset();}} finished={finished} completion={finished && duration ? ui.done!.replace('{time}',duration) : undefined} />
        {downloadPrimary&&converted.length>0&&<p className="tool-headline-line"><strong className="tool-headline">{changeLine(ui.sizeChange!,total(converted),total(outputs))}</strong></p>}
        <Guide ui={ui} action="convert" ask={ask} values={{format:labels[format]!}} done={downloadPrimary}/>
        <fieldset className="extra-settings" disabled={busy}><legend className="sr-only">{ui.settings}</legend><div className="tool-controls">
          {!fixedFormat&&<OptionField name="format" values={outputTypes} value={format} labels={labels} ui={ui} disabled={busy} cards unavailable={support?outputTypes.filter(type=>!support.encodes.includes(type)):[]} onChange={value=>change('format',value)}/>}
          <div className="tool-note">{fixedFormat ? null : support ? <><p>{ui.decodes}: {support.decodes.map(type=>ui[type]).join(', ')||ui.none}</p><p>{ui.encodes}: {support.encodes.map(type=>ui[type]).join(', ')||ui.none}</p></> : <p>{ui.detecting}</p>}<p>{ui.formatNote}</p></div>
          <label>{labels.quality}<input aria-label={labels.quality} type="number" min="0" max="1" step="0.01" value={Number(params.quality)} disabled={format==='image/png'} onChange={event=>change('quality',event.target.valueAsNumber)} /></label>
          <p className="tool-note">{ui.qualityNote}</p>
          {format==='image/jpeg' && <label>{labels.background}<input type="color" aria-label={labels.background} value={String(params.background)} onChange={event=>change('background',event.target.value)} /></label>}
          <CheckOption label={labels.resize!} help={ui['option.resize']} checked={params.resize===true} onChange={value=>change('resize',value)} />
          {params.resize===true && <><div className="tool-pair"><label>{labels.maxWidth}<input type="number" aria-label={labels.maxWidth} min="1" max="20000" step="1" value={Number(params.maxWidth)} onChange={event=>change('maxWidth',event.target.valueAsNumber)} /></label><label>{labels.maxHeight}<input type="number" aria-label={labels.maxHeight} min="1" max="20000" step="1" value={Number(params.maxHeight)} onChange={event=>change('maxHeight',event.target.valueAsNumber)} /></label></div>
            <CheckOption label={labels.keepAspect!} checked={params.keepAspect===true} onChange={value=>change('keepAspect',value)} /></>}
        </div></fieldset>
        {running && <div role="status"><p>{ui.progress!.replace('{done}',formatNumber(Math.min((progress?.done??0)+1,files.length),host.locale)).replace('{total}',formatNumber(files.length,host.locale))}</p></div>}
        {error && <p role="alert">{error}</p>}
      </div>
      <Foot outcome={<Outcome text={formatCount(ui,downloadPrimary?'outcomeReady.convert':'outcome.convert',downloadPrimary?outputs.length:files.length,{format:labels[format]!}, host.locale)}/>}
        lock={<PrivacyLine text={ui['extra.lock']!}/>}>
        <button type="button" className="pdf-primary primary" disabled={busy||!downloadPrimary&&!canRun} onClick={()=>{if(downloadPrimary){if(outputs.length===1)downloadOne();else void downloadAll();}else void convert();}}>{downloadPrimary ? outputs.length>1 ? ui.downloadAll : ui.download : formatCount(ui,'button.convert',files.length, undefined, host.locale)}</button>
      </Foot>
    </div>
  </section>;
}

export default function Workspace(props: Parameters<typeof ConverterWorkspace>[0]) {
  const mode = props.host.initialParams.mode;
  if (isExtraMode(mode)) return <ExtraWorkspace key={props.host.inputs.map(file => file.id).join(',')} {...props} mode={mode} />;
  if(props.host.initialParams.mode==='remove-details')return <PhotoWorkspace {...props}/>;
  return props.host.initialParams.mode && props.host.initialParams.mode !== 'convert' ? <Editor {...props} /> : <ConverterWorkspace {...props} />;
}
