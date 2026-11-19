import { useEffect, useEffectEvent, useRef, useState, type ComponentType } from 'react';
import { resolveContent, type RouteGroup } from '@repo/core';
import type { ActionSpec, ArtifactRef, IntakeSource, ToolManifest } from '@repo/core/contract';
import { importWorkspaceFile, workspaceFiles, type WorkspaceFiles } from '../workspace-files';
import { CopyContext, useCopy, type ShellCopy } from '../locale-copy';
import {localePath} from '../locale-path';
import { homeTool, type HomeTool } from '../home-tools';
import type HomeWorkspace from './HomeWorkspace';
import { bubbleText } from './BoxScene';
import FileBox, { usePageDrop } from './FileBox';
import { type ActionChoice } from './ActionPicker';
import SelectionChoice, { detectSelection, selectionMatch, type LocalSelection, type LocalFile } from './SelectionChoice';
import {syncLanguageLinks} from '../navigation';
import { site } from '../site.config';

type Active = { action?: ActionSpec; files?:LocalFile[]; params?: Record<string, import('@repo/core/contract').JsonValue>; manifest: ToolManifest; refs: ArtifactRef[]; Island: ComponentType<Parameters<typeof HomeWorkspace>[0]>; source: IntakeSource };
function HomeIntake({ manifests }: { manifests: (ToolManifest | HomeTool)[] }) {
  const {messages:m,locale} = useCopy();
  const [phase,setPhase]=useState<'idle'|'checking'|'choice'|'opening'>('idle');
  const [selection,setSelection]=useState<LocalSelection>();
  const tools=manifests.map(tool=>'content' in tool?homeTool(tool,locale):tool);
  const match=selection?selectionMatch(selection,tools):undefined;
  const [active,setActive]=useState<Active>(),[error,setError]=useState(''),[dragging,setDragging]=useState(false),[dragNote,setDragNote]=useState('');
  const generation=useRef(0),busy=useRef(false),owned=useRef<{ refs: ArtifactRef[]; files: WorkspaceFiles }>(undefined),input=useRef<HTMLInputElement>(null);
  const source=useRef<IntakeSource>('drop');
  function clear() {
    generation.current++;busy.current=false;setActive(undefined);setSelection(undefined);setError('');setPhase('idle');
    const session=owned.current;owned.current=undefined;if(session)for(const ref of session.refs)void session.files.remove(ref.id);
    if(input.current)input.current.value='';
  }
  useEffect(()=>{
    const pop=(event:PopStateEvent)=>{
      clear();
      const manifest=manifests.find(item=>item.id===event.state?.localTool);
      if(manifest){const token=generation.current;setPhase('opening');void import('./HomeWorkspace').then(async module=>{const selected='content' in manifest ? manifest : await module.manifestFor(manifest.id,locale);if(token===generation.current)setActive({manifest:selected,refs:[],Island:module.default,source:'drop'});}).catch(()=>{if(token===generation.current){setPhase('idle');setError(m.failedLoad);}});}
    };
    const restored=(event:PageTransitionEvent)=>{if(event.persisted)clear();};
    window.addEventListener('popstate',pop);window.addEventListener('pageshow',restored);
    return ()=>{window.removeEventListener('popstate',pop);window.removeEventListener('pageshow',restored);generation.current++;const session=owned.current;if(session)for(const ref of session.refs)void session.files.remove(ref.id);};
  },[]);
  useEffect(()=>{if(phase==='choice'){const target=input.current?.closest('section')?.querySelector<HTMLButtonElement>('.action-picker button');if(target)target.focus();else input.current?.closest('section')?.querySelector<HTMLElement>('.step-question')?.focus();}},[phase]);
  // Document listeners must read the committed selection even before passive effects rerun.
  const onPaste=useEffectEvent((event:ClipboardEvent)=>{
    if(!active && event.clipboardData?.files.length) {event.preventDefault();void intake([...event.clipboardData.files],'paste');}
  });
  useEffect(()=>{
    const paste=(event:ClipboardEvent)=>onPaste(event);
    document.addEventListener('paste',paste);
    return ()=>document.removeEventListener('paste',paste);
  },[]);
  useEffect(()=>{
    if(!active)return;
    syncLanguageLinks();
    const title=document.title,description=document.querySelector('meta[name="description"]'),oldDescription=description?.getAttribute('content');
    const content=resolveContent(active.manifest,locale);
    const canonical=document.querySelector('link[rel="canonical"]'),oldCanonical=canonical?.getAttribute('href');
    document.title=`${content.title} · ${site.name}`;description?.setAttribute('content',content.description);
    if(oldCanonical)canonical?.setAttribute('href',new URL(localePath(locale, `/${active.manifest.id}/`),oldCanonical).href);
    const heading=document.querySelector<HTMLElement>('.home-workspace h1');heading?.setAttribute('tabindex','-1');heading?.focus();
    return ()=>{document.title=title;if(oldDescription)description?.setAttribute('content',oldDescription);if(oldCanonical)canonical?.setAttribute('href',oldCanonical);syncLanguageLinks();};
  },[active]);
  async function open(group:RouteGroup<File>,token=generation.current,choice?:ActionChoice) {
    const manifest=manifests.find(item=>item.id===group.toolId)!;
    if(group.files.length>manifest.accepts.maxFiles || group.files.some(({file})=>file.size>manifest.accepts.maxBytes)) {setError(m.homeLimit);setPhase('choice');busy.current=false;return;}
    busy.current=true;setPhase('opening');setError('');
    const refs:ArtifactRef[]=[],files=workspaceFiles(manifest.id);
    try {
      // Load code only after routing, and keep the same authoritative session store.
      const module=await import('./HomeWorkspace');
      const selected = 'content' in manifest ? manifest : await module.manifestFor(manifest.id,locale);
      for(const {file,type} of group.files) {
        if(token!==generation.current)return;
        refs.push(await importWorkspaceFile(files, file, type, () => token !== generation.current));
      }
      if(token!==generation.current)return;
      owned.current={ refs, files };
      history.pushState({localTool:manifest.id},'',localePath(locale, `/${manifest.id}/`));
      setActive({manifest:selected,refs,files:group.files.map((item,i)=>({...item,bytes:item.file.size,ref:refs[i]!})),Island:module.default,source:source.current,...(choice ? {params:choice.action.params,action:choice.action} : {})});setSelection(undefined);
    } catch {if(token===generation.current){setError(m.failedLoad);setPhase('choice');}}
    finally {if(token!==generation.current || owned.current?.refs !== refs)for(const ref of refs)await files.remove(ref.id);if(token===generation.current)busy.current=false;}
  }
  async function intake(files:File[],from:IntakeSource) {
    if(busy.current||active)return;busy.current=true;const token=++generation.current;source.current=from;
    setPhase('checking');setError('');
    try {
      if(!files.length){setError(m.homeEmpty);setPhase(selection?'choice':'idle');return;}
      const detected=await detectSelection(files,selection?.files);
      if(token!==generation.current)return;
      const next:LocalSelection={files:detected,source:from,active:'all'},match=selectionMatch(next,tools);
      setSelection(next);
      if(match.groups.length===1 && !match.skipped.length && match.all.offered.length===1 && !selection) {
        const choice=match.all.offered[0]!,tool=tools.find(tool=>tool.id===choice.toolId)!;
        await open({toolId:choice.toolId,files:match.all.files},token,{...choice,label:tool.actionLabels[choice.action.id]!});
      } else setPhase('choice');
    } catch {if(token===generation.current){setError(m.homeReadError);setPhase(selection?'choice':'idle');}}
    finally{if(token===generation.current)busy.current=false;}
  }
  const over=(value:boolean,summary?:string)=>{setDragging(value);setDragNote(value?summary??'':'');};
  usePageDrop(!active, files => { void intake(files,'drop'); }, over);
  if(active) return <active.Island manifest={active.manifest} initialInputs={active.refs} initialSource={active.source} initialSelection={active.files} presetParams={active.params ?? {}} {...(active.action ? { initialAction: active.action } : {})} onBack={()=>{history.replaceState(null,'',localePath(locale,'/'));clear();}} />;
  const kitState = error || (phase==='choice' && !match?.all.files.length) ? 'error' : phase==='checking'||phase==='opening' ? 'working' : dragging ? 'over' : 'idle';
  return <div className="tool-island home-intake" data-testid="home-dropzone" data-state={kitState}>
    <p className="sr-only" role="status" aria-live="polite" aria-atomic="true">{phase==='choice' ? match?.all.files.length ? m.actionChoice : m.homeUnsupported : bubbleText(kitState, undefined, m)}</p>
    <FileBox state={kitState} idle={m.dropTitle} many hint={phase==='choice' ? undefined : dragging && dragNote ? dragNote : m.homeHint} bubble={phase==='choice' ? '' : undefined} label={phase==='choice' && selection ? <SelectionChoice selection={selection} tools={tools} onClear={clear} onAdd={()=>input.current?.click()} onGroup={id=>setSelection({...selection,active:id})} onPick={(choice,files)=>{if(!busy.current)void open({toolId:choice.toolId,files},generation.current,choice);}}/> : undefined} chips={m.homeFormats} disabled={phase==='checking'||phase==='opening'} inputRef={input} multiple onFiles={(files,from)=>void intake(files,from)} onOver={over} />
    <p className="sr-only" role="status">{phase==='checking'?m.homeChecking:phase==='opening'?m.homeOpening:dragging?m.bubbles.over:m.ready}</p>
    
    {error&&<p role="alert">{error}</p>}
  </div>;
}

export default function HomeDropzone(props: Parameters<typeof HomeIntake>[0] & {locale?:import('@repo/core/contract').Locale; copy?:ShellCopy}) {
  const inherited=useCopy(), locale=props.locale ?? inherited.locale;
  return <CopyContext.Provider value={{...inherited,...props.copy,locale,tools:props.manifests.map(tool=>'content' in tool?homeTool(tool,locale):tool)}}><HomeIntake {...props}/></CopyContext.Provider>;
}
