import { formatNumber } from '@repo/core';
import { useEffect, useId, useRef, type ReactNode } from 'react';
import type { ArtifactRef, WorkspaceHost } from '@repo/core/contract';
import { fileBadge, formatCount, formatFileSize, resolveContent } from '@repo/core';
import { Thumbnail } from './Thumbnail';

/** Native radios retain tab, arrow and space behaviour without a custom focus model.
 * `cards` shows option cards even when the names need no sentence (a compact row); `unavailable` disables single values. */
export function OptionField({name,values,value,labels,ui,disabled,onChange,cards=false,unavailable=[]}:{name:string;values:string[];value:string;labels:Record<string,string>;ui:Record<string,string>;disabled:boolean;onChange:(value:string)=>void;cards?:boolean;unavailable?:string[]}) {
  const id=useId();
  const described=values.every(option=>ui[`optionHelp.${name}.${option}`]);
  if(!described&&!cards)return <label>{labels[name]}<select aria-label={labels[name]} value={value} disabled={disabled} onChange={event=>onChange(event.target.value)}>{values.map(option=><option key={option} value={option}>{labels[option]}</option>)}</select></label>;
  return <fieldset className={described?'tool-options':'tool-options tool-options-compact'} disabled={disabled}><legend>{labels[name]}</legend>{values.map(option=><label className="tool-option" key={option}>
    <input type="radio" name={`${id}-${name}`} value={option} checked={value===option} disabled={unavailable.includes(option)} aria-labelledby={`${id}-${option}-label`} {...(described?{'aria-describedby':`${id}-${option}-help`}:{})} onChange={()=>onChange(option)}/>
    <span><strong id={`${id}-${option}-label`}>{ui[`optionLabel.${name}.${option}`]??labels[option]}</strong>{described&&<span id={`${id}-${option}-help`}>{ui[`optionHelp.${name}.${option}`]}</span>}</span>
  </label>)}</fieldset>;
}

/** An on/off choice as an option card with a check mark; the sentence says what it does. */
export function CheckOption({label,help,checked,disabled=false,onChange}:{label:string;help?:string|undefined;checked:boolean;disabled?:boolean;onChange:(checked:boolean)=>void}) {
  const id=useId();
  return <label className="tool-option tool-check">
    <input type="checkbox" checked={checked} disabled={disabled} aria-labelledby={`${id}-label`} {...(help?{'aria-describedby':`${id}-help`}:{})} onChange={event=>onChange(event.target.checked)}/>
    <span><strong id={`${id}-label`}>{label}</strong>{help&&<span id={`${id}-help`}>{help}</span>}</span>
  </label>;
}

export function Picture({host,file}:{host:WorkspaceHost;file:ArtifactRef}) {
  const image=useRef<HTMLImageElement>(null);
  useEffect(()=>{
    let ended=false,url:string|undefined;const node=image.current;
    void host.files.read(file).then(bytes=>{
      if(ended||!node)return;
      url=URL.createObjectURL(new Blob([new Uint8Array(bytes)],{type:file.type}));node.src=url;
    }).catch(()=>{});
    return()=>{ended=true;node?.removeAttribute('src');if(url)URL.revokeObjectURL(url);};
  },[host.files,file.id]);
  return <div className="tool-thumb"><img ref={image} alt={file.name}/></div>;
}

export function FileCards({host,files,pageCounts={},queue,active,busy,reorder=false,onMove,onRemove,onSort,onAdd,mode}:{host:WorkspaceHost;files:ArtifactRef[];pageCounts?:Record<string,number>;queue:{current:Promise<unknown>};active:boolean;busy:boolean;reorder?:boolean;onMove?:(from:number,to:number)=>void;onRemove:(index:number)=>void;onSort?:()=>void;onAdd?:()=>void;mode:string}) {
  const u=resolveContent(host.manifest,host.locale).ui;
  const action=host.manifest.actions.find(action=>action.operation===mode);
  const canAdd=onAdd&&action&&action.maxFiles>files.length;
  return <>
    <ol className="tool-file-cards pdf-files" aria-label={u.files}>{files.map((file,index)=>{
      const badge=fileBadge(file.name,u.fileBadgeOther!),pages=pageCounts[file.id];
      return <li className="tool-file-card" key={file.id} draggable={reorder&&!busy} tabIndex={reorder?0:undefined}
        onDragStart={event=>event.dataTransfer.setData('application/x-pdf-file',String(index))}
        onDragOver={event=>{if(reorder)event.preventDefault();}}
        onDrop={event=>{event.preventDefault();const from=event.dataTransfer.getData('application/x-pdf-file');if(reorder&&!busy&&/^\d+$/.test(from)&&Number(from)<files.length)onMove?.(Number(from),index);}}
        onKeyDown={event=>{if(reorder&&!busy&&event.altKey&&['ArrowUp','ArrowDown'].includes(event.key)){event.preventDefault();onMove?.(index,index+(event.key==='ArrowUp'?-1:1));}}}>
        {reorder&&<span className="tool-num">{formatNumber(index+1,host.locale)}</span>}
        <button className="tool-remove secondary" aria-label={u.removeFile!.replace('{name}',file.name)} disabled={busy} onClick={()=>onRemove(index)}>{u.removeSymbol}</button>
        {file.type==='application/pdf'?<Thumbnail host={host} page={{key:index,page:1,rotation:0,originalRotation:0}} queue={queue} active={active} input={file} compact/>:['image/png','image/jpeg'].includes(file.type)?<Picture host={host} file={file}/>:<div className="tool-thumb"><span className={`type-badge type-${badge.kind}`} aria-hidden="true">{badge.label}</span></div>}
        <p className="tool-file-name pdf-file-name" title={file.name}>{file.name}</p>
        <p className="tool-file-meta">{file.type==='application/pdf'&&pages!==undefined?`${formatCount(u,'pageCount',pages, undefined, host.locale)} · `:''}{formatFileSize(file.bytes,host.locale)}</p>
        {reorder&&<div className="tool-file-moves"><button className="secondary" disabled={busy||index===0} onClick={()=>onMove?.(index,index-1)}>{u.moveBefore}</button><button className="secondary" disabled={busy||index===files.length-1} onClick={()=>onMove?.(index,index+1)}>{u.moveAfter}</button></div>}
      </li>;
    })}{canAdd&&<li className="tool-add-cell"><button className="tool-file-add secondary" disabled={busy} onClick={onAdd}><span aria-hidden="true">+</span>{u.addFiles}</button></li>}</ol>
    {reorder&&<button className="text-button tool-sort" disabled={busy} onClick={onSort}>{u.sortByName}</button>}
  </>;
}

