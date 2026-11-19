import { formatNumber } from '@repo/core';
import { useEffect, useMemo, useRef, useState, type ReactNode, type PointerEvent } from 'react';
import type { ArtifactRef, JsonValue, OperationResult, WorkspaceHost } from '@repo/core/contract';
import type { EachSummary } from '@repo/core/runtime';
import { formatCount, formatFileSize, matchingActions, resolveContent } from '@repo/core';
import { Guide, Outcome } from '../../../image-convert/src/ui/Guide';
import { parseRanges } from '../engine/ranges';
import SignaturePad from './SignaturePad';
import { FileCards, OptionField, PrivacyLine } from './ToolLayout';
interface Row {input:string;outputs:string[];error?:string;summary?:JsonValue}
interface Signature {png:string;width:number;height:number}
let sessionDrawing='';
/** Scripts outside the bundled font (Chinese, Japanese, Korean, Arabic and others) are drawn with a system font and placed as a picture. */
export const needsTextPicture=(text:string)=>/[^\u0000-\u024F\u0370-\u052F\u1E00-\u20CF]/.test(text);
export function textPicture(text:string):string|undefined{
  if(typeof document==='undefined')return;const canvas=document.createElement('canvas');let px=96;const family='600 {px}px system-ui, "PingFang SC", "Microsoft YaHei", "Noto Sans CJK SC", sans-serif';
  let g:CanvasRenderingContext2D|null;try{g=canvas.getContext('2d');}catch{return;}if(!g)return;
  g.font=family.replace('{px}',String(px));let width=g.measureText(text).width;if(width>4000){px=Math.max(12,Math.floor(px*4000/width));g.font=family.replace('{px}',String(px));width=g.measureText(text).width;}
  if(!(width>0)||width>4072)return;canvas.width=Math.ceil(width)+24;canvas.height=Math.ceil(px*1.4);
  g=canvas.getContext('2d')!;g.font=family.replace('{px}',String(px));g.fillStyle='rgb(102,102,102)';g.textBaseline='alphabetic';g.fillText(text,12,px*1.05);
  return canvas.toDataURL('image/png').split(',')[1];
}
const sensitive=new Set(['watermarkImage','password','signatureText','signatureStrokes','signatureUpload','signatureUploadType','signatureData']);
const safeParams=(params:Record<string,JsonValue>)=>Object.fromEntries(Object.entries(params).filter(([key])=>!sensitive.has(key)));
export interface UpgradeProps {
  onAddFiles?:()=>void;
  host:WorkspaceHost;scene?:ReactNode;duration?:string;
  onStateChange?:(state:'idle'|'working'|'done'|'error')=>void;
  onOptionsChange?:(operation:string,params:Record<string,JsonValue>,inputs:ArtifactRef[])=>void;
  onModeChange:(mode:string,params:Record<string,JsonValue>,inputs?:ArtifactRef[])=>void;
  onUnlockFirst:()=>void;
  onUnlocked?:(inputs:ArtifactRef[])=>void;
}
export default function UpgradeWorkspace({host,scene,duration,onStateChange,onOptionsChange,onModeChange,onUnlockFirst,onUnlocked,onAddFiles}:UpgradeProps) {
  const c=resolveContent(host.manifest,host.locale),u=c.ui,l=c.paramLabels,mode=String(host.initialParams.mode);
  const [files,setFiles]=useState(host.inputs),[pageCounts,setPageCounts]=useState<Record<string,number>>({});
  const [params,setParams]=useState(()=>safeParams(host.initialParams)),[password,setPassword]=useState('');
  const [busy,setBusy]=useState(false),[error,setError]=useState(''),[locked,setLocked]=useState(false),[outputs,setOutputs]=useState<ArtifactRef[]>([]),[rows,setRows]=useState<Row[]>([]),[archive,setArchive]=useState<string>(),[progress,setProgress]=useState('');
  const [count,setCount]=useState(0),[preview,setPreview]=useState(''),[previewSize,setPreviewSize]=useState({width:1,height:1}),[previewError,setPreviewError]=useState(''),[previewBusy,setPreviewBusy]=useState(false),[previewAttempt,setPreviewAttempt]=useState(0);
  const [strokes,setStrokes]=useState(sessionDrawing),[typed,setTyped]=useState(''),[uploaded,setUploaded]=useState(''),[keepDrawing,setKeepDrawing]=useState(params.keepDrawing===true||!!sessionDrawing),[signature,setSignature]=useState<Signature>(),[signatureBusy,setSignatureBusy]=useState(false),[signatureError,setSignatureError]=useState('');
  const autoAttempt=useRef(false);
  const mounted=useRef(true),running=useRef(false),resultRefs=useRef<ArtifactRef[]>([]),previewUrl=useRef(''),queue=useRef<Promise<unknown>>(Promise.resolve()),previewRoot=useRef<HTMLDivElement>(null),drag=useRef<{id:number;offsetX:number;offsetY:number}|undefined>(undefined);
  const batch=files.length>1,hasPreview=['numbers','watermark','sign'].includes(mode),kind=String(params.signatureKind??'draw');
  const textError=(value:unknown)=>c.errorMessages[(value as {code?:string})?.code??'internal-error']??c.errorMessages['internal-error']!;
  useEffect(()=>{mounted.current=true;return()=>{mounted.current=false;if(previewUrl.current)URL.revokeObjectURL(previewUrl.current);};},[]);
  useEffect(()=>{onOptionsChange?.(mode,params,files);},[mode,params,files,host]);
  useEffect(()=>{
    if(!hasPreview)return;let ended=false;
    void host.run('inspect',{inputs:files.slice(0,1),params:{}}).then(result=>{
      if(!ended){const data=result.summary as {total?:number;documents?:{id:string;pages:unknown[]}[]};setCount(Number(data?.total??0));setPageCounts(Object.fromEntries((data?.documents??[]).map(doc=>[doc.id,doc.pages.length])));}
    }).catch(value=>{if(!ended){setError(textError(value));setLocked((value as {code?:string})?.code==='locked-pdf');}});
    return()=>{ended=true;};
  },[host,files,hasPreview]);
  function invalidate(){
    for(const ref of resultRefs.current)void host.files.remove(ref.id);resultRefs.current=[];
    setOutputs([]);setRows([]);setArchive(undefined);setError('');setLocked(false);onStateChange?.('idle');
  }
  function change(key:string,value:JsonValue){invalidate();setParams(current=>({...current,[key]:value}));}
  const firstPage=Number(params.firstPage??1),ranges=String(params.ranges??'');
  let valid=true;
  if(mode==='protect')valid=password.length>0&&new TextEncoder().encode(password).length<=127;
  if(mode==='numbers')valid=Number.isInteger(firstPage)&&firstPage>=1&&(!count||firstPage<=count)&&Number.isInteger(Number(params.startNumber??1))&&Number(params.startNumber??1)>=0&&Number(params.startNumber??1)<=999999&&Number.isInteger(Number(params.fontSize??12))&&Number(params.fontSize??12)>=6&&Number(params.fontSize??12)<=144;
  if(mode==='watermark')valid=!!String(params.watermarkText??'DRAFT').trim()&&Number.isInteger(Number(params.watermarkSize??48))&&Number(params.watermarkSize??48)>=6&&Number(params.watermarkSize??48)<=144&&Number(params.opacity??0.25)>=0.05&&Number(params.opacity??0.25)<=1;
  if((mode==='watermark'||mode==='sign')&&ranges&&count){try{parseRanges(ranges,count);}catch{valid=false;}}
  if(mode==='sign')valid=valid&&!!signature&&!signatureBusy;
  const previewValid=mode==='sign'?(!ranges||!count||(()=>{try{parseRanges(ranges,count);return true;}catch{return false;}})()):valid;
  const watermarkValue=String(params.watermarkText??'DRAFT'),watermarkImage=useMemo(()=>mode==='watermark'&&needsTextPicture(watermarkValue)?textPicture(watermarkValue):undefined,[mode,watermarkValue]);
  const previewParams:Record<string,JsonValue>=mode==='sign'?{mode,ranges}:watermarkImage?{...params,watermarkImage}:params;
  const optionsKey=JSON.stringify(previewParams);
  // Signature pixels and passwords stay outside the shell's reusable option state.
  useEffect(()=>{
    if(mode!=='sign')return;
    let ended=false;setSignature(undefined);setSignatureError('');
    const source=kind==='draw'?strokes:kind==='type'?typed:uploaded;
    if(!source){setSignatureBusy(false);return;}
    setSignatureBusy(true);
    const timer=setTimeout(()=>{
      queue.current=queue.current.catch(()=>{}).then(async()=>{
        if(ended||!mounted.current)return;
        try{
          const result=await host.run('signature',{inputs:[],params:{signatureKind:kind,...(kind==='draw'?{signatureStrokes:strokes}:kind==='type'?{signatureText:typed}:{signatureUpload:uploaded})}});
          if(!ended&&mounted.current)setSignature(result.summary as unknown as Signature);
        }catch(value){if(!ended&&mounted.current)setSignatureError(textError(value));}
        finally{if(!ended&&mounted.current)setSignatureBusy(false);}
      });
    },250);
    return()=>{ended=true;clearTimeout(timer);};
  },[mode,kind,strokes,typed,uploaded,host]);
  useEffect(()=>{
    if(!hasPreview||!count||!previewValid||busy||outputs.length)return;
    let ended=false;setPreviewBusy(true);setPreviewError('');
    const timer=setTimeout(()=>{
      queue.current=queue.current.catch(()=>{}).then(async()=>{
        if(ended||!mounted.current)return;let ref:ArtifactRef|undefined;
        try{
          const result=await host.run('preview',{inputs:files.slice(0,1),params:{...previewParams,mode}});ref=result.outputs[0];
          if(!ref||ended||!mounted.current)return;
          const bytes=await host.files.read(ref);if(ended||!mounted.current)return;
          const url=URL.createObjectURL(new Blob([new Uint8Array(bytes)],{type:'image/png'}));
          if(previewUrl.current)URL.revokeObjectURL(previewUrl.current);previewUrl.current=url;setPreview(url);
          const dimensions=result.summary as {width?:number;height?:number};setPreviewSize({width:dimensions?.width??1,height:dimensions?.height??1});
        }catch(value){if(!ended&&mounted.current)setPreviewError(textError(value));}
        finally{if(ref)await host.files.remove(ref.id);if(!ended&&mounted.current)setPreviewBusy(false);}
      });
    },200);
    return()=>{ended=true;clearTimeout(timer);};
  },[host,files,hasPreview,count,previewValid,busy,optionsKey,previewAttempt,outputs.length]);
  function updateStrokes(value:string){invalidate();setStrokes(value);if(keepDrawing)sessionDrawing=value;}
  async function choosePicture(file:File|undefined){
    if(!file)return;invalidate();setSignatureError('');
    if(file.size>10000000){setSignatureError(c.errorMessages['file-too-large']!);return;}
    const reader=new FileReader();
    reader.onerror=()=>setSignatureError(c.errorMessages['image-invalid']!);
    reader.onload=()=>{if(mounted.current)setUploaded(String(reader.result).split(',')[1]??'');};reader.readAsDataURL(file);
  }
  async function run(){
    if(running.current||!valid)return;running.current=true;setBusy(true);setError('');setLocked(false);onStateChange?.('working');
    const options={...params,mode,...(['protect','unlock'].includes(mode)?{password}:{}),...(mode==='sign'&&signature?{signatureData:signature.png}:{}),...(watermarkImage?{watermarkImage}:{})};
    setPassword('');
    try{
      await queue.current.catch(()=>{});
      if(!mounted.current)return;
      const result=await host.run(batch?'__for-each':mode,{inputs:files,params:batch?{operation:mode,options}:options},p=>{
        if(mounted.current)setProgress(u.progress!.replace('{done}',formatNumber(p.done??0,host.locale)).replace('{total}',formatNumber(p.total??0,host.locale)));
      });
      if(!mounted.current){for(const ref of result.outputs)await host.files.remove(ref.id);return;}
      resultRefs.current=result.outputs;setOutputs(result.outputs);
      if(batch){const summary=result.summary as unknown as EachSummary;setRows(summary.files);setArchive(summary.archive);setLocked(summary.files.some(row=>row.error==='locked-pdf'));if(summary.archiveError)setError(c.errorMessages[summary.archiveError]??u.downloadFailed!);onStateChange?.(summary.failed?'error':'done');}
      else{setRows([{input:files[0]!.id,outputs:result.outputs.map(ref=>ref.id),...(result.summary===undefined?{}:{summary:result.summary})}]);onStateChange?.('done');}
      if(mode==='sign'&&!keepDrawing){setStrokes('');setTyped('');setUploaded('');setSignature(undefined);}
    }catch(value){if(mounted.current){setError(textError(value));setLocked((value as {code?:string})?.code==='locked-pdf');onStateChange?.('error');}}
    finally{running.current=false;if(mounted.current){setPassword('');setBusy(false);setProgress('');}}
  }
  async function download(ref:ArtifactRef|undefined){if(!ref||running.current)return;running.current=true;try{await host.download(ref);}catch(value){setError(textError(value));}finally{running.current=false;}}
  useEffect(()=>{if(mode==='text'&&!autoAttempt.current){autoAttempt.current=true;void run();}},[mode]);
  function select(name:string,values:string[],fallback:string){return <OptionField name={name} values={values} value={String(params[name]??fallback)} labels={l} ui={u} disabled={busy} onChange={value=>change(name,value)}/>;}
  function number(name:string,fallback:number,min:number,max:number,step=1){return <label>{l[name]}<input aria-label={l[name]} type="number" min={min} max={max} step={step} value={Number(params[name]??fallback)} disabled={busy} onChange={e=>change(name,Number.isFinite(e.target.valueAsNumber)?e.target.valueAsNumber:'')}/></label>;}
  const successful=rows.filter(row=>!row.error),done=rows.length>0;
  const primary=done?(batch?u.batchZip:u.download):u[`buttonPlain.${mode}`];
  const operations=[...new Set(matchingActions(files,[host.manifest]).map(choice=>choice.action.operation))];
  const signatureFraction=Math.min(Number(params.signatureWidth??0.3),signature?previewSize.height/previewSize.width*0.8*signature.width/signature.height:0.8),signatureHeight=signature?signatureFraction*previewSize.width/previewSize.height*signature.height/signature.width:0;
  const x=Math.min(1-signatureFraction,Number(params.signatureX??0.1)),y=Math.min(1-signatureHeight,Number(params.signatureY??0.75));
  function moveSignature(clientX:number,clientY:number,offsetX=0,offsetY=0){const rect=previewRoot.current?.getBoundingClientRect();if(!rect||busy)return;invalidate();setParams(current=>({...current,signatureX:Math.max(0,Math.min(1-signatureFraction,(clientX-rect.left)/rect.width-offsetX)),signatureY:Math.max(0,Math.min(1-signatureHeight,(clientY-rect.top)/rect.height-offsetY))}));}
  function pointerMove(event:PointerEvent<HTMLImageElement>){if(drag.current?.id===event.pointerId)moveSignature(event.clientX,event.clientY,drag.current.offsetX,drag.current.offsetY);}
  const pdfOutputs=outputs.filter(ref=>ref.type==='application/pdf');
  return <section className="workspace-result pdf-workspace tool-layout" aria-label={u.workspace}>
    <div className="tool-files">
      <div className="tool-files-heading"><h2>{formatCount(u,'fileCount',files.length, undefined, host.locale)}</h2></div>
      <FileCards host={host} files={files} pageCounts={pageCounts} queue={queue} active={!busy} busy={busy} mode={mode} onRemove={index=>{if(files.length===1){host.reset();return;}invalidate();setFiles(current=>current.filter((_,i)=>i!==index));}} {...(onAddFiles?{onAdd:onAddFiles}:{})}/>
    </div>
    <div className="tool-side"><div className="tool-side-body">
    <div className="workspace-heading">{scene}<div><h2 role="status">{busy?u.working:done?mode==='text'?u.textDone:formatCount(u,'batchReady',successful.length, undefined, host.locale):formatCount(u,'ready',files.length, undefined, host.locale)}</h2>{done&&duration&&<p className="muted">{u.done!.replace('{time}',duration)}</p>}</div><button className="text-button" onClick={()=>{setPassword('');host.reset();}}>{busy?u.cancel:u.reset}</button></div>
    {done&&<ul>{rows.map(row=>{
      const input=files.find(ref=>ref.id===row.input)!,summary=(row.summary??{}) as Record<string,JsonValue>,removed=summary.removed as Record<string,JsonValue>|undefined;
      return <li key={row.input}>
        {row.error?<p role="alert">{u.batchFailed!.replace('{name}',input.name).replace('{error}',c.errorMessages[row.error]??u.downloadFailed!)}</p>:<>
          {mode==='compress'&&<><p className="result-saving">{summary.smaller&&Number(summary.before)>0&&Number(summary.after)<Number(summary.before)&&<strong className="tool-headline">{u.smallerBy!.replace('{percent}',formatNumber(Math.round((1-Number(summary.after)/Number(summary.before))*100),host.locale))}</strong>}{u.sizeBeforeAfter!.replace('{name}',input.name).replace('{before}',formatFileSize(Number(summary.before),host.locale)).replace('{after}',formatFileSize(Number(summary.after),host.locale))}</p><p>{summary.smaller?u.smallerReady:u.nothingSmaller}</p></>}
          {mode==='clean'&&removed&&<><p>{u.removalList}</p><ul>{Object.entries(removed).map(([key,value])=><li key={key}>{u[key]}{': '}{Array.isArray(value)?value.length?value.join(', '):'0':String(value)}</li>)}</ul></>}
          {batch&&row.outputs.map(id=>{const ref=outputs.find(ref=>ref.id===id);return ref&&<button className="secondary" key={id} onClick={()=>void download(ref)}>{u.batchDownload!.replace('{name}',ref.name)}</button>;})}
        </>}
      </li>;
    })}</ul>}
    <div className="tool-controls">
      {operations.length>1&&<label>{l.mode}<select aria-label={l.mode} value={mode} disabled={busy} onChange={e=>onModeChange(e.target.value,params,mode==='unlock'&&done&&successful.length===files.length?pdfOutputs:files)}>{operations.map(op=><option value={op} key={op}>{l[op]}</option>)}</select></label>}
      {mode==='text'&&select('textFormat',['plain','md'],'plain')}
      {['protect','unlock'].includes(mode)&&<label>{l.password}<input aria-label={l.password} type="password" autoComplete="off" spellCheck={false} value={password} disabled={busy} onChange={e=>{invalidate();setPassword(e.target.value);}}/></label>}
      {mode==='numbers'&&<>{select('position',['top-left','top-centre','top-right','bottom-left','bottom-centre','bottom-right'],'bottom-centre')}{number('startNumber',1,0,999999)}{number('firstPage',1,1,2000)}{select('numberFormat',['number','fraction','page-label'],'number')}{number('fontSize',12,6,144)}</>}
      {mode==='watermark'&&<><label>{l.watermarkText}<input aria-label={l.watermarkText} maxLength={200} value={String(params.watermarkText??'DRAFT')} disabled={busy} onChange={e=>change('watermarkText',e.target.value)}/></label>{select('watermarkStyle',['diagonal','centred'],'diagonal')}{number('opacity',0.25,0.05,1,0.05)}{number('watermarkSize',48,6,144)}</>}
      {(mode==='watermark'||mode==='sign')&&<label>{l.ranges}<input aria-label={l.ranges} value={ranges} placeholder={u.rangesAll} disabled={busy} onChange={e=>change('ranges',e.target.value)}/></label>}
      {mode==='clean'&&<label><input type="checkbox" checked={params.removeComments===true} disabled={busy} onChange={e=>change('removeComments',e.target.checked)}/>{l.removeComments}</label>}
      {mode==='compress'&&select('compression',['light','balanced','strong'],'balanced')}

    </div>
    <Guide ui={u} action={mode==='text'&&params.textFormat==='md'?'markdown':mode} done={done}/>
    {batch&&<p className="step-help">{u.batchNotice}</p>}
    {mode==='sign'&&!done&&<div className="step-guide">
      <p className="step-help">{u.signatureNotice}</p>{select('signatureKind',['draw','type','upload'],'draw')}
      {kind==='draw'&&<><SignaturePad value={strokes} label={u.signatureCanvas!} onChange={updateStrokes} disabled={busy}/><button className="secondary" disabled={busy} onClick={()=>updateStrokes('')}>{u.clearSignature}</button><label><input type="checkbox" checked={keepDrawing} disabled={busy} onChange={e=>{change('keepDrawing',e.target.checked);setKeepDrawing(e.target.checked);sessionDrawing=e.target.checked?strokes:'';}}/>{u.keepSignature}</label></>}
      {kind==='type'&&<label>{l.signatureText}<input aria-label={l.signatureText} value={typed} maxLength={100} disabled={busy} onChange={e=>{invalidate();setTyped(e.target.value);}}/></label>}
      {kind==='upload'&&<label>{u.signaturePicture}<input aria-label={u.signaturePicture} type="file" accept="image/png,image/jpeg,.png,.jpg,.jpeg" disabled={busy} onChange={e=>void choosePicture(e.target.files?.[0])}/><span className="step-help">{u.signatureUploadHelp}</span></label>}
      {number('signatureWidth',0.3,0.05,0.8,0.01)}{number('signatureX',0.1,0,1,0.01)}{number('signatureY',0.75,0,1,0.01)}
      {signatureBusy&&<p role="status">{u.previewPending}</p>}{signatureError&&<p role="alert">{signatureError}</p>}
    </div>}
    {hasPreview&&!done&&<div className="step-guide">
      <p className="step-help">{u.previewLive}</p>
      {preview&&<div ref={previewRoot} style={{position:'relative',width:'fit-content',maxWidth:'100%',lineHeight:0}}>
        <img src={preview} alt={u.previewLive} style={{display:'block',maxWidth:'100%',maxHeight:640}}/>
        {mode==='sign'&&signature&&<img src={`data:image/png;base64,${signature.png}`} alt={u.signatureMove} role="img" tabIndex={0} aria-describedby="signature-move-help" draggable={false} style={{position:'absolute',left:`${x*100}%`,top:`${y*100}%`,width:`${signatureFraction*100}%`,height:`${signatureHeight*100}%`,touchAction:'none',cursor:'move',outline:'1px dashed var(--ink-soft)'}}
          onPointerDown={e=>{if(busy)return;const rect=previewRoot.current!.getBoundingClientRect();drag.current={id:e.pointerId,offsetX:(e.clientX-rect.left)/rect.width-x,offsetY:(e.clientY-rect.top)/rect.height-y};e.currentTarget.setPointerCapture(e.pointerId);}} onPointerMove={pointerMove} onPointerUp={()=>{drag.current=undefined;}} onPointerCancel={()=>{drag.current=undefined;}} onKeyDown={e=>{
            if(!['ArrowLeft','ArrowRight','ArrowUp','ArrowDown'].includes(e.key)||busy)return;e.preventDefault();const delta=e.shiftKey?0.05:0.01;invalidate();setParams(current=>({...current,signatureX:Math.max(0,Math.min(1-signatureFraction,x+(e.key==='ArrowLeft'?-delta:e.key==='ArrowRight'?delta:0))),signatureY:Math.max(0,Math.min(1-signatureHeight,y+(e.key==='ArrowUp'?-delta:e.key==='ArrowDown'?delta:0)))}));
          }}/>}</div>}
      {mode==='sign'&&<p id="signature-move-help" className="step-help">{u.signatureMoveHelp}</p>}
      {previewBusy&&<p role="status">{u.previewPending}</p>}{previewError&&<><p role="alert">{previewError}</p><button className="secondary" onClick={()=>setPreviewAttempt(n=>n+1)}>{u.previewRetry}</button></>}
    </div>}
    {busy&&<p role="status">{progress}</p>}{error&&<p role="alert">{error}</p>}
    {locked&&mode!=='unlock'&&<button className="secondary" disabled={busy} onClick={onUnlockFirst}>{u.unlockFirst}</button>}
    {mode==='clean'&&<p className="step-help">{u.cleanNotice}</p>}
    {done&&mode==='unlock'&&onUnlocked&&successful.length===files.length&&pdfOutputs.length>0&&<><p className="step-help">{u.unlockedHelp}</p><button className="secondary" onClick={()=>onUnlocked(pdfOutputs)}>{u.unlockContinue}</button></>}
    </div>
    <div className="tool-side-foot">
    <Outcome text={batch&&mode==='text'?u.batchTextOutcome!:batch?u.batchOutcome!.replace('{n}',formatNumber(done?successful.length:files.length,host.locale)):u[`outcomePlain.${mode}`]!}/>
      <button className="pdf-primary primary" disabled={busy||!done&&!valid||done&&batch&&!archive} onClick={()=>void(done?download(batch?outputs.find(ref=>ref.id===archive):outputs[0]):run())}>{primary}</button>
      <PrivacyLine text={u.privacyLine!}/>
    </div></div>
  </section>;
}
