import { useEffect, useRef, useState, useId, type ReactNode } from 'react';
import { formatCount, formatFileSize, resolveContent } from '@repo/core';
import type { ArtifactRef, JsonValue, OperationResult, ParamSpec, ParamsSchema, WorkspaceHost } from '@repo/core/contract';
import { cleanMarkText, extraOptions, isHexColour, type ExtraMode } from '../extra-options.js';
import WorkspaceStrip from './WorkspaceStrip';
import { changeLine, CheckOption, Foot, ImageCards, ImageStrip, Picture, PrivacyLine, usePicture, type CardItem } from './Layout';

type Settings = Record<string, JsonValue>;
type Copy = ReturnType<typeof resolveContent>;
interface ExtraProps {
  host: WorkspaceHost;
  mode: ExtraMode;
  duration?: string | undefined;
  scene?: ReactNode;
  onAddFiles?: (() => void) | undefined;
  onOptionsChange?: ((operation: string, params: Settings, inputs: ArtifactRef[]) => void) | undefined;
}

function SettingsPanel({ content, mode, params, schema, encodes, change }: {
  content: Copy; mode: ExtraMode; params: Settings; schema: ParamsSchema; encodes: string[]; change: (key: string, value: JsonValue) => void;
}) {
  const { paramLabels: labels, ui } = content;
  const id = useId();
  function visible(key: string) {
    switch (key) {
      case 'markAngle': case 'markSpacing': return params.markPosition === 'tiled';
      case 'padRatio': return params.padMode === 'ratio';
      case 'borderSize': return params.padMode === 'border';
      case 'padColor': return params.padFill === 'colour';
      case 'ratioWidth': case 'ratioHeight': return params.padMode === 'ratio' && params.padRatio === 'custom';
      case 'gridRows': case 'gridCols': return params.grid === 'custom';
      case 'outputQuality': return params.outputFormat !== 'image/png';
      default: return true;
    }
  }
  function field(key: string, spec: ParamSpec) {
    const value = params[key];
    const label = key === 'background' ? ui['extra.background'] : labels[key];
    if (spec.type === 'enum') {
      return <fieldset className="tool-options" key={key}>
        <legend>{label}</legend>
        {spec.values.map((option, index) => {
          const name = key === 'grid' && option === 'custom' ? ui['extra.gridCustom'] : labels[option];
          const description = `${id}-${key}-${index}`;
          return <label key={option} className="tool-option">
            <input type="radio" name={key} value={option} checked={value === option} aria-label={name} aria-describedby={description}
              disabled={key === 'outputFormat' && option !== 'auto' && !encodes.includes(option)}
              onChange={() => change(key, option)} />
            <span><strong>{name}</strong><span id={description}>{ui[`option.${key}.${option}`]}</span></span>
          </label>;
        })}
      </fieldset>;
    }
    if (spec.type === 'boolean') {
      return <CheckOption key={key} label={label!} checked={value === true} onChange={checked => change(key, checked)} />;
    }
    if (spec.type === 'number') {
      return <label key={key}>{label}<input type="number" min={spec.min} max={spec.max} step={spec.step}
        value={typeof value === 'number' ? value : ''}
        onChange={event => change(key, Number.isFinite(event.target.valueAsNumber) ? event.target.valueAsNumber : null)} /></label>;
    }
    if (key === 'markText') {
      return <label key={key}>{label}<input type="text" maxLength={spec.maxLength} value={String(value)}
        placeholder={ui['extra.placeholder']} autoComplete="off" spellCheck={false}
        onChange={event => change(key, event.target.value)} /></label>;
    }
    return <div key={key} className="extra-colour">
      <label>{label}<input type="color" value={isHexColour(value) ? value : spec.default}
        onChange={event => change(key, event.target.value)} /></label>
      <label>{ui['extra.hex']}<input type="text" value={String(value)} maxLength={spec.maxLength}
        spellCheck={false} autoComplete="off" onChange={event => change(key, event.target.value)} /></label>
    </div>;
  }
  return <div className="tool-controls" data-mode={mode}>{Object.entries(schema).filter(([key]) => visible(key)).map(([key, spec]) => field(key, spec))}</div>;
}