export function PrivacyLine({text}:{text:string}) {
  return <p className="tool-lock"><svg viewBox="0 0 16 18" aria-hidden="true" focusable="false"><rect x="1" y="7" width="14" height="10" rx="2.5"/><path d="M4.5 7V5a3.5 3.5 0 0 1 7 0v2"/></svg>{text}</p>;
}

/** The single file of a one-file workspace: type badge, name, meta line, and a way to choose another file. */
export function FileStrip({name,other,meta,changeLabel,onChange,className}:{name:string;other:string;meta?:ReactNode;changeLabel:string;onChange:()=>void;className?:string}) {
  const badge=fileBadge(name,other);
  return <div className={className?`file-strip tool-strip ${className}`:'file-strip tool-strip'}>
    <span className={`type-badge type-${badge.kind}`} aria-hidden="true">{badge.label}</span>
    <span className="file-name" title={name}>{name}</span>
    {meta!==undefined&&meta!==''&&<span className="file-meta">{meta}</span>}
    <button type="button" className="file-clear" onClick={onChange}>{changeLabel}</button>
  </div>;
}

/** The panel foot, always in the same place: what you will get, the one primary button, the lock line. */
export function Foot({outcome,children,lock}:{outcome:ReactNode;children:ReactNode;lock:ReactNode}) {
  return <div className="tool-side-foot">{outcome}{children}{lock}</div>;
}

export interface BadgeCard { id:string; name:string; meta:ReactNode[]; extra?:ReactNode; label?:string }
/** One card per file for files without a picture: the type badge, name, meta lines, remove control; the last cell adds files. */
export function BadgeCards({items,other,busy,onRemove,removeLabel,removeSymbol,onAdd,addLabel,order,label}:{
  items:BadgeCard[];other:string;busy:boolean;onRemove?:((index:number)=>void)|undefined;removeLabel?:string|undefined;removeSymbol?:string|undefined;
  onAdd?:(()=>void)|undefined;addLabel?:string|undefined;order?:{onMove:(from:number,to:number)=>void;earlier:string;later:string;locale:string}|undefined;label?:string|undefined;
}) {
  return <ol className="tool-file-cards" aria-label={label}>{items.map((item,index)=>{
    const badge=fileBadge(item.name,other);
    return <li className="tool-file-card" key={item.id}>
      {order&&<span className="tool-num">{formatNumber(index+1,order.locale)}</span>}
      {onRemove&&<button type="button" className="tool-remove secondary" aria-label={removeLabel?.replace('{name}',item.name)} disabled={busy} onClick={()=>onRemove(index)}><span aria-hidden="true">{removeSymbol}</span></button>}
      <div className="tool-thumb" aria-hidden="true"><span className={`type-badge type-${badge.kind}`}>{badge.label}</span></div>
      <p className="tool-file-name" title={item.name}>{item.name}</p>
      {item.meta.map((line,key)=><p className="tool-file-meta" key={key}>{line}</p>)}
      {order&&<div className="tool-file-moves">
        <button type="button" className="secondary" disabled={busy||index===0} onClick={()=>order.onMove(index,index-1)}>{order.earlier}</button>
        <button type="button" className="secondary" disabled={busy||index===items.length-1} onClick={()=>order.onMove(index,index+1)}>{order.later}</button>
      </div>}
      {item.extra}
    </li>;
  })}{onAdd&&<li className="tool-add-cell"><button type="button" className="tool-file-add secondary" disabled={busy} onClick={onAdd}><span aria-hidden="true">+</span>{addLabel}</button></li>}</ol>;
}
