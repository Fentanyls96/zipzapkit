import { useEffect, useRef, useState } from 'react';
import type { ActionSpec } from '@repo/core/contract';
import { useCopy } from '../locale-copy';
import { phoneQuery } from '../breakpoints';
export interface ActionChoice { toolId: string; action: ActionSpec; label: string; hint?: string | undefined }
/** Native buttons retain Tab/Enter/Space; arrows and Home/End move within the list. */
export default function ActionPicker({ choices, onPick }: { choices: ActionChoice[]; onPick: (choice: ActionChoice) => void }) {
  const {messages:m} = useCopy();
  const [expanded, setExpanded] = useState(false);
  const [limit,setLimit]=useState(6);
  useEffect(()=>{
    if(typeof window.matchMedia!=='function')return;
    const media=window.matchMedia(phoneQuery),update=()=>setLimit(media.matches?4:6);
    update();media.addEventListener('change',update);return()=>media.removeEventListener('change',update);
  },[]);
  const root = useRef<HTMLDivElement>(null);
  useEffect(()=>{root.current?.querySelector('button')?.focus();},[]);
  const visible = expanded ? choices : choices.slice(0, limit);
  return <div className="action-picker" data-action-picker ref={root} role="group" aria-label={m.actionChoice} onKeyDown={event => {
    if (!['ArrowDown','ArrowUp','ArrowLeft','ArrowRight','Home','End'].includes(event.key)) return;
    const buttons = [...root.current!.querySelectorAll('button')];
    const index = buttons.indexOf(document.activeElement as HTMLButtonElement);
    const backwards = event.key === 'ArrowUp' || event.key === 'ArrowLeft';
    const next = event.key === 'Home' ? 0 : event.key === 'End' ? buttons.length-1 : (index + (backwards ? -1 : 1) + buttons.length) % buttons.length;
    event.preventDefault(); buttons[next]?.focus();
  }}>
    {visible.map(choice => <button type="button" className="secondary action-card" key={`${choice.toolId}:${choice.action.id}`} aria-label={choice.label} aria-description={choice.hint} onClick={() => onPick(choice)}><span className="action-name">{choice.label}</span>{choice.hint && <span className="action-hint">{choice.hint}</span>}</button>)}
    {!expanded && choices.length > limit && <button type="button" className="text-button" aria-expanded={false} onClick={() => { setExpanded(true); requestAnimationFrame(() => root.current?.querySelectorAll('button')[limit]?.focus()); }}>{m.more}</button>}
  </div>;
}
