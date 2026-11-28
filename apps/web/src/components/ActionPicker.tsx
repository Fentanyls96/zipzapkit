import { useEffect, useRef, useState } from 'react';
import type { ActionSpec } from '@repo/core/contract';
import { useCopy } from '../locale-copy';
import { phoneQuery } from '../breakpoints';
export interface ActionChoice { toolId: string; action: ActionSpec; label: string; hint?: string | undefined }
/** An action that cannot take the current files; its card says why. */
export interface UnavailableChoice { key: string; label: string; reason: string }
/** Native buttons retain Tab/Enter/Space; arrows and Home/End move within the list. */
export default function ActionPicker({ choices, unavailable = [], onPick }: { choices: ActionChoice[]; unavailable?: UnavailableChoice[]; onPick: (choice: ActionChoice) => void }) {
  const {messages:m} = useCopy();
  const [expanded, setExpanded] = useState(false);
  const [limit,setLimit]=useState(6);
  useEffect(()=>{
    if(typeof window.matchMedia!=='function')return;
    const media=window.matchMedia(phoneQuery),update=()=>setLimit(media.matches?4:6);
    update();media.addEventListener('change',update);return()=>media.removeEventListener('change',update);
  },[]);
  const root = useRef<HTMLDivElement>(null);
  useEffect(()=>{root.current?.querySelector<HTMLButtonElement>('button:not(:disabled)')?.focus();},[]);
  const visible = expanded ? choices : choices.slice(0, limit);
  const blocked = expanded ? unavailable : unavailable.slice(0, Math.max(0, limit - visible.length));
  const hidden = choices.length + unavailable.length - visible.length - blocked.length;
  return <div className="action-picker" data-action-picker ref={root} role="group" aria-label={m.actionChoice} onKeyDown={event => {
    if (!['ArrowDown','ArrowUp','ArrowLeft','ArrowRight','Home','End'].includes(event.key)) return;
    const buttons = [...root.current!.querySelectorAll<HTMLButtonElement>('button:not(:disabled)')];
    const index = buttons.indexOf(document.activeElement as HTMLButtonElement);
    const backwards = event.key === 'ArrowUp' || event.key === 'ArrowLeft';
    const next = event.key === 'Home' ? 0 : event.key === 'End' ? buttons.length-1 : (index + (backwards ? -1 : 1) + buttons.length) % buttons.length;
    event.preventDefault(); buttons[next]?.focus();
  }}>
    {visible.map(choice => <button type="button" className="secondary action-card" key={`${choice.toolId}:${choice.action.id}`} aria-label={choice.label} aria-description={choice.hint} onClick={() => onPick(choice)}><span className="action-name">{choice.label}</span>{choice.hint && <span className="action-hint">{choice.hint}</span>}</button>)}
    {blocked.map(item => <button type="button" className="secondary action-card" key={item.key} disabled aria-label={item.label} aria-description={item.reason}><span className="action-name">{item.label}</span><span className="action-hint">{item.reason}</span></button>)}
    {!expanded && hidden > 0 && <button type="button" className="text-button" aria-expanded={false} onClick={() => { setExpanded(true); requestAnimationFrame(() => root.current?.querySelectorAll<HTMLButtonElement>('button:not(:disabled)')[visible.length]?.focus()); }}>{m.more}</button>}
  </div>;
}
