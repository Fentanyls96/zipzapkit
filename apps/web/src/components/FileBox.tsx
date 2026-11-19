import { droppedFiles } from '../dropped-files';
import { useEffect, useEffectEvent, useId, type ReactNode, type RefObject } from 'react';
import type { SceneGeometry } from '../scene-geometry';
import BoxScene, { type KitState } from './BoxScene';
import { useCopy, englishCopy } from '../locale-copy';
import { selectionKind, type SelectionKind } from '@repo/core';

/** While files hover, the browser tells us how many there are and their types, not their names or contents.
 * That is enough to say "3 files · PDF, image, table" before the drop. */
export function dragSummary(data: DataTransfer | null | undefined, m = englishCopy.messages, locale = 'en'): string {
  const items = [...data?.items ?? []].filter(item => item.kind === 'file'); if (!items.length) return '';
  const kinds = [...new Set(items.map(item => selectionKind(item.type)).flatMap(kind => kind === 'other' ? [] : [m.dragKinds[kind as Exclude<SelectionKind, 'other'>]]))];
  return [(items.length === 1 ? m.file : m.files).replace('{n}', new Intl.NumberFormat(locale).format(items.length)), ...(kinds.length ? [kinds.join(', ')] : [])].join(m.dragSeparator);
}

export function usePageDrop(enabled: boolean, onFiles: (files: File[]) => void, onOver: (over: boolean, summary?: string) => void) {
  const {messages:m, locale} = useCopy();
  const filesReceived=useEffectEvent((files:File[])=>onFiles(files));
  const hoverChanged=useEffectEvent((over:boolean,summary?:string)=>onOver(over,summary));
  useEffect(() => {
    if (!enabled) return;
    const over = (event: DragEvent) => { if (!event.defaultPrevented && event.dataTransfer?.types.includes('Files')) { event.preventDefault(); hoverChanged(true, dragSummary(event.dataTransfer, m, locale)); } };
    const leave = (event: DragEvent) => { if (!event.relatedTarget) hoverChanged(false); };
    const drop = (event: DragEvent) => { if (!event.defaultPrevented && event.dataTransfer && (event.dataTransfer.files.length || [...event.dataTransfer.items ?? []].some(item=>item.webkitGetAsEntry?.()?.isDirectory))) { event.preventDefault(); hoverChanged(false); if ([...event.dataTransfer.items ?? []].some(item=>item.webkitGetAsEntry?.()?.isDirectory)) void droppedFiles(event.dataTransfer).then(filesReceived,()=>filesReceived([])); else filesReceived([...event.dataTransfer.files]); } };
    document.addEventListener('dragover', over); document.addEventListener('dragleave', leave); document.addEventListener('drop', drop);
    return () => { document.removeEventListener('dragover', over); document.removeEventListener('dragleave', leave); document.removeEventListener('drop', drop); };
  }, [enabled]);
}
export default function FileBox({ state, idle, hint, disabled, inputRef, multiple, many, accept, geometry, frozen, label, bubble, chips, onFiles, onOver, children }: {
  state: KitState; idle: string; hint?: string | undefined; disabled: boolean; inputRef: RefObject<HTMLInputElement | null>; multiple?: boolean; /** The button says "files" when this place takes several. */ many?: boolean; accept?: string | undefined; geometry?: SceneGeometry | undefined; frozen?: boolean | undefined; label?: ReactNode; bubble?: string | undefined; chips?: readonly string[] | undefined;
  onFiles: (files: File[], source: 'picker' | 'drop') => void; onOver: (over: boolean, summary?: string) => void; children?: ReactNode;
}) {
  const {messages:m, locale} = useCopy();
  const id = useId();
  const choose = () => { if (!disabled) inputRef.current?.click(); };
  return <section className="box-target" data-action-picker-slot data-testid="box-drop-target" role="region" aria-label={idle} aria-describedby={`${id}-privacy${hint ? ` ${id}-hint` : ''}`} aria-busy={disabled} aria-disabled={disabled} tabIndex={0}
    onClick={event => { if (!(event.target as Element).closest('button,input,a')) choose(); }}
    onKeyDown={event => { if (event.target === event.currentTarget && (event.key === 'Enter' || event.key === ' ')) { event.preventDefault(); choose(); } }}
    onDragOver={event => { event.preventDefault(); onOver(true, dragSummary(event.dataTransfer, m, locale)); }}
    onDragLeave={event => { if (!event.currentTarget.contains(event.relatedTarget as Node | null)) onOver(false); }}
    onDrop={event => { event.preventDefault(); onOver(false); if ([...event.dataTransfer.items ?? []].some(item=>item.webkitGetAsEntry?.()?.isDirectory)) void droppedFiles(event.dataTransfer).then(files=>onFiles(files,'drop'),()=>onFiles([],'drop')); else onFiles([...event.dataTransfer.files],'drop'); }}>
    <BoxScene state={state} idle={idle} geometry={geometry} frozen={frozen} bubble={bubble} plain={!!label}>
      {label ?? <><div className="label-actions"><button type="button" disabled={disabled} onClick={choose}>{many ? m.chooseMany : m.choose}</button>{children}</div>
      {hint && <p className="label-hint" id={`${id}-hint`}>{hint}</p>}{chips && <ul className="format-chips" aria-label={m.formats}>{chips.map(chip => <li key={chip}>{chip}</li>)}</ul>}</>}
      <input className="sr-only" tabIndex={-1} ref={inputRef} id={`${id}-file`} type="file" data-testid="file-input" aria-label={m.inputLabel} multiple={multiple} accept={accept} disabled={disabled} onKeyDown={event => { if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); event.currentTarget.click(); } }} onChange={event => onFiles([...event.target.files ?? []], 'picker')} />
    </BoxScene>
    <span id={`${id}-privacy`} className="sr-only">{m.privacyTag}</span>
  </section>;
}
