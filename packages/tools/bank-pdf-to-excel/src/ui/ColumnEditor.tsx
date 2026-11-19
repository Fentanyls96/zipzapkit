import {formatNumber} from '@repo/core';
import { useState } from 'react';
import type { ColumnRole, ManualColumns, PageGeometry } from '../engine/statement/public';
const roles:ColumnRole[]=['date','secondaryDate','reference','description','debit','credit','amount','balance','ignore'];
export function initialColumns(page:PageGeometry):ManualColumns {
  const columns=page.columns.length>=2 ? page.columns.map(({role,xMin,xMax})=>({role,xMin,xMax})) : ['date','description','debit','credit','balance'].map((role,i)=>({role:role as ColumnRole,xMin:page.width*i/5,xMax:page.width*(i+1)/5}));
  return {version:1,width:page.width,columns};
}
export default function ColumnEditor({pages,initial,ui,onApply,onClose,locale='en'}:{pages:PageGeometry[];initial:ManualColumns;ui:Record<string,string>;locale?:string;onApply(columns:ManualColumns):void;onClose():void}) {
  const [pageIndex,setPageIndex]=useState(0);
  const [manual,setManual]=useState(initial);
  const page=pages[pageIndex]!;
  const label=(key:string,column:number)=>ui[key]!.replace('{column}',formatNumber(column,locale));
  function boundary(index:number,x:number) {
    setManual(current=>{
      const columns=current.columns.map(column=>({...column}));
      x=Math.max(columns[index]!.xMin+2,Math.min(columns[index+1]!.xMax-2,x));
      columns[index]!.xMax=x;columns[index+1]!.xMin=x;
      return {...current,columns};
    });
  }
  return <section className="column-editor" aria-label={ui.fixColumns} data-testid="column-editor">
    <h3>{ui.fixColumns}</h3><details><summary aria-label={ui.help}>{ui.helpSymbol}</summary><p className="muted">{ui.columnsHelp}</p></details>
    {pages.length>1 && <label>{ui.pageLabel}<select data-testid="column-page" aria-label={ui.pageLabel} value={pageIndex} onChange={event=>setPageIndex(+event.target.value)}>{pages.map((p,i)=><option key={p.page} value={i}>{ui.pageOption!.replace('{page}',formatNumber(p.page,locale))}</option>)}</select></label>}
    <div className="column-roles">{manual.columns.map((column,i)=><label key={i}>{label('columnRole',i+1)}<select data-testid={`column-role-${i}`} aria-label={label('columnRole',i+1)} value={column.role} onChange={event=>setManual({...manual,columns:manual.columns.map((c,j)=>j===i ? {...c,role:event.target.value as ColumnRole} : c)})}>{roles.map(role=><option key={role} value={role}>{ui[role] ?? ui[`export${role[0]!.toUpperCase()+role.slice(1)}`]}</option>)}</select></label>)}</div>
    <div className="page-scroll"><div className="text-page" data-testid="text-page" role="group" aria-label={ui.geometry} style={{width:page.width,height:page.height}}>
      {page.items.map((item,i)=><span key={i} style={{left:item.x,top:page.height-item.y-item.h,fontSize:item.h||12,height:item.h,width:item.w}}>{item.str}</span>)}
      {manual.columns.slice(0,-1).map((column,i)=>{const x=column.xMax/manual.width*page.width;return <div key={i} role="slider" tabIndex={0} className="column-boundary" style={{left:x}} data-testid={`column-boundary-${i}`} aria-label={label('boundary',i+1)} aria-valuemin={manual.columns[i]!.xMin+2} aria-valuemax={manual.columns[i+1]!.xMax-2} aria-valuenow={column.xMax} aria-orientation="horizontal" onKeyDown={event=>{if(event.key==='ArrowLeft'||event.key==='ArrowRight'){event.preventDefault();boundary(i,column.xMax+(event.key==='ArrowLeft' ? -1 : 1)*(event.shiftKey?10:1));}}} onPointerDown={event=>{event.currentTarget.setPointerCapture(event.pointerId);}} onPointerMove={event=>{if(event.currentTarget.hasPointerCapture(event.pointerId)){const box=event.currentTarget.parentElement!.getBoundingClientRect();boundary(i,(event.clientX-box.left)/box.width*manual.width);}}} onPointerUp={event=>event.currentTarget.releasePointerCapture(event.pointerId)} />;})}
    </div></div>
    <div className="actions"><button className="secondary" data-testid="add-column" disabled={manual.columns.length>=20} onClick={()=>{const columns=manual.columns.map(c=>({...c}));const last=columns.at(-1)!;const mid=(last.xMin+last.xMax)/2;columns.push({role:'ignore',xMin:mid,xMax:last.xMax});last.xMax=mid;setManual({...manual,columns});}}>{ui.addColumn}</button><button className="secondary" data-testid="remove-column" disabled={manual.columns.length<=2} onClick={()=>{const columns=manual.columns.slice(0,-1).map(c=>({...c}));columns.at(-1)!.xMax=manual.width;setManual({...manual,columns});}}>{ui.removeColumn}</button><button data-testid="apply-columns" onClick={()=>onApply(manual)}>{ui.applyColumns}</button><button className="secondary" data-testid="close-columns" onClick={onClose}>{ui.closeColumns}</button></div>
  </section>;
}
