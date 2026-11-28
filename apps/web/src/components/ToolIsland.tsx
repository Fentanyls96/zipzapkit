import { useEffect, useRef, useState, type ComponentType, type ReactNode } from 'react';
import type { ActionSpec, ArtifactRef, IntakeSource, JsonValue, Locale, PresetSpec, ToolManifest, WorkspaceHost } from '@repo/core/contract';
import { createEngineClient, exposeFileStore, ownedFiles } from '@repo/core/runtime';
import { createUsage, usageAction } from '../usage';
import { detectCapabilities } from '@repo/core/browser';
import { importWorkspaceFile, workspaceFiles, type WorkspaceFiles } from '../workspace-files';
import { acceptsType, resolveContent, resolveParams, matchingActions, isIndependentAction } from '@repo/core';
import { runtimes, type ToolRegistration } from '../tool-runtimes';
import { CopyContext, useCopy, type ShellCopy } from '../locale-copy';
import { loadToolManifest, localizeTools } from '../client-catalog';
import { localePath } from '../locale-path';
import { getWebLicense } from '../license-browser';
import type { WebLicense } from '../license';
import UnlockPanel from './UnlockPanel';
import BoxScene, { bubbleText, type KitState } from './BoxScene';
import FileBox, { usePageDrop } from './FileBox';
import { formatDuration } from '../duration';
import { acceptingTools } from '../discovery';

import { type ActionChoice } from './ActionPicker';
import { reloadPage, syncLanguageLinks } from '../navigation';
import SelectionChoice, {detectSelection, selectionMatch, SkippedSelection, type LocalSelection, type LocalFile} from './SelectionChoice';
import { homeTool, type HomeTool } from '../home-tools';
import BatchWorkspace from './BatchWorkspace';
import { preselectedAction } from '../preselection';

type Runtime = { retire(refs:readonly ArtifactRef[]):void; worker: Worker; client: ReturnType<typeof createEngineClient>; files: WorkspaceFiles; Workspace: ComponentType<{ onAddFiles?:()=>void; action?: ActionSpec; presetId?: string; host: WorkspaceHost; duration?: string; scene?: ReactNode; onStateChange?: (state: KitState) => void; onOptionsChange?: (operation:string,params:Record<string,JsonValue>,inputs:ArtifactRef[])=>void }>; samples: Map<string, Uint8Array>; owned: Set<string>; unlocked: Set<string>; license: WebLicense };
type IntakeProps = {
  manifest: ToolManifest;
  locale?: Locale;
  presetParams?: Record<string, JsonValue>;
  preset?: PresetSpec | null;
  initialInputs?: ArtifactRef[];
  initialSource?: IntakeSource;
  initialSelection?: LocalFile[] | undefined;
  initialAction?: ActionSpec;
};

