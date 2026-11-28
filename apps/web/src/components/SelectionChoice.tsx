import { formatNumber } from '@repo/core';
import {useEffect,useRef} from 'react';
import { addSelection, detectFileType, formatCount, formatFileSize, matchSelection, type RoutingManifest, type SelectionKind } from '@repo/core';
import type { ArtifactRef, IntakeSource } from '@repo/core/contract';
import { useCopy, stringMessages } from '../locale-copy';
import FileStrip from './FileStrip';
import ActionPicker, {type ActionChoice, type UnavailableChoice} from './ActionPicker';
import type { HomeTool } from '../home-tools';

export function SkippedSelection({names}:{names:string[]}) {
  const {messages:m, locale} = useCopy();
  const countMessages = stringMessages(m);return names.length?<p className="selection-skipped">{formatCount(countMessages,'selectionSkipped',names.length,{names:names.join(', ')}, locale)}</p>:null;}
export interface LocalFile { file: File; type: string; bytes: number; ref?: ArtifactRef }
export interface LocalSelection { files: LocalFile[]; source: IntakeSource; active: SelectionKind | 'all' }
export async function detectSelection(incoming: File[], previous: LocalFile[] = []): Promise<LocalFile[]> {
  const unique=addSelection(previous.map(item=>item.file),incoming),result=[...previous];
  for(const file of unique.slice(previous.length))result.push({file,type:detectFileType(new Uint8Array(await file.slice(0,512).arrayBuffer()),file.name,file.type),bytes:file.size});
  return result;
}
export function selectionMatch(selection:LocalSelection,manifests:readonly RoutingManifest[]) {
  const matches=matchSelection(selection.files,manifests);
  return { ...matches, current:matches.groups.find(group=>group.id===selection.active) ?? matches.all };
}
export function SelectionGroups({selection,manifests,onGroup}:{selection:LocalSelection;manifests:readonly RoutingManifest[];onGroup:(id:SelectionKind|'all')=>void}) {
  const {messages:m, locale} = useCopy();
  const countMessages = stringMessages(m);
  const match=selectionMatch(selection,manifests);
  return match.groups.length>1 ? <div className="selection-groups" role="group" aria-label={m.selectionGroups}>
    <button type="button" className="selection-group secondary" aria-pressed={match.current.id==='all'} onClick={()=>onGroup('all')}>{formatCount(countMessages,'selectionAll',match.all.files.length, undefined, locale)}</button>
    {match.groups.map(group=><button type="button" className="selection-group secondary" key={group.id} aria-pressed={match.current.id===group.id} onClick={()=>onGroup(group.id)}><span className={`type-badge type-${group.id==='images'?'image':group.id==='tables'?'sheet':group.id==='archives'?'zip':group.id==='text'?'doc':group.id}`} aria-hidden="true">{m.selectionBadges[group.id]}</span>{formatCount(m.selectionLabels,group.id,group.files.length, undefined, locale)}</button>)}
  </div>:null;
}
export default function SelectionChoice({selection,tools,own,onGroup,onPick,onClear,onAdd}:{selection:LocalSelection;tools:HomeTool[];own?:string|undefined;onGroup:(id:SelectionKind|'all')=>void;onPick:(choice:ActionChoice,files:LocalFile[])=>void;onClear:()=>void;onAdd:()=>void}) {
  const {messages:m, locale} = useCopy();
  // A kit page offers its own actions first; other tools follow in rank order.
  const first=<T extends {toolId:string}>(items:T[])=>own?[...items.filter(item=>item.toolId===own),...items.filter(item=>item.toolId!==own)]:items;
  const match=selectionMatch(selection,tools),choices=first(match.current.offered).map(choice=>{const tool=tools.find(tool=>tool.id===choice.toolId)!;return {...choice,label:tool.actionLabels[choice.action.id]!,hint:tool.actionHints[choice.action.id]};});
  const question=useRef<HTMLHeadingElement>(null);
  useEffect(()=>{if(!choices.length)question.current?.focus();},[selection]);
  // An action that cannot take these files is shown on its own card, disabled, with the reason.
  const unavailable:UnavailableChoice[]=first(match.current.unavailable.filter(item=>item.reasons.every(reason=>reason.code!=='type') && item.reasons.some(reason=>reason.code==='maxFiles'||reason.code==='maxBytes'))).map(item=>({key:`${item.toolId}:${item.action.id}`,label:tools.find(tool=>tool.id===item.toolId)!.actionLabels[item.action.id]!,reason:item.reasons.filter(reason=>reason.code==='maxFiles'||reason.code==='maxBytes').map(reason=>!('limit' in reason)?'':reason.code==='maxFiles'?(reason.limit===1?m.selectionFileLimitOne:m.selectionFileLimit).replace('{limit}',formatNumber(reason.limit,locale)):m.selectionByteLimit.replace('{limit}',formatFileSize(reason.limit,locale)).replace('{excess}',formatFileSize(reason.excess,locale))).join(' ')}));
  return <><FileStrip files={match.current.files.map(({file})=>({name:file.name,bytes:file.size}))} onClear={onClear}/>
    <SelectionGroups selection={selection} manifests={tools} onGroup={onGroup}/>
    <h3 ref={question} tabIndex={-1} className="step-question">{match.all.files.length?m.actionChoice:m.homeUnsupported}</h3>
    <SkippedSelection names={match.skipped.map(({file})=>file.name)}/>
    <ActionPicker key={match.current.id} choices={choices} unavailable={unavailable} onPick={choice=>onPick(choice,match.current.files)}/>
    {!match.all.files.length&&<button type="button" className="secondary" onClick={onClear}>{m.homeRetry}</button>}
    <button type="button" className="text-button" onClick={onAdd}>{m.selectionAdd}</button>
  </>;
}
