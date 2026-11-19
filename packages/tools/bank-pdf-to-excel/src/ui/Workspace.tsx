import { useEffect, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { formatCount, resolveContent } from '@repo/core';
import type { ArtifactRef, Progress, WorkspaceHost } from '@repo/core/contract';
import { COLUMNS_TYPE, TABLE_TYPE, decimalString, type ManualColumns, type PageGeometry, type StatementRow, type StatementTable } from '../engine/statement/public';
import StatementGrid, { type Field } from './StatementGrid';
import ColumnEditor, { initialColumns } from './ColumnEditor';
import { historyFor, historyReducer, type History, type HistoryAction } from './history';

interface ExportSummary { exportedRows:number; totalRows:number; truncated:boolean }
export default function Workspace({ host, duration, scene, onStateChange }: { host: WorkspaceHost; duration?: string; scene?: ReactNode; onStateChange?: (state: 'idle' | 'over' | 'working' | 'done' | 'error') => void }) {
  const content=resolveContent(host.manifest,host.locale),ui=content.ui,labels=content.paramLabels;
  const [helpOpen,setHelpOpen]=useState(false);
  const [progress,setProgress]=useState<Progress>();
  const [history,setHistory]=useState<History>();
  const [pages,setPages]=useState<PageGeometry[]>([]);
  const [manual,setManual]=useState<ManualColumns>();
  const [fixing,setFixing]=useState(false);
  const [problemsFirst,setProblemsFirst]=useState(false);
  const [exportResult,setExportResult]=useState<ExportSummary>();
  const [error,setError]=useState('');
  const [password,setPassword]=useState('');
  const [passwordProblem,setPasswordProblem]=useState('');
  // These secrets never enter host.initialParams, reusable options or history.
  const filePassword=useRef(''),passwordInput=useRef<HTMLInputElement>(null);
  const [running,setRunning]=useState(true);
  const [exporting,setExporting]=useState(false);
  const [dateOrder,setDateOrder]=useState(String(host.initialParams.dateOrder ?? 'auto'));
  const [format,setFormat]=useState(String(host.initialParams.format ?? 'xlsx'));
  const [redact,setRedact]=useState(host.initialParams.redact===true);
  const generation=useRef(0),insertId=useRef(0),exportLock=useRef(false);
  const table=history?.present.table;
  const change=(action:HistoryAction)=>{setHistory(previous=>previous ? historyReducer(previous,action) : previous);setExportResult(undefined);};
  function fail(problem:unknown,fallback='internal-error') {const code=(problem as {code?:string})?.code ?? fallback;setError(content.errorMessages[code] ?? content.errorMessages[fallback]!);}
  async function readArtifact<T>(ref:ArtifactRef):Promise<T> {try{return JSON.parse(new TextDecoder().decode(await host.files.read(ref))) as T;}finally{await host.files.remove(ref.id);}}
  async function parse(order=dateOrder,columns:ManualColumns|null|undefined=manual) {
    const token=++generation.current;
    setRunning(true);setProgress(undefined);setError('');setPasswordProblem('');setHistory(undefined);setExportResult(undefined);setFixing(false);
    let columnRef:ArtifactRef|undefined;
    try {
      if(columns)columnRef=await host.files.write(new TextEncoder().encode(JSON.stringify(columns)),{type:COLUMNS_TYPE,name:'statement-columns.json'});
      if(token!==generation.current)return;
      const result=await host.run('parse',{inputs:[...host.inputs,...columnRef ? [columnRef] : []],params:{dateOrder:order,...filePassword.current ? {password:filePassword.current} : {}}},value=>{if(token===generation.current)setProgress(value);});
      const parsed=await readArtifact<StatementTable>(result.outputs.find(ref=>ref.type===TABLE_TYPE)!);
      if(token!==generation.current)return;
      setHistory(historyFor(parsed));setPages(parsed.pages);setProblemsFirst(parsed.rows.some(row=>row.check==='mismatch'));setManual(columns ?? undefined);
    } catch(problem) {
      if(token!==generation.current)return;
      const code=(problem as {code?:string})?.code;
      if(code==='password-required' || code==='wrong-password') {
        filePassword.current='';setPassword('');setPasswordProblem(code);setPages([]);
        return;
      }
      fail(problem);
      if((problem as {code?:string})?.code==='no-text-layer')setPages([]);
      if((problem as {code?:string})?.code==='no-table-found') {
        try {
          const preview=await host.run('inspect',{inputs:host.inputs,params:{...filePassword.current ? {password:filePassword.current} : {}}},value=>{if(token===generation.current)setProgress(value);});
          const geometry=await readArtifact<PageGeometry[]>(preview.outputs[0]!);
          if(token===generation.current)setPages(geometry);
        } catch(previewError) {if(token===generation.current)fail(previewError);}
      }
    } finally {if(columnRef)await host.files.remove(columnRef.id);if(token===generation.current)setRunning(false);}
  }
  async function download(unlockAll=false) {
    if(!table || exportLock.current)return;
    exportLock.current=true;setExporting(true);setError('');
    const token=generation.current;
    let input:ArtifactRef|undefined;
    try {
      if(unlockAll && !await host.requestUnlock('export-all-pages'))return;
      if(redact && !host.entitlements.has('redact') && !await host.requestUnlock('redact'))return;
      if(token!==generation.current)return;
      input=await host.files.write(new TextEncoder().encode(JSON.stringify(table)),{type:TABLE_TYPE,name:'reviewed-statement.json'});
      if(token!==generation.current)return;
      const output=await host.run('export',{inputs:[input],params:{format,redact}});
      if(token!==generation.current) {for(const ref of output.outputs)await host.files.remove(ref.id);return;}
      if(output.outputs[0]) {try{await host.download(output.outputs[0]);}finally{await host.files.remove(output.outputs[0].id);}}
      if(token===generation.current)setExportResult(output.summary as unknown as ExportSummary);
    } catch(problem) {if(token===generation.current)fail(problem,'export-failed');} finally {if(input)await host.files.remove(input.id);exportLock.current=false;if(token===generation.current)setExporting(false);}
  }
  useEffect(()=>{
    filePassword.current='';setPassword('');setPasswordProblem('');setPages([]);setManual(undefined);
    void parse(String(host.initialParams.dateOrder ?? 'auto'),null);
    return()=>{generation.current++;filePassword.current='';};
  },[host]);
  useEffect(()=>{if(passwordProblem && !running)passwordInput.current?.focus();},[passwordProblem,running]);
  function edit(id:string,field:Field,value:string|number|null) {
    if(!table || exportLock.current)return;
    change({type:'change',rows:table.rows.map(row=>row.id!==id ? row : {...row,[field]:value,...field==='date' ? {dateRaw:String(value ?? '')} : {},...field==='secondaryDate' ? {secondaryDateRaw:String(value ?? '')} : {},...field==='debit'||field==='credit' ? {signSource:'separate' as const,amount:null,amountRaw:null} : {}}),marks:[`${id}:${field}`]});
  }
  function rowAction(id:string,action:'delete'|'insert'|'merge') {
    if(!table || exportLock.current)return;
    const index=table.rows.findIndex(row=>row.id===id),row=table.rows[index];if(!row)return;
    const rows=table.rows.slice(),marks:string[]=[];
    let sections=table.sections?.map(section=>({...section,rowIds:section.rowIds.slice()}));
    if(action==='insert') {
      const fresh:StatementRow={id:`inserted-${++insertId.current}`,page:row.page,date:row.date,dateRaw:row.dateRaw,description:'',debit:null,credit:null,balance:null,check:'unchecked',amount:null,amountRaw:null,signSource:'separate'};
      rows.splice(index+1,0,fresh);marks.push(...['date','description','debit','credit','balance'].map(field=>`${fresh.id}:${field}`));
      sections=sections?.map(section=>({...section,rowIds:section.rowIds.flatMap(key=>key===id ? [key,fresh.id] : [key])}));
    } else {
      if(action==='merge') {
        if(index===0)return;
        rows[index-1]={...rows[index-1]!,description:[rows[index-1]!.description,row.description].filter(Boolean).join('\n')};marks.push(`${rows[index-1]!.id}:description`);
      }
      rows.splice(index,1);sections=sections?.map(section=>({...section,rowIds:section.rowIds.filter(key=>key!==id)}));
    }
    change({type:'change',rows,marks,...sections ? {sections} : {}});
  }
  const summary=table?.checkSummary;
  useEffect(()=>{if(passwordProblem && !running)onStateChange?.('idle');else if(error)onStateChange?.('error');else if(!running && !exporting && summary)onStateChange?.(summary.status==='failed' ? 'error' : 'done');},[passwordProblem,error,summary?.status,running,exporting,onStateChange]);
  const reviewCount=summary?.mismatch || table?.rows.length || 0;
  const status=running || exporting ? ui.working : table && summary ? formatCount(ui,summary.status,reviewCount, undefined, host.locale) : ui.extract;
  return <section className="workspace-result statement-workspace" aria-label={ui.workspace} data-testid="workspace" onKeyDown={event=>{
    if(exportLock.current)return;
    if((event.ctrlKey||event.metaKey) && !['INPUT','TEXTAREA','SELECT'].includes((event.target as HTMLElement).tagName) && ['z','y'].includes(event.key.toLowerCase())) {event.preventDefault();change({type:event.key.toLowerCase()==='y'||event.shiftKey ? 'redo' : 'undo'});}
  }}>
    <div className="workspace-heading statement-heading">{scene}<div role="status" aria-live="polite" aria-atomic="true"><h2 className={`workspace-status ${summary ? `status-${summary.status}` : ''}`} data-testid="check-status">{status}</h2>{!running && !exporting && !passwordProblem && duration && <p>{ui.done!.replace('{time}',duration)}</p>}</div><button className="reset-link" data-testid="reset" disabled={exporting} onClick={()=>{generation.current++;filePassword.current='';setPassword('');setPasswordProblem('');host.reset();}}>{ui.reset}</button></div>
    <div className="workspace-sheet">
    {running && <div role="status" aria-live="polite" data-testid="progress"><p>{ui.progress} {progress?.done ?? 0}{progress?.total ? ` / ${progress.total}` : ''}</p><progress aria-label={ui.progress} value={progress?.done ?? 0} max={progress?.total ?? 1} /></div>}
    {error && <p role="alert" data-testid="engine-error">{error}</p>}
    {passwordProblem && <form className="workspace-help password-form" data-testid="password-form" onSubmit={event=>{
      event.preventDefault();if(running || !password)return;
      filePassword.current=password;setPassword('');void parse();
    }}>
      <p id="statement-password-message" role={passwordProblem==='wrong-password' ? 'alert' : 'status'}>{content.errorMessages[passwordProblem]}</p>
      <label>{labels.password}<input ref={passwordInput} data-testid="pdf-password" type="password" autoComplete="off" spellCheck={false} maxLength={256} value={password} disabled={running} aria-invalid={passwordProblem==='wrong-password'} aria-describedby="statement-password-message statement-password-privacy" onChange={event=>setPassword(event.target.value)} /></label>
      <button className="primary" data-testid="open-password" type="submit" disabled={running || !password}>{ui.openPassword}</button>
      <p id="statement-password-privacy">{ui.passwordPrivacy}</p>
    </form>}
    {!running && !passwordProblem && <>
      <div className="control-bar statement-controls" role="group" aria-label={ui.controls}>
        <div className="export-controls" role="group" aria-label={ui.exportControls}>
          {table ? <>
            <button className="primary" data-testid="download-result" disabled={exporting||fixing} onClick={()=>void download()}>{exporting ? ui.exporting : format==='csv' ? ui.exportCsv : ui.export}</button>
            <label><span className="sr-only">{labels.format}</span><select data-testid="export-format" aria-label={labels.format} disabled={exporting||fixing} value={format} onChange={event=>setFormat(event.target.value)}>{['xlsx','csv'].map(value=><option key={value} value={value}>{labels[value]}</option>)}</select></label>
            <label className="toggle"><input type="checkbox" data-testid="redact" checked={redact} disabled={exporting||fixing} onChange={event=>setRedact(event.target.checked)} />{labels.redact}</label>
          </> : <button data-testid="retry" onClick={()=>void parse()}>{ui.extract}</button>}
        </div>
        <div className="review-controls" role="group" aria-label={ui.reviewControls}>
          {pages.length>0 && <button className="secondary" data-testid="fix-columns" disabled={exporting} onClick={()=>setFixing(true)}>{ui.fixColumns}</button>}
          {table && <>
          <button className="secondary" data-testid="swap-directions" disabled={exporting} onClick={()=>change({type:'swap'})}>{ui.swapDirections}</button>
          <button className="secondary" data-testid="undo" disabled={!history?.past.length||exporting} onClick={()=>change({type:'undo'})}>{ui.undo}</button>
          <button className="secondary" data-testid="redo" disabled={!history?.future.length||exporting} onClick={()=>change({type:'redo'})}>{ui.redo}</button>
          <label className="toggle"><input type="checkbox" data-testid="problems-first" disabled={exporting} checked={problemsFirst} onChange={event=>setProblemsFirst(event.target.checked)} />{ui.problemsFirst}</label>
          </>}
          <button className="secondary help-button" aria-label={ui.help} aria-expanded={helpOpen} aria-controls="statement-help" onClick={()=>setHelpOpen(value=>!value)}>{ui.helpSymbol}</button>
        </div>
      </div>
      <div id="statement-help" className="workspace-help" hidden={!helpOpen}>
        <p>{ui.previewNote}</p><label>{labels.dateOrder}<select data-testid="date-order" aria-label={labels.dateOrder} disabled={exporting} value={dateOrder} onChange={event=>{setDateOrder(event.target.value);void parse(event.target.value);}}>{['auto','mdy','dmy','ymd'].map(value=><option key={value} value={value}>{labels[value]}</option>)}</select></label><p>{ui.dateNote}</p><p id="grid-help">{ui.gridHelp}</p>
        <section aria-label={ui.summary} data-testid="result">
          {summary && <><dl className="check-counts">{(['ok','mismatch','inferred','unchecked'] as const).map(key=><div key={key}><dt>{ui[key==='mismatch' && summary[key]===1 ? 'mismatchOne' : key]}</dt><dd data-testid={`count-${key}`}>{summary[key]}</dd></div>)}</dl>
            {summary.aggregateChecks?.some(check=>check.matches===false) && <p role="status">{ui.aggregateFailed}</p>}{summary.closingBalanceMatches===false && <p role="status">{ui.closingFailed}</p>}
            <p data-testid="account-kind">{ui.accountKind}: <strong>{ui[`account${table?.accountKind ?? 'unknown'}`]}</strong></p><dl className="printed-balances">{(['openingBalance','closingBalance'] as const).map(key=>table![key]!==null && <div key={key}><dt>{ui[key==='openingBalance'?'opening':'closing']}</dt><dd>{decimalString(table![key],table!.minorUnitDigits)}</dd></div>)}</dl></>}
        </section>
      </div>
      {fixing && pages[0] && <ColumnEditor locale={host.locale} pages={pages} initial={manual ?? initialColumns(pages[0])} ui={ui} onApply={columns=>{setManual(columns);void parse(dateOrder,columns);}} onClose={()=>setFixing(false)} />}
      {table && <>
        <div className="grid-section" inert={exporting} aria-busy={exporting}>{table.rows.length ? <StatementGrid locale={host.locale} table={table} edited={history!.present.edited} problemsFirst={problemsFirst} ui={ui} onEdit={edit} onAction={rowAction} /> : <div data-testid="empty-rows"><p>{ui.emptyRows}</p><button data-testid="add-row" onClick={()=>{const fresh:StatementRow={id:`inserted-${++insertId.current}`,page:1,date:null,dateRaw:'',description:'',debit:null,credit:null,balance:null,amount:null,amountRaw:null,check:'unchecked',signSource:'separate'};change({type:'change',rows:[fresh],marks:[]});}}>{ui.addRow}</button></div>}</div>

      </>}
      {exportResult && <div role="status" data-testid="export-notice"><p>{formatCount(ui,'exportSummary',exportResult.totalRows,{exportedRows:exportResult.exportedRows,totalRows:exportResult.totalRows}, host.locale)} {exportResult.truncated ? ui.truncated : ''}</p>{exportResult.truncated && <button className="secondary" data-testid="unlock-export-all" disabled={exporting||fixing} onClick={()=>void download(true)}>{ui.exportAll}</button>}</div>}
    </>}
    </div>
  </section>;
}