function ToolWorkspace({ manifest, locale = 'en', presetParams = {}, preset, initialInputs = [], initialSource = 'drop', initialSelection, initialAction, registrations }: IntakeProps & { registrations?: ToolRegistration[] | undefined }) {
  const {messages:m,discovery:d,tools:routingCopy} = useCopy();
  const content = resolveContent(manifest, locale, preset);
  const [pending, setPending] = useState<LocalSelection>(), [dragNote, setDragNote] = useState('');
  const tools = routingCopy ?? (registrations
    ? registrations.map(entry => homeTool(entry.manifest.id === manifest.id ? manifest : entry.manifest, locale))
    : [homeTool(manifest, locale)]);
  const [workspaceAction,setWorkspaceAction]=useState<ActionSpec>();
  // A page for one action names only what that action takes.
  const presetAction = manifest.actions.find(action => action.presetId === preset?.id);
  const startsWithoutFiles = presetAction?.minFiles === 0;
  const presetAccepts=presetAction?.accepts,typeHint=presetAccepts?.length===1?content.ui[`dropHint.${presetAccepts[0]}`]??content.ui.dropHint:content.ui.dropHint;
  // The hint states how many files this page takes, read from the manifest so the words always match the limit.
  const fileLimit=presetAction?.maxFiles??Math.max(1,...manifest.actions.map(action=>action.maxFiles)),limitHint=fileLimit>1?m.dropLimitMany.replace('{n}',new Intl.NumberFormat(locale).format(fileLimit)):m.dropLimitOne;
  const dropHint=[typeHint?.replace(/\.$/,''),limitHint].filter(Boolean).join('. ');
  const [forward,setForward]=useState<{manifest:ToolManifest;refs:ArtifactRef[];source:IntakeSource;params:Record<string,JsonValue>;files:LocalFile[];action:ActionSpec}>();
  const [skippedNames,setSkippedNames]=useState<string[]>([]);
  const [replacement,setReplacement]=useState<{files:File[];source:IntakeSource}>();
  const selectionFiles=useRef<LocalFile[]>([]);
  const currentOperation=useRef('');
  const currentAction=useRef('');
  const currentOptions=useRef<Record<string,JsonValue>>({});
  const currentInputs=useRef<ArtifactRef[]>([]);
  const runs=useRef(0);
  const [runtime, setRuntime] = useState<Runtime>();
  const early = useRef<{files:File[];source:IntakeSource}|undefined>(undefined);
  const [host, setHost] = useState<WorkspaceHost>();
  const [error, setError] = useState('');
  const [loadFailed, setLoadFailed] = useState(false);
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);
  const [unlock, setUnlock] = useState<{ feature: string; resolve(value: boolean): void }>();
  const [kitState, setKitState] = useState<KitState>('idle');
  const [duration, setDuration] = useState<string>();
  const [outputs, setOutputs] = useState<ArtifactRef[]>([]);
  const lock = useRef(false);
  const input = useRef<HTMLInputElement>(null);
  const panel = useRef<HTMLDialogElement>(null);
  const replacePanel=useRef<HTMLElement>(null);
  const generation = useRef(0);
  const consumed = useRef(false);
  const [pageSession, setPageSession] = useState(0);
  useEffect(() => {
    const restored = (event: PageTransitionEvent) => {
      if (!event.persisted) return;
      // pagehide ended this workspace. A bfcache restore starts fresh.
      setHost(undefined); setRuntime(undefined); setError(''); setLoadFailed(false); setNotice(''); setBusy(false); setOutputs([]); setKitState('idle'); setDuration(undefined);
      lock.current = false;
      setPageSession(value => value + 1);
    };
    window.addEventListener('pageshow', restored);
    return () => window.removeEventListener('pageshow', restored);
  }, []);
  useEffect(() => {
    let disposed = false;
    const entry = registrations?.find(entry => entry.manifest.id === manifest.id) ?? runtimes[manifest.id]!;
    const files = workspaceFiles(manifest.id, startsWithoutFiles);
    const owned = new Set<string>(initialInputs.map(ref => ref.id));
    let worker: Worker;
    try { worker = entry.createWorker(); }
    catch { setError(m.failedLoad); setLoadFailed(true); for (const id of owned) void files.remove(id); return; }
    const unexpose = exposeFileStore(ownedFiles(manifest.id === 'image-convert' ? files.transient ?? files : files, ref => { if(disposed)void files.remove(ref.id);else owned.add(ref.id); }, id => owned.delete(id)), worker);
    const client = createEngineClient(worker);
    const disconnectPlatform = entry.connectPlatform?.(worker);
    const license = getWebLicense();
    let unsubscribe = () => {};
    const unlocked = new Set<string>();
    const abort = new AbortController();
    let stopped = false;
    const stop = () => { if (stopped) return; stopped = true; unsubscribe(); abort.abort(); client.dispose(); unexpose(); disconnectPlatform?.(); worker.terminate(); for (const id of owned) void files.remove(id); owned.clear(); };
    const failed = () => {
      if (disposed || stopped) return;
      generation.current++; setError(m.failedLoad); setLoadFailed(true); setHost(undefined); setRuntime(undefined); setOutputs([]); setBusy(false); lock.current = false; stop();
    };
    const ready = new Promise<void>((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error('worker-timeout')), 30000);
      worker.addEventListener('message', event => { if (event.data?.kind === 'ready') { clearTimeout(timer); resolve(); } else if (event.data?.kind === 'boot-error') { clearTimeout(timer); reject(new Error('worker-failed')); } });
      worker.addEventListener('error', () => { clearTimeout(timer); reject(new Error('worker-failed')); }, { once: true });
      abort.signal.addEventListener('abort', () => { clearTimeout(timer); reject(new Error('disposed')); }, { once: true });
    });
    // Attach rejection handling before preload finishes, including early unmounts.
    void ready.catch(() => {});
    worker.addEventListener('error', failed);
    void (async () => {
      try {
        const [module, capabilities, sampleEntries] = await Promise.all([
          entry.loadWorkspace(), detectCapabilities(),
          Promise.all(manifest.samples.map(async sample => {
            try { const response = await fetch(sample.file, { signal: abort.signal }); if (!response.ok) throw new Error(); const data = new Uint8Array(await response.arrayBuffer()); return [sample.id, data] as const; } catch { return [sample.id, new Uint8Array()] as const; }
          })),
        ]);
        if (disposed || stopped) return;
        await license.start();
        if (disposed || stopped) return;
        const query = new URLSearchParams(location.search);
        const prepareFlac = manifest.id === 'media-kit' &&
          (initialAction ?? preselectedAction(manifest, preset, presetParams, query))?.operation === 'audio-convert' &&
          (query.get('audioFormat') ?? presetParams.audioFormat) === 'flac';
        worker.postMessage({ kind: 'init', capabilities, features: license.getSnapshot().features, expiresAt: license.getSnapshot().expiresAt,
          ...(prepareFlac ? { prepareFlac } : {}) });
        await Promise.all([ready, files.ready]);
        if (!disposed && !stopped) { unsubscribe = license.connectWorker(worker, unlocked); setRuntime({ retire(refs){for(const ref of refs)owned.delete(ref.id);stop();}, worker, client, files, Workspace: module.default, samples: new Map(sampleEntries), owned, unlocked, license }); }
      } catch { failed(); }
    })();
    return () => { disposed = true; generation.current++; stop(); };
  }, [manifest, pageSession, startsWithoutFiles]);
  useEffect(() => { if (unlock) panel.current?.showModal(); else panel.current?.close(); }, [unlock]);
  useEffect(() => {
    const paste = (event: ClipboardEvent) => {
      if (!startsWithoutFiles && runtime && event.clipboardData?.files.length) {
        event.preventDefault();
        void intake([...event.clipboardData.files], 'paste');
      }
    };
    document.addEventListener('paste', paste);
    return () => document.removeEventListener('paste', paste);
  }, [runtime, host, pending,kitState,startsWithoutFiles]);
  useEffect(()=>{if(replacement)replacePanel.current?.querySelector('button')?.focus();},[replacement]);
  const telemetry = createUsage({ manifest, action: () => currentAction.current });
  function closeUnlock(value = false) { runtime?.license.endPendingAction(); unlock?.resolve(value); setUnlock(undefined); }
  async function choose(choice:ActionChoice, files:LocalFile[], source:IntakeSource) {
    if(!runtime || lock.current)return;
    lock.current=true;setBusy(true);setError('');const token=++generation.current,refs:ArtifactRef[]=[],created=new Set<string>();
    const destination = workspaceFiles(choice.toolId);
    try {
      const known = registrations?.find(entry => entry.manifest.id === choice.toolId)?.manifest;
      const target = choice.toolId === manifest.id ? undefined
        : known ? (await localizeTools([known], locale))[0]! : await loadToolManifest(choice.toolId, locale);
      const selected: LocalFile[] = [];
      for (const item of files) {
        const ref = item.ref && destination === runtime.files ? item.ref
          : item.ref ? await destination.write(await runtime.files.read(item.ref), { name: item.ref.name, type: item.type })
          : await importWorkspaceFile(destination, item.file, item.type, () => token !== generation.current);
        if (ref !== item.ref) created.add(ref.id);
        if (destination === runtime.files) runtime.owned.add(ref.id);
        if (token !== generation.current) throw { code: 'cancelled' };
        refs.push(ref);
        selected.push({ ...item, ref });
      }
      const keep = new Set(refs.map(ref => ref.id));
      for (const previous of selectionFiles.current) if (previous.ref && !keep.has(previous.ref.id)) {
        void runtime.files.remove(previous.ref.id);
        runtime.owned.delete(previous.ref.id);
      }
      selectionFiles.current = selected;
      if (target) {
        setPending(undefined);
        history.pushState({ localTool: target.id }, '', localePath(locale, '/' + target.id + '/'));
        syncLanguageLinks();
        runtime.retire(refs);
        setRuntime(undefined);
        setForward({ manifest: target, refs, source, params: choice.action.params, files: selected, action: choice.action });
      } else {
        for (const ref of refs) runtime.owned.add(ref.id);
        openRefs(runtime, refs, source, { ...actionParams(choice), ...(currentInputs.current.length && currentOperation.current === choice.action.operation ? currentOptions.current : {}) }, choice.action);
      }
    } catch {
      for (const id of created) {
        runtime.owned.delete(id);
        await destination.remove(id);
      }
      if (token === generation.current) setError(m.homeReadError);
    }
    finally{lock.current=false;setBusy(false);}
  }
  async function intake(files: File[], source: IntakeSource, replacing=false) {
    // Files dropped while the tool is still starting wait here and are taken in once it is ready.
    if (startsWithoutFiles) return;
    if (!runtime && !forward && files.length) { early.current={files,source}; return; }
    if (!runtime || lock.current || forward) return;
    if(host && !replacing) {
      const operation=currentOperation.current;
      const multiple=['pdf-kit','image-convert','media-kit'].includes(manifest.id)&&manifest.actions.some(action=>action.operation===operation&&action.maxFiles>1) || ['merge','zip','convert','combine','compare','csv-xlsx','from-images','sort','filter','hash','remove-details'].includes(operation) || manifest.actions.some(action=>action.operation===operation && isIndependentAction(manifest.id,action.id));
      if(!multiple){setReplacement({files,source});return;}
    }
    lock.current=true;setBusy(true);setError('');setNotice('');
    const token=++generation.current;
    let direct:{choice:ActionChoice;files:LocalFile[]}|undefined;
    try {
      if(!files.length)throw {code:'intake-invalid'};
      const previous=host&&!replacing?currentInputs.current.map(ref=>selectionFiles.current.find(file=>file.ref?.id===ref.id)!).filter(Boolean):pending?.files??[];
      const detected=await detectSelection(files,previous);
      if(token!==generation.current)return;
      const next:LocalSelection={files:detected,source,active:'all'};
      // A wildcard archive workspace explicitly handles opaque files too.
      const matches=selectionMatch(next,tools);
      const selected=preselectedAction(manifest,preset,presetParams,new URLSearchParams(location.search));
      const preferredSpec=host?manifest.actions.find(action=>action.id===currentAction.current):selected;
      const preferredFiles=preferredSpec?detected.filter(file=>acceptsType(preferredSpec.accepts, file.type)):[];
      const own=preferredSpec&&preferredFiles.length?matchingActions(preferredFiles,[manifest]):manifest.accepts.types.includes('*')?matchingActions(detected,[manifest]):matches.all.offered.filter(choice=>choice.toolId===manifest.id);
      const preferred=own.find(choice=>choice.action.id===preferredSpec?.id)
        ?? (preferredSpec?.operation === 'compare' && preferredFiles.length === 1 ? { toolId: manifest.id, action: preferredSpec } : undefined);
      const choice=preferred ?? (!pending && matches.groups.length<=1 && !matches.skipped.length && own.length===1?own[0]:undefined);
      if(host){runtime.client.cancelAll();const inputs=new Set(host.inputs.map(ref=>ref.id));for(const id of runtime.owned)if(!inputs.has(id)){void runtime.files.remove(id);runtime.owned.delete(id);}setHost(undefined);setOutputs([]);}
      const chosenFiles=choice&&choice.action.id===preferredSpec?.id?preferredFiles:manifest.accepts.types.includes('*')?detected:matches.all.files;
      setSkippedNames(choice?detected.filter(file=>!chosenFiles.includes(file)).map(({file})=>file.name):[]);
      if(choice)direct={choice:{...choice,label:content.ui[`action.${choice.action.id}`]!},files:chosenFiles};
      else {setPending(next);setKitState(matches.all.files.length?'idle':'error');if(!matches.all.files.length)setError(`${m.unsupportedFile} ${content.ui.unsupportedNext}`);}
    } catch(error) {if(token===generation.current){const code=(error as {code?:string})?.code;setError(content.errorMessages[code??'']??m.intakeError);setKitState('error');}}
    finally{lock.current=false;setBusy(false);}
    if(direct)await choose(direct.choice,direct.files,source);
  }
  /** The files in the workspace, as the selection the action choice works from. */
  function workspaceSelection():LocalFile[] {
    const inputs=currentInputs.current.length?currentInputs.current:host?.inputs??[];
    return inputs.map(ref=>selectionFiles.current.find(item=>item.ref?.id===ref.id)??{ref,type:ref.type,bytes:ref.bytes,file:{name:ref.name,size:ref.bytes,lastModified:-1} as File});
  }
  // "Change action" reopens the same choice a kit page shows, with the files already in.
  function changeAction() {
    if(!runtime||!host||lock.current)return;
    const files=workspaceSelection(),keep=new Set(files.map(item=>item.ref!.id));
    generation.current++;runtime.client.cancelAll();
    for(const id of runtime.owned)if(!keep.has(id)){void runtime.files.remove(id);runtime.owned.delete(id);}
    selectionFiles.current=files;
    setHost(undefined);setOutputs([]);setDuration(undefined);setError('');setNotice('');setSkippedNames([]);setReplacement(undefined);setKitState('idle');
    setPending({files,source:host.intakeSource,active:'all'});
  }
  function addWorkspaceFiles() {
    const picker=input.current;if(!picker)return;
    picker.accept=manifest.actions.find(action=>action.operation===currentOperation.current)?.accepts.join(',')??'';
    picker.click();
  }
  function actionParams(choice: ActionChoice) {
    const schema=Object.assign({},...manifest.operations.map(operation=>operation.params));
    const query=new URLSearchParams(location.search),explicit={...preset?.params,...presetParams},resolved=resolveParams(schema,explicit,query);
    const selected={...choice.action.params};
    const fromQuery=query.get('action')===choice.action.id;
    for(const key of ['mode','intent'])if(schema[key] && !(key in selected))selected[key]=schema[key].default;
    for(const key of Object.keys(resolved)) {
      if(key==='mode' || key==='intent')continue;
      if ((schema[key]?.url !== false && query.has(key)) || (key in explicit && (!fromQuery || !(key in selected))))selected[key]=resolved[key]!;
    }
    if(resolved.mode===selected.mode && !('intent' in choice.action.params) && (!fromQuery && 'intent' in explicit || query.has('intent')))selected.intent=resolved.intent!;
    return selected;
  }
  function openRefs(runtime: Runtime, refs: ArtifactRef[], source: IntakeSource, actionParams: Record<string,JsonValue> = {}, action?:ActionSpec) {
    const selected=action ?? preselectedAction(manifest,preset,{...presetParams,...actionParams},new URLSearchParams(location.search)) ?? matchingActions(refs,[manifest])[0]?.action;
    currentAction.current=selected?.id??'';
    setWorkspaceAction(selected);currentOperation.current=selected?.operation??String(actionParams.mode??'');currentOptions.current=actionParams;currentInputs.current=refs;
    setPending(undefined);
    let activeRuns = 0;
    if (refs.length) telemetry.track('intake');
    setKitState('idle');
      const schema = Object.assign({}, ...manifest.operations.map(operation => operation.params));
      setHost({
        manifest: { ...manifest, content: { ...manifest.content, [locale]: content } }, locale, initialParams: { ...resolveParams(schema, {...preset?.params,...presetParams}, new URLSearchParams(location.search)), ...actionParams }, inputs: refs, intakeSource: source,
        files: ownedFiles(runtime.files,ref=>runtime.owned.add(ref.id),id=>runtime.owned.delete(id)), entitlements: { has: id => runtime.license.has(id) || runtime.unlocked.has(id) }, telemetry,
        async run(operation, request, onProgress) {
          activeRuns++; runs.current++;
          // Inspectors, previews and export packaging are not another user action.
          const counted = operation === '__for-each' || manifest.actions.some(action => action.operation === operation) && (operation !== 'inspect' || manifest.actions.find(action => action.id === currentAction.current)?.operation === 'inspect');
          if (counted && operation !== '__for-each') {
            currentAction.current=usageAction(manifest, operation, request.params, currentAction.current);
          }
          const action = currentAction.current;
          const visible = !['capabilities','inspect','thumbnail','preview','signature','photo-details','bundle'].includes(operation);
          if (visible && operation !== '__for-each') currentOperation.current = operation;
          const token = generation.current;
          if (visible) { setOutputs([]); setKitState('working'); setDuration(undefined); }
          let endProcessing = () => {};
          try {
            if (manifest.features.length) endProcessing = await runtime.license.beginProcessing();
            const started = performance.now();
            const result = await runtime.client.run(operation, request, onProgress);
            if (visible && token === generation.current) {
              const partialImageBatch = manifest.id === 'image-convert' && ['watermark','grayscale','pad','stitch'].includes(operation) && result.outputs.length > 0;
              setDuration(formatDuration(performance.now() - started, locale));
              setKitState(result.warnings?.some(warning => warning.code !== 'pcm-audio') && !partialImageBatch ? 'error' : 'done');
            }
            for (const ref of result.outputs) runtime.owned.add(ref.id);
            if (visible && token === generation.current) setOutputs(result.outputs);
            if (counted) telemetry.track('operation_success', { action }); return result;
          } catch (error) { if (visible && token === generation.current) setKitState('error'); if (counted || operation === 'export' || operation === 'bundle') telemetry.track('operation_failure', { action }); throw error; }
          finally { activeRuns--; runs.current--; endProcessing(); }
        },
        requestUnlock(feature) { if (runtime.license.has(feature) || runtime.unlocked.has(feature)) return Promise.resolve(true); telemetry.track('paywall_shown'); runtime.license.beginPendingAction(); return new Promise(resolve => setUnlock({ feature, resolve })); },
        async download(ref) {
          try {
            if (/^application\/x-.+\+json$/i.test(ref.type)) throw { code: 'export-failed' };
            // OPFS File snapshots (including slices) stop being readable when
            // their entry is removed or rewritten. Consume the stream before
            // resolving so callers can clean up immediately. Response builds an
            // independent Blob asynchronously, with browser-managed backing
            // storage instead of a whole-file JavaScript ArrayBuffer. Passing
            // the stream, rather than the File itself, forces a byte copy.
            const blob = runtime.files.blob
              ? await new Response((await runtime.files.blob(ref)).stream(), { headers: { 'Content-Type': ref.type } }).blob()
              // Stores without Blob access already return independent bytes.
              : new Blob([new Uint8Array(await runtime.files.read(ref))], { type: ref.type });
            const url = URL.createObjectURL(blob);
            try { const anchor = document.createElement('a'); anchor.href = url; anchor.download = ref.name; anchor.click(); telemetry.download(); }
            finally { setTimeout(() => URL.revokeObjectURL(url), 1000); }
          } catch { throw { code: 'export-failed' }; }
        },
        reset() {
          setNotice(activeRuns > 0 ? content.errorMessages.cancelled ?? m.cancelled : '');
          generation.current++; runtime.client.cancelAll(); setPending(undefined);setSkippedNames([]);setReplacement(undefined);selectionFiles.current=[];currentInputs.current=[];currentOptions.current={};setHost(undefined); setError(''); setOutputs([]); setKitState('idle'); setDuration(undefined);
          for (const id of runtime.owned) void runtime.files.remove(id); runtime.owned.clear();
          if (input.current) input.current.value = '';
          requestAnimationFrame(() => input.current?.closest('section')?.querySelector('button')?.focus());
        },
      });
  }
  useEffect(() => { const waiting=early.current; if (!runtime || !waiting) return; early.current=undefined; void intake(waiting.files,waiting.source); }, [runtime]);
  useEffect(() => {
    if (!runtime || consumed.current || !initialInputs.length) return;
    consumed.current = true;
    const valid = initialInputs.length <= manifest.accepts.maxFiles && initialInputs.every(ref => acceptsType(manifest.accepts.types, ref.type) && ref.bytes <= manifest.accepts.maxBytes);
    if (!valid) { setError(m.intakeError); return; }
    if(!selectionFiles.current.length)selectionFiles.current=initialSelection??initialInputs.map(ref=>({ref,type:ref.type,bytes:ref.bytes,file:{name:ref.name,size:ref.bytes,lastModified:-1} as File}));
    openRefs(runtime, initialInputs, initialSource, presetParams, initialAction);
  }, [runtime]);
  useEffect(() => {
    if (runtime && startsWithoutFiles && !initialInputs.length) openRefs(runtime, [], initialSource, presetAction.params, presetAction);
  }, [runtime]);
  useEffect(() => { if (error) setKitState('error'); }, [error]);
  usePageDrop(!forward && !startsWithoutFiles, files => { void intake(files, 'drop'); }, (over, summary) => { if (!host && !lock.current) { setKitState(over ? 'over' : error ? 'error' : 'idle'); setDragNote(over ? summary ?? '' : ''); } });
  const next = acceptingTools(manifest.id, outputs, tools);
  // The closest next steps are this tool's other actions that take the result (compress, protect, number pages…); other tools follow.
  const nextCards = [
    ...(outputs.length ? [...manifest.actions].sort((a, b) => a.rank - b.rank).flatMap(action => {
      const page = manifest.presets.find(item => item.id === action.presetId);
      if (!page || action.id === workspaceAction?.id || page.id === preset?.id || action.minFiles > outputs.length || !outputs.every(output => acceptsType(action.accepts, output.type))) return [];
      return [{ key: `${manifest.id}:${action.id}`, href: localePath(locale, `/${page.slug}/`), name: content.ui[`action.${action.id}`] ?? resolveContent(manifest, locale, page).title, line: content.ui[`actionHint.${action.id}`] }];
    }).slice(0, 3) : []),
    ...next.map(tool => { const other = tools.find(item=>item.id===tool.id); return { key: tool.id, href: localePath(locale, `/${tool.id}/`), name: other?.title, line: other?.menuLine }; }),
  ].slice(0, 6);
  const canAddFiles = manifest.id === 'media-kit' || manifest.id === 'pdf-kit' || manifest.id === 'text-kit' || manifest.id === 'image-convert' && workspaceAction && ['convert','remove-details','watermark','grayscale','pad','stitch'].includes(workspaceAction.operation);
  const changeable = !!host && !!runtime && !startsWithoutFiles && host.inputs.length > 0 && selectionMatch({files:workspaceSelection(),source:host.intakeSource,active:'all'},tools).all.offered.length > 1;
  if(forward)return <ToolIsland manifest={forward.manifest} locale={locale} initialInputs={forward.refs} initialSource={forward.source} presetParams={forward.params} initialSelection={forward.files} initialAction={forward.action} registrations={registrations}/>;
  return <div className="tool-island" data-state={kitState} data-testid="tool-island">
    <p className="sr-only" role="status" aria-live="polite" aria-atomic="true" data-testid="kit-status">{pending ? m.actionChoice : bubbleText(kitState, content.ui.bubbleIdle, m)}{kitState === 'done' && duration ? ` ${m.done.replace('{time}',duration)}` : ''}</p>
    {host&&<SkippedSelection names={skippedNames}/>}
    {/* Keep the file input present when the preset swaps the static box for its workspace. */}
    {host && startsWithoutFiles && <input data-testid="file-input" type="file" hidden />}
    {host&&canAddFiles&&<input ref={input} data-testid="file-input" type="file" hidden multiple accept={manifest.actions.find(action=>action.operation===currentOperation.current)?.accepts.join(',')} disabled={busy||kitState==='working'} onChange={event=>{const files=Array.from(event.target.files??[]);event.target.value='';if(files.length)void intake(files,'picker');}}/>}
    {changeable && <div className="workspace-switch"><button type="button" className="text-button" data-testid="change-action" onClick={changeAction}>{m.changeAction}</button></div>}
    {host && runtime ? manifest.id!=='pdf-kit' && workspaceAction && isIndependentAction(manifest.id,workspaceAction.id) && host.inputs.length>1 ? <BatchWorkspace host={host} action={workspaceAction} {...(manifest.id==='pdf-kit'?{onUnlockFirst:()=>{setWorkspaceAction(undefined);setHost({...host,initialParams:{...host.initialParams,mode:'unlock',unlockFrom:workspaceAction.operation}});}}:{})} scene={<BoxScene state={kitState} compact/>}/> : <runtime.Workspace {...(workspaceAction ? { action: workspaceAction } : {})} {...(preset ? { presetId: preset.id } : {})} {...(canAddFiles?{onAddFiles:addWorkspaceFiles}:{})} host={host} scene={<BoxScene state={kitState} compact />} {...(kitState === 'done' && duration ? { duration } : {})} onStateChange={setKitState} onOptionsChange={(operation,params,inputs)=>{currentAction.current=usageAction(manifest,operation,params,currentAction.current);currentOperation.current=operation;currentOptions.current=params;currentInputs.current=inputs;}} /> : initialInputs.length > 0 && !consumed.current && !error ? <section className="workspace-result" aria-busy="true"><div className="workspace-heading"><BoxScene state="working" compact /><p role="status">{m.preparing}</p></div></section> : <>
      <FileBox state={kitState} idle={content.ui.bubbleIdle ?? m.bubbleIdle} bubble={pending ? '' : error ? error.startsWith(m.unsupportedFile) ? m.unsupportedFile : undefined : undefined} label={pending ? <SelectionChoice selection={pending} tools={tools} own={manifest.id} onGroup={id=>setPending({...pending,active:id})} onClear={()=>{generation.current++;for(const item of selectionFiles.current)if(item.ref){void runtime?.files.remove(item.ref.id);runtime?.owned.delete(item.ref.id);}selectionFiles.current=[];currentInputs.current=[];currentOptions.current={};setPending(undefined);setError('');setKitState('idle');if(input.current)input.current.value='';}} onAdd={()=>input.current?.click()} onPick={(choice,files)=>void choose(choice,files,pending.source)}/> : undefined} hint={pending ? undefined : kitState==='over' && dragNote ? dragNote : dropHint} disabled={!runtime || busy} inputRef={input} multiple many={fileLimit>1} accept={tools.some(tool=>tool.id==='file-hash')?undefined:tools.flatMap(tool=>[...tool.accepts.types.filter(type=>type!=='*'),...tool.accepts.extensions]).join(',')} onFiles={(files,source)=>void intake(files,source)} onOver={(over,summary)=>{if(!lock.current){setKitState(over ? 'over' : error ? 'error' : 'idle');setDragNote(over ? summary ?? '' : '');}}}>
        {manifest.samples.map(sample => <button key={sample.id} className="secondary" data-testid={`sample-${sample.id}`} disabled={!runtime || busy} onClick={() => { const bytes = runtime?.samples.get(sample.id); if (!bytes?.length) { setError(m.sampleError); return; } void intake([new File([new Uint8Array(bytes)], sample.file.split('/').pop()!, { type: sample.type })], 'sample'); }}>{content.sampleLabels[sample.id]}</button>)}
      </FileBox>
      <p className="sr-only" role="status" data-testid="workspace-status">{error ? m.error : busy ? m.intakeWorking : !runtime ? m.preparing : m.ready}</p>
    </>}
    {replacement&&<section ref={replacePanel} className="step-guide" role="alertdialog" aria-label={m.replaceQuestion}><h2 className="step-question">{m.replaceQuestion}</h2><p className="step-help">{m.replaceHelp}</p><button className="primary" onClick={()=>{const next=replacement;setReplacement(undefined);void intake(next.files,next.source,true);}}>{m.replaceConfirm}</button><button className="secondary" onClick={()=>setReplacement(undefined)}>{m.replaceCancel}</button></section>}
    {notice && <p role="status" data-testid="cancel-notice">{notice}</p>}
    {error && <div className="intake-feedback"><p role="alert" data-testid="intake-error">{error}</p>{loadFailed && <button className="secondary" onClick={reloadPage}>{m.reload}</button>}</div>}
    {host && nextCards.length > 0 && outputs.length > 0 && <section className="result-next" aria-labelledby={`result-next-${manifest.id}`}><h2 id={`result-next-${manifest.id}`}>{d.resultNext}</h2><p className="muted">{d.resultNextBody}</p><ul className="next-cards">{nextCards.map(card => <li key={card.key}><a className="next-card" href={card.href}><span className="next-name">{card.name}</span>{card.line && <span className="next-line">{card.line}</span>}</a></li>)}</ul></section>}
    <dialog ref={panel} aria-label={m.passTitle} data-testid="unlock-panel" onCancel={event => { event.preventDefault(); closeUnlock(); }}>
      {unlock && runtime && <UnlockPanel license={runtime.license} feature={unlock.feature} onUnlocked={() => closeUnlock(true)} onClose={() => closeUnlock()} {...(import.meta.env.DEV ? { onSimulate: () => {
        runtime.unlocked.add(unlock.feature); runtime.worker.postMessage({ kind: 'entitlements', features: [...runtime.license.getSnapshot().features, ...runtime.unlocked] }); closeUnlock(true);
      } } : {})} />}
    </dialog>
  </div>;
}

export default function ToolIsland(props: IntakeProps & {
  copy?: ShellCopy;
  routingTools?: HomeTool[];
  registrations?: ToolRegistration[] | undefined;
}) {
  const inherited = useCopy();
  const locale = props.locale ?? inherited.locale;
  const value = { ...inherited, ...props.copy, locale, tools: props.routingTools ?? inherited.tools };
  return <CopyContext.Provider value={value}><ToolWorkspace {...props} locale={locale} /></CopyContext.Provider>;
}
