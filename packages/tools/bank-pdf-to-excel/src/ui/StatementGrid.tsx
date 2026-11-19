import {formatNumber} from '@repo/core';
import { useId, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent } from 'react';
import { decimalString, parseMoney, type StatementRow, type StatementTable } from '../engine/statement/public';

export type Field = 'date' | 'secondaryDate' | 'reference' | 'description' | 'debit' | 'credit' | 'balance';
const editable = new Set(['date','secondaryDate','reference','description','debit','credit','balance']);
const symbols = {ok:'✓',mismatch:'!',inferred:'≈',unchecked:'?'};
const rowHeight = 64;
interface Props {
  table: StatementTable; edited: ReadonlySet<string>; problemsFirst: boolean; locale?:string; ui: Record<string,string>;
  onEdit(id: string, field: Field, value: string | number | null): void;
  onAction(id: string, action: 'delete' | 'insert' | 'merge'): void;
}
export default function StatementGrid({table,edited,problemsFirst,ui,onEdit,onAction,locale='en'}: Props) {
  const errorId=useId();
  const columns = ['check','date',...table.columnRoles.includes('secondaryDate') ? ['secondaryDate'] : [],...table.columnRoles.includes('reference') ? ['reference'] : [],'description','debit','credit','balance','page','actions'];
  const lastField=columns.indexOf('balance'),actionsColumn=columns.indexOf('actions');
  // All columns, including both optional fields and row actions, fit the
  // desktop content column. Narrow screens scroll within the grid.
  const gridStyle={gridTemplateColumns:`120px 104px ${table.columnRoles.includes('secondaryDate') ? '104px ' : ''}${table.columnRoles.includes('reference') ? 'minmax(64px,.8fr) ' : ''}minmax(80px,2fr) repeat(3,minmax(64px,1fr)) 48px 146px`,minWidth:790+(table.columnRoles.includes('secondaryDate') ? 104 : 0)+(table.columnRoles.includes('reference') ? 64 : 0)};
  const resolvedEditor = useRef(false);
  const pendingFocus = useRef(false);
  const viewport = useRef<HTMLDivElement>(null);
  const [scrollTop,setScrollTop] = useState(0);
  const [focus,setFocus] = useState({id:table.rows[0]?.id ?? '',col:1});
  const [editing,setEditing] = useState<{id:string;field:Field;draft:string}>();
  const [error,setError] = useState('');
  const sections=useMemo(()=>new Map((table.sections ?? []).flatMap((section,index)=>section.rowIds.map(id=>[id,{...section,index}] as const))),[table.sections]);
  const rows = useMemo(() => problemsFirst ? table.rows.slice().sort((a,b)=>{
    // Keep accounts together when bringing their problem rows to the top.
    const group=table.sections?.some(section=>section.title) ? (sections.get(a.id)?.index ?? -1)-(sections.get(b.id)?.index ?? -1) : 0;
    return group || Number(b.check==='mismatch')-Number(a.check==='mismatch');
  }) : table.rows,[table.rows,table.sections,sections,problemsFirst]);
  const layout=useMemo(()=>{
    let height=0,previous='';
    const headings:{id:string;title:string;top:number}[]=[];
    const tops=rows.map(row=>{
      const section=sections.get(row.id);
      if(section && section.id!==previous) {
        if(section.title) {headings.push({id:section.id,title:section.title,top:height});height+=48;}
        previous=section.id;
      }
      const top=height;height+=rowHeight;return top;
    });
    return {tops,headings,height};
  },[rows,sections]);
  const firstInView=layout.tops.findIndex(top=>top+rowHeight>scrollTop-48);
  const start = Math.max(0,Math.min(Math.max(0,rows.length-16),(firstInView<0 ? rows.length : firstInView)-4));
  const visible = rows.slice(start,start+16);
  const label = (pattern:string,row:string,column='') => (ui[pattern] ?? '').replace('{row}',row).replace('{column}',column);
  const heading = (key:typeof columns[number]) => ui[key==='check' ? 'status' : key==='actions' || key==='page' ? key : `export${key[0]!.toUpperCase()+key.slice(1)}`]!;
  const value = (row:StatementRow,field:Field):string => typeof row[field]==='number' ? decimalString(row[field] as number,table.minorUnitDigits).replace('.',table.decimalConvention==='comma' ? ',' : '.') : String(row[field] ?? '');
  useLayoutEffect(()=>{
    if(editing) {const input=viewport.current?.querySelector<HTMLInputElement>('[data-cell-editor]');input?.focus();input?.select();}
  },[editing?.id,editing?.field]);
  useLayoutEffect(()=>{
    if (editing) return;
    if (pendingFocus.current || viewport.current?.contains(document.activeElement)) {
      pendingFocus.current=false;
      viewport.current?.querySelector<HTMLElement>(`[data-row-id="${focus.id}"][data-col="${focus.col}"]`)?.focus();
    }
  },[focus,editing,start]);
  function move(index:number,col:number) {
    if (!rows.length)return;
    index=Math.max(0,Math.min(rows.length-1,index));col=Math.max(0,Math.min(columns.length-1,col));
    const top=layout.tops[index]!+48,view=viewport.current;
    if(view) {
      if(top<view.scrollTop+48)view.scrollTop=top-48;
      else if(top+rowHeight>view.scrollTop+(view.clientHeight||480))view.scrollTop=top+rowHeight-(view.clientHeight||480);
      setScrollTop(view.scrollTop);
    }
    pendingFocus.current=true;setFocus({id:rows[index]!.id,col});
  }
  function begin(row:StatementRow,field:Field) {resolvedEditor.current=false;setError('');setEditing({id:row.id,field,draft:value(row,field)});}
  function commit(refocus=true):boolean {
    if(!editing || resolvedEditor.current)return true;
    let next:string|number|null=editing.draft;
    if(editing.field==='date' || editing.field==='secondaryDate') {
      next=next.trim();
      if(next && (!/^\d{4}-\d{2}-\d{2}$/.test(next) || !Number.isFinite(Date.parse(next+'T00:00:00Z')) || new Date(next+'T00:00:00Z').toISOString().slice(0,10)!==next)) {setError(ui.invalidDate!);return false;}
      next=next || null;
    } else if(editing.field!=='description' && editing.field!=='reference') {
      const money=editing.draft.trim() ? parseMoney(editing.draft,table.decimalConvention,table.minorUnitDigits) : null;
      if(editing.draft.trim() && !money) {setError(ui.invalidAmount!);return false;}
      next=money ? editing.field==='balance' ? money.value : Math.abs(money.value) : null;
    }
    resolvedEditor.current=true;pendingFocus.current=refocus;const original=table.rows.find(row=>row.id===editing.id)?.[editing.field] ?? (editing.field==='reference' || editing.field==='description' ? '' : null);if(next!==original)onEdit(editing.id,editing.field,next);setEditing(undefined);setError('');return true;
  }
  function navigate(event:KeyboardEvent<HTMLDivElement>,rowIndex:number,col:number) {
    if(event.key==='Escape' && event.target!==event.currentTarget) {event.preventDefault();event.currentTarget.focus();return;}
    if(event.target!==event.currentTarget)return;
    if(event.key==='Enter' && col===actionsColumn) {event.preventDefault();event.currentTarget.querySelector<HTMLButtonElement>('button:not(:disabled)')?.focus();return;}
    if(event.key==='Enter' && editable.has(columns[col]!)) {event.preventDefault();begin(rows[rowIndex]!,columns[col] as Field);return;}
    const step:Record<string,[number,number]>={ArrowUp:[-1,0],ArrowDown:[1,0],ArrowLeft:[0,-1],ArrowRight:[0,1],Home:[0,-col],End:[0,columns.length-1-col]};
    const delta=step[event.key];
    if(delta) {event.preventDefault();move(event.ctrlKey && event.key==='Home' ? 0 : event.ctrlKey && event.key==='End' ? rows.length-1 : rowIndex+delta[0],col+delta[1]);}
  }
  const activeId=rows.some(row=>row.id===focus.id) ? focus.id : rows[0]?.id;
  return <>
    <div className="cell-feedback" aria-live="polite">{error && <p id={errorId} role="alert" data-testid="cell-error">{error}</p>}</div>
    <div ref={viewport} className="statement-grid" role="grid" aria-label={ui.grid} aria-describedby="grid-help" aria-rowcount={rows.length+1} aria-colcount={columns.length} data-testid="statement-grid" onScroll={event=>setScrollTop(event.currentTarget.scrollTop)}>
      <div role="row" className="grid-line grid-header" style={gridStyle} aria-rowindex={1}>{columns.map((key,i)=><div role="columnheader" aria-colindex={i+1} key={key}>{heading(key)}</div>)}</div>
      <div role="rowgroup" className="grid-body" style={{height:layout.height,minWidth:gridStyle.minWidth}}>
        {layout.headings.map(heading=><div role="presentation" key={heading.id} style={{position:'absolute',top:heading.top,height:48,padding:12}}><h3 data-testid="account-title" style={{margin:0,fontSize:'1rem'}}>{heading.title}</h3></div>)}
        {visible.map((row,index)=>{const position=start+index;const original=table.rows.indexOf(row);const number=formatNumber(original+1,locale);
          return <div role="row" className="grid-line grid-data" style={{...gridStyle,top:layout.tops[position],height:rowHeight}} aria-rowindex={position+2} key={row.id} data-testid={`row-${row.id}`}>
            {columns.map((key,col)=>{const field=key as Field;const isEditing=editing?.id===row.id && editing.field===field;const marked=edited.has(`${row.id}:${key}`);
              return <div role="gridcell" aria-colindex={col+1} key={key} tabIndex={row.id===activeId && col===focus.col ? 0 : -1} className={marked ? 'edited-cell' : ''} data-testid={`cell-${row.id}-${key}`} data-row-id={row.id} data-col={col} aria-label={`${label('cellLabel',number,heading(key))}${key==='check' ? ': '+ui[`row${row.check[0]!.toUpperCase()+row.check.slice(1)}`] : editable.has(columns[col]!) ? ': '+(value(row,field)||ui.emptyCell)+(marked ? ', '+ui.edited : '') : key==='page' ? ': '+formatNumber(row.page,locale) : ''}`} onFocus={event=>{if(event.target===event.currentTarget)setFocus({id:row.id,col});}} onKeyDown={event=>navigate(event,position,col)} onDoubleClick={()=>{if(editable.has(columns[col]!))begin(row,field);}}>
                {key==='check' ? <span className={`row-status status-${row.check}`} data-testid={`status-${row.id}`}><span aria-hidden="true">{symbols[row.check]}</span> {ui[`row${row.check[0]!.toUpperCase()+row.check.slice(1)}`]}</span>
                  : key==='page' ? formatNumber(row.page,locale) : key==='actions' ? <div className="row-actions">{(['delete','insert','merge'] as const).map(action=><button type="button" key={action} className="secondary" tabIndex={row.id===activeId && focus.col===actionsColumn ? 0 : -1} data-testid={`${action}-${row.id}`} aria-label={label(`${action}Row`,number)} title={label(`${action}Row`,number)} disabled={action==='merge' && original===0} onClick={()=>{resolvedEditor.current=true;setEditing(undefined);setError('');onAction(row.id,action);}}>{action==='delete' ? '×' : action==='insert' ? '+' : '↰'}</button>)}</div>
                  : isEditing ? <input data-cell-editor data-testid="cell-editor" aria-label={label('editLabel',number,heading(key))} aria-invalid={!!error} aria-describedby={error ? errorId : undefined} value={editing.draft} onBlur={()=>{if(!commit(false)) {resolvedEditor.current=true;setEditing(undefined);setError('');}}} onChange={event=>{setEditing({...editing,draft:event.target.value});setError('');}} onKeyDown={event=>{
                    if(event.key==='Escape') {event.preventDefault();resolvedEditor.current=true;pendingFocus.current=true;setEditing(undefined);setError('');}
                    if(event.key==='Enter') {event.preventDefault();commit();}
                    if(event.key==='Tab') {event.preventDefault();if(commit()){const next=col+(event.shiftKey ? -1 : 1);move(position+(next>lastField ? 1 : next<1 ? -1 : 0),next>lastField ? 1 : next<1 ? lastField : next);}}
                  }} /> : <span className="cell-value" title={value(row,field)}>{value(row,field) || <span className="sr-only">{ui.emptyCell}</span>}{marked && <span className="edit-dot" aria-label={ui.edited}> •</span>}</span>}
              </div>;
            })}
          </div>;
        })}
      </div>
    </div>
  </>;
}