function validSettings(mode: ExtraMode, params: Settings, schema: ParamsSchema) {
  for (const [key, spec] of Object.entries(schema)) {
    const value = params[key];
    if (spec.type === 'number' && (typeof value !== 'number' || value < spec.min || value > spec.max)) return false;
    if (['markColor', 'padColor', 'background'].includes(key) && !isHexColour(value)) return false;
  }
  if (mode === 'watermark') return typeof params.markText === 'string' && !!cleanMarkText(params.markText);
  if (mode === 'pad') return params.padFill !== 'transparent' || params.outputFormat !== 'image/jpeg';
  if (mode === 'split' && params.grid === 'custom') return Number.isInteger(params.gridRows) && Number.isInteger(params.gridCols);
  return true;
}

export default function ExtraWorkspace({ host, mode, duration, scene, onAddFiles, onOptionsChange }: ExtraProps) {
  const content = resolveContent(host.manifest, host.locale);
  const { ui, errorMessages: errors } = content;
  const schema: ParamsSchema = extraOptions[mode];
  const [params, setParams] = useState<Settings>(() => Object.fromEntries(Object.entries(schema).map(([key, spec]) => [key, host.initialParams[key] ?? spec.default])));
  const [files, setFiles] = useState(host.inputs);
  const [selected, select] = useState<string>(host.inputs[0]!.id);
  const [encodes, setEncodes] = useState<string[]>();
  const [preview, setPreview] = useState<{ file: string; url?: string; failed?: boolean }>();
  const [result, setResult] = useState<OperationResult>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [changed, setChanged] = useState(false);
  const mounted = useRef(true), lock = useRef(false);
  const completed = useRef<OperationResult>(undefined);
  const previewQueue = useRef(Promise.resolve());
  const source = files.find(file => file.id === selected) ?? files[0]!;
  const action = mode === 'pad' && params.padMode === 'border' ? 'border' : mode;
  const supportsPreview = mode === 'watermark' || mode === 'grayscale' || mode === 'pad';
  const valid = validSettings(mode, params, schema);
  const canRun = valid && !!encodes && (params.outputFormat === 'auto' || encodes.includes(String(params.outputFormat))) && (mode !== 'stitch' || files.length >= 2);
  const showResult = result && !changed;
  const outputs = showResult ? result.outputs : [];
  const ready = outputs.length > 0;
  const tiles = mode === 'split' ? outputs.filter(ref => ref.type !== 'application/zip') : [];
  const skipped = showResult ? result.warnings?.filter(warning => warning.code !== 'scaled') ?? [] : [];
  const failureById = new Map(skipped.map(warning => [(warning.detail as { inputId?: string } | undefined)?.inputId, errors[warning.code]]));
  const details = showResult ? (result.summary as { files?: { inputId: string; outputId: string }[] })?.files ?? [] : [];
  const fileOutputs = new Map(details.map(file => [file.inputId, outputs.find(output => output.id === file.outputId)]));
  const message = (problem: unknown, fallback = 'internal-error') =>
    errors[(problem as { code?: string })?.code ?? fallback] ?? errors[fallback]!;

  useEffect(() => {
    mounted.current = true;
    void host.run('capabilities', { inputs: [], params: {} }).then(reply => {
      if (mounted.current) setEncodes((reply.summary as { encodes: string[] }).encodes);
    }).catch(problem => { if (mounted.current) setError(message(problem)); });
    return () => {
      mounted.current = false;
      for (const ref of completed.current?.outputs ?? []) void host.files.remove(ref.id);
    };
  }, [host]);

  useEffect(() => {
    onOptionsChange?.(mode, { ...params, mode }, files);
  }, [host, mode, params, files]);

  useEffect(() => {
    let stale = false;
    let url: string | undefined;
    setPreview(undefined);
    if (!supportsPreview || !canRun || busy) return;
    const timer = setTimeout(() => {
      previewQueue.current = previewQueue.current.then(async () => {
        if (stale) return;
        let ref: ArtifactRef | undefined;
        try {
          const next = await host.run('preview', { inputs: [source], params: { ...params, mode } });
          ref = next.outputs[0];
          if (stale || !ref) return;
          const bytes = await host.files.read(ref);
          if (stale) return;
          url = URL.createObjectURL(new Blob([new Uint8Array(bytes)], { type: ref.type }));
          setPreview({ file: source.id, url });
        } catch {
          if (!stale) setPreview({ file: source.id, failed: true });
        } finally {
          if (ref) await host.files.remove(ref.id).catch(() => {});
        }
      });
    }, 180);
    return () => {
      stale = true;
      clearTimeout(timer);
      if (url) URL.revokeObjectURL(url);
    };
  }, [host, source, mode, params, supportsPreview, canRun, busy]);

  async function apply() {
    if (lock.current || !canRun) return;
    lock.current = true;
    setBusy(true);
    setError('');
    setChanged(false);
    setResult(undefined);
    const previous = completed.current;
    completed.current = undefined;
    try {
      await Promise.all((previous?.outputs ?? []).map(ref => host.files.remove(ref.id)));
      const next = await host.run(mode, { inputs: files, params });
      if (!mounted.current) {
        await Promise.all(next.outputs.map(ref => host.files.remove(ref.id)));
        return;
      }
      completed.current = next;
      setResult(next);
    } catch (problem) {
      if (mounted.current) setError(message(problem));
    } finally {
      lock.current = false;
      if (mounted.current) setBusy(false);
    }
  }

  useEffect(() => {
    if (!changed || !result || !canRun || busy) return;
    const timer = setTimeout(() => { void apply(); }, 280);
    return () => clearTimeout(timer);
  }, [changed, result, params, files, canRun, busy]);

  async function download(file?: ArtifactRef) {
    if (lock.current) return;
    lock.current = true;
    setError('');
    let bundle: ArtifactRef | undefined;
    try {
      if (!file) {
        setBusy(true);
        bundle = (await host.run('bundle', { inputs: outputs, params: {} })).outputs[0];
      }
      const target = file ?? bundle;
      if (target && mounted.current) await host.download(target);
    } catch (problem) {
      if (mounted.current) setError(message(problem, 'export-failed'));
    } finally {
      if (bundle) await host.files.remove(bundle.id).catch(() => {});
      lock.current = false;
      if (!file && mounted.current) setBusy(false);
    }
  }

  function move(from: number, to: number) {
    if (busy || from === to || to < 0 || to >= files.length) return;
    const ordered = [...files];
    ordered.splice(to, 0, ordered.splice(from, 1)[0]!);
    setFiles(ordered);
    setChanged(true);
  }

  function remove(file: ArtifactRef) {
    if (files.length === 1) host.reset();
    else {
      setFiles(files.filter(ref => ref.id !== file.id));
      setChanged(true);
    }
  }

  const headline = busy ? ui.working : showResult ? skipped.length
    ? formatCount(ui, 'extra.batchSummary', outputs.length, { converted: outputs.length, skipped: skipped.length }, host.locale)
    : ui.editComplete : ui[`action.${action}`];
  const primary = ready ? mode === 'split' ? ui['extra.downloadZip'] : outputs.length > 1 ? ui.downloadAll : ui.download : ui[`buttonPlain.${action}`];
  const canAdd = onAddFiles && files.length < (mode === 'stitch' ? 30 : 50);
  const live = supportsPreview && preview?.file === source.id ? preview : undefined;
  const original = usePicture(host, source);
  const combined = mode === 'stitch' ? outputs[0] : undefined;
  const items: CardItem[] = files.map(file => {
    const output = fileOutputs.get(file.id);
    return {
      file,
      meta: [output ? changeLine(ui.sizeChange!, formatFileSize(file.bytes, host.locale), <b>{formatFileSize(output.bytes, host.locale)}</b>) : formatFileSize(file.bytes, host.locale)],
      status: failureById.get(file.id) ? <p role="status">{failureById.get(file.id)}</p> : undefined,
      extra: output && outputs.length > 1 ? <button className="secondary" type="button" disabled={busy} onClick={() => void download(output)}>{ui.downloadSelected}</button> : undefined,
    };
  });
  return <section className="workspace-result tool-layout image-workspace extra-images" data-testid="image-workspace" aria-label={ui.workspace}>
    <div className="tool-files">
      {mode === 'split' ? <>
        <ImageStrip file={source} locale={host.locale} other={ui.menuBadge!} changeLabel={ui.changeFile!} onChange={host.reset} />
        <figure className="image-editor-preview"><figcaption>{ui.before}</figcaption>{original?.url ? <img src={original.url} alt={`${ui.before}: ${source.name}`} /> : <p>{ui.previewLoading}</p>}</figure>
      </> : <>
        <div className="tool-files-heading">
          <h2>{formatCount(ui, 'inBox', files.length, undefined, host.locale)}</h2>
          {mode === 'stitch' ? <p>{ui['extra.reorder']}</p> : files.length > 1 && supportsPreview && <p>{ui.compareHint}</p>}
        </div>
        <ImageCards host={host} items={items} selected={supportsPreview ? source.id : undefined} onSelect={supportsPreview ? select : undefined} selectLabel={ui.select!}
          onRemove={remove} removeLabel={ui['extra.remove']!} removeSymbol={ui['extra.removeSymbol']!} busy={busy}
          onAdd={canAdd ? onAddFiles : undefined} addLabel={ui['extra.add']!}
          order={mode === 'stitch' ? { onMove: move, earlier: ui['extra.earlier']!, later: ui['extra.later']! } : undefined} />
        {mode === 'stitch' && files.length > 1 && <button className="secondary tool-sort" type="button" disabled={busy} onClick={() => {
          setFiles([...files].sort((a, b) => a.name.localeCompare(b.name, host.locale, { numeric: true })));
          setChanged(true);
        }}>{ui['extra.sort']}</button>}
        {supportsPreview && <div className="image-comparison">
          <figure><figcaption>{ui.before}<span className="muted"> {source.name} · {formatFileSize(source.bytes, host.locale)}</span></figcaption>{original?.url ? <img src={original.url} alt={`${ui.before}: ${source.name}`} /> : <p className="muted">{ui.previewLoading}</p>}</figure>
          <figure><figcaption>{ui.livePreview}</figcaption>{live?.url ? <img src={live.url} alt={ui.livePreview} /> : <p className="muted">{live?.failed && !failureById.has(source.id) ? ui['extra.previewFailed'] : ui.previewWorking}</p>}</figure>
        </div>}
        {live?.failed && !failureById.has(source.id) && <p role="status">{ui['extra.previewFailed']}</p>}
        {combined && <figure className="image-editor-preview"><figcaption>{ui['extra.result']}<span className="muted"> {combined.name} · {formatFileSize(combined.bytes, host.locale)}</span></figcaption><Picture host={host} file={combined} alt={`${ui['extra.result']}: ${combined.name}`} /></figure>}
      </>}
      {!!tiles.length && <section className="extra-tiles">
        <h2>{ui['extra.tiles']}</h2>
        <ul className="tool-file-cards">{tiles.map(tile => <li className="tool-file-card" key={tile.id}>
          <div className="tool-thumb"><Picture host={host} file={tile} /></div>
          <p className="tool-file-name" title={tile.name}>{tile.name}</p>
          <button className="secondary" type="button" disabled={busy} onClick={() => void download(tile)}>{ui.download}</button>
        </li>)}</ul>
      </section>}
    </div>
    <div className="tool-side">
      <div className="tool-side-body">
        <WorkspaceStrip scene={scene} headline={headline} reset={ui.reset} onReset={host.reset} finished={!!showResult}
          completion={ready && duration ? ui.done!.replace('{time}', duration) : undefined} />
        {showResult && <h3>{ui[`action.${action}`]}</h3>}
        {error && <p role="alert">{error}</p>}
        {showResult && result.warnings?.some(warning => warning.code === 'scaled') && <p role="status">{ui['extra.scaled']}</p>}
        <fieldset className="extra-settings" disabled={busy}>
          <legend className="sr-only">{ui.settings}</legend>
          <SettingsPanel content={content} mode={mode} schema={schema} params={params} encodes={encodes ?? []}
            change={(key, value) => { setParams(current => ({ ...current, [key]: value })); setChanged(true); }} />
        </fieldset>
      </div>
      <Foot outcome={<p className="step-outcome">{ready ? mode === 'split' ? ui['outcomePlain.split'] : ui['extra.edited']
          : mode === 'stitch' && files.length < 2 ? ui['extra.needTwo']
            : params.padFill === 'transparent' && params.outputFormat === 'image/jpeg' ? ui['extra.jpegClear'] : ui[`outcomePlain.${action}`]}</p>}
        lock={<PrivacyLine text={ui['extra.lock']!} />}>
        <button type="button" className="pdf-primary primary" disabled={busy || !ready && !canRun} onClick={() => {
          if (ready) void download(mode === 'split' ? outputs.find(ref => ref.type === 'application/zip') : outputs.length === 1 ? outputs[0] : undefined);
          else void apply();
        }}>{primary}</button>
      </Foot>
    </div>
  </section>;
}
