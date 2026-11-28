import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { formatCount, formatFileSize, resolveContent, resolveParams } from '@repo/core';
import { BadgeCards, FileStrip, Foot, PrivacyLine } from '../../../pdf-kit/src/ui/ToolLayout';
import { ImageCards } from '../../../image-convert/src/ui/Layout';
import { Outcome } from '../../../image-convert/src/ui/Guide';
import { useCopy } from '../../../../../apps/web/src/locale-copy';
import type { ActionSpec, ArtifactRef, JsonValue, ToolContent, WorkspaceHost } from '@repo/core/contract';

type Settings = Record<string, JsonValue>;
type Code = { text: string; format: string };
type Props = { host: WorkspaceHost; action?: ActionSpec; scene?: ReactNode; duration?: string };

function Choice({ id, value, labels, values, onChange, disabled }: {
  id: string; value: JsonValue | undefined; labels: Record<string, string>; values: readonly string[];
  onChange(value: string): void; disabled?: boolean;
}) {
  return <label>{labels[id]}<select value={String(value)} disabled={disabled} onChange={event => onChange(event.target.value)}>
    {values.map(option => <option key={option} value={option}>{labels[option]}</option>)}
  </select></label>;
}

function MakeOptions({ settings, change, content, disabled }: {
  settings: Settings; change(id: string, value: JsonValue): void; content: ToolContent; disabled?: boolean;
}) {
  const labels = content.paramLabels;
  return <>
    <Choice id="qrFormat" labels={labels} values={['png', 'svg']} value={settings.qrFormat} onChange={value => change('qrFormat', value)} disabled={disabled ?? false} />
    <Choice id="ecc" labels={labels} values={['L', 'M', 'Q', 'H']} value={settings.ecc} onChange={value => change('ecc', value)} disabled={disabled ?? false} />
    <label>{labels.qrSize}<input type="number" min={128} max={4096} step={1} required value={String(settings.qrSize)} disabled={disabled} onChange={event => change('qrSize', event.target.value === '' ? '' : event.target.valueAsNumber)} /></label>
    <div className="qr-colors">
      {['dark', 'light'].map(id => <label key={id}>{labels[id]}<input type="color" value={String(settings[id])} disabled={disabled} onChange={event => change(id, event.target.value)} /></label>)}
    </div>
  </>;
}

function errorText(content: ToolContent, error: unknown) {
  return content.errorMessages[(error as { code?: string })?.code ?? ''] ?? content.errorMessages['invalid-options'];
}

function Panel({ title, content, scene, duration, children, controls, button, error, onClick, disabled, outcome, onReset }: {
  title: string; content: ToolContent; scene?: ReactNode; duration?: string | undefined;
  children: ReactNode; controls: ReactNode; button: string; error?: string | undefined;
  onClick(): void; disabled?: boolean; outcome: string; onReset?: (() => void) | undefined;
}) {
  return <section className="workspace-result tool-layout qr-workspace">
    <div className="tool-files qr-results">{children}</div>
    <div className="tool-side">
      <div className="tool-side-body">
        <div className="workspace-heading">{scene}<div><h2>{title}</h2>{duration && <p className="muted">{duration}</p>}</div>{onReset && <button className="text-button" type="button" onClick={onReset}>{content.ui.reset}</button>}</div>
        <div className="tool-controls">{controls}</div>
        {error && <p role="alert">{error}</p>}
      </div>
      <Foot outcome={<Outcome text={outcome} />} lock={<PrivacyLine text={content.ui.privacy!} />}>
        <button className="primary pdf-primary" type="button" disabled={disabled} onClick={onClick}>{button}</button>
      </Foot>
    </div>
  </section>;
}

function Generator({ host, action, scene, duration, content }: Props & { content: ToolContent }) {
  const ui = content.ui;
  const schema = host.manifest.operations.find(operation => operation.id === 'generate')!.params;
  const [settings, setSettings] = useState(() => resolveParams(schema, host.initialParams));
  const [preview, setPreview] = useState<{ settings: Settings; url: string; ref: ArtifactRef }>();
  const [failure, setFailure] = useState<{ settings: Settings; message: string | undefined }>();
  const [downloading, setDownloading] = useState(false);
  const text = String(settings.text);
  const validSize = Number.isInteger(settings.qrSize) && Number(settings.qrSize) >= 128 && Number(settings.qrSize) <= 4096;
  const current = preview?.settings === settings ? preview : undefined;
  const error = failure?.settings === settings ? failure.message : undefined;

  useEffect(() => {
    if (!text.length || !validSize) return;
    let disposed = false;
    let ref: ArtifactRef | undefined;
    let url: string | undefined;
    const timer = setTimeout(() => {
      void (async () => {
        try {
          const result = await host.run('generate', { inputs: [], params: settings });
          ref = result.outputs[0]!;
          if (disposed) { await host.files.remove(ref.id); return; }
          const bytes = await host.files.read(ref);
          if (disposed) return;
          url = URL.createObjectURL(new Blob([new Uint8Array(bytes)], { type: ref.type }));
          setPreview({ settings, url, ref });
        } catch (cause) {
          if (!disposed) setFailure({ settings, message: errorText(content, cause) });
        }
      })();
    }, 240);
    return () => {
      disposed = true;
      clearTimeout(timer);
      if (url) URL.revokeObjectURL(url);
      if (ref) void host.files.remove(ref.id);
    };
  }, [host, settings, text, validSize, content]);

  function change(id: string, value: JsonValue) {
    setSettings(previous => ({ ...previous, [id]: value }));
    setFailure(undefined);
  }

  async function download() {
    if (!current || downloading) return;
    setDownloading(true);
    setFailure(undefined);
    try { await host.download(current.ref); }
    catch { setFailure({ settings, message: ui.downloadError }); }
    finally { setDownloading(false); }
  }

  const busy = text.length > 0 && validSize && !current && !error;
  return <Panel title={ui[`action.${action?.id ?? 'generate'}`]!} content={content} scene={scene} duration={current ? duration : undefined}
    button={ui.download!} onClick={() => void download()} disabled={!current || downloading} error={error} outcome={ui['outcome.generate']!}
    controls={<>
      <label>{content.paramLabels.text}<textarea autoComplete="off" rows={4} maxLength={2000} value={text} disabled={downloading} onChange={event => change('text', event.target.value)} /></label>
      <MakeOptions settings={settings} change={change} content={content} disabled={downloading} />
    </>}>
    <div className="qr-preview" aria-busy={busy}>
      {current ? <img src={current.url} alt={ui.preview} /> :
        <p className="muted" role="status">{!text ? ui.previewEmpty : busy ? ui.working : !validSize ? content.errorMessages['invalid-options'] : ui.preview}</p>}
    </div>
  </Panel>;
}

function FilesWorkspace({ host, action, scene, duration, content }: Props & { content: ToolContent }) {
  const { messages } = useCopy();
  const ui = content.ui;
  const isList = action?.operation === 'generate-list';
  const operation = isList ? 'generate-list' : 'read';
  const schema = host.manifest.operations.find(item => item.id === operation)!.params;
  const [settings, setSettings] = useState(() => resolveParams(schema, host.initialParams));
  const [result, setResult] = useState<{ output: ArtifactRef; codes: Code[]; skipped: number }>();
  const [error, setError] = useState<string>();
  const [busy, setBusy] = useState(false);

  function change(id: string, value: JsonValue) {
    if (result) void host.files.remove(result.output.id);
    setResult(undefined);
    setError(undefined);
    setSettings(previous => ({ ...previous, [id]: value }));
  }

  async function run() {
    setBusy(true);
    setError(undefined);
    try {
      if (result) { await host.download(result.output); return; }
      const run = await host.run(operation, { inputs: host.inputs, params: settings });
      const summary = run.summary as { codes?: Code[]; skipped?: number };
      setResult({ output: run.outputs[0]!, codes: summary.codes ?? [], skipped: summary.skipped ?? 0 });
    } catch (cause) {
      setError(result ? ui.downloadError : errorText(content, cause));
    } finally {
      setBusy(false);
    }
  }

  const hasLinks = result?.codes.some(({ text }) => /^\s*(?:[a-z][a-z\d+.-]*:\/\/|mailto:|www\.)/i.test(text));
  const button = busy ? ui.working : isList ? result ? ui.downloadZip : ui.listButton : result ? ui.downloadCsv : ui.readButton;
  return <Panel title={ui[`action.${action?.id ?? 'read-qr'}`]!} content={content} scene={scene} duration={result ? duration : undefined}
    button={button!} onClick={() => void run()} disabled={busy || isList && settings.qrSize === ''} error={error}
    outcome={isList ? ui.listOutcome! : ui['outcome.read']!} onReset={host.reset}
    controls={<>
      {isList ? <MakeOptions settings={settings} change={change} content={content} disabled={busy} /> :
        <Choice id="codeKinds" labels={content.paramLabels} values={['all', 'qr', 'barcodes']} value={settings.codeKinds} onChange={value => change('codeKinds', value)} disabled={busy} />}
    </>}>
    {host.inputs.length > 1
      ? isList ? <BadgeCards other={ui.menuBadge!} busy={busy} items={host.inputs.map(file => ({ id: file.id, name: file.name, meta: [formatFileSize(file.bytes, host.locale)] }))} />
        : <ImageCards host={host} items={host.inputs.map(file => ({ file, meta: [formatFileSize(file.bytes, host.locale)] }))} selectLabel="" removeLabel="" removeSymbol="" busy={busy} addLabel="" />
      : host.inputs[0] && <FileStrip name={host.inputs[0].name} other={ui.menuBadge!} meta={formatFileSize(host.inputs[0].bytes, host.locale)} changeLabel={messages.changeFile} onChange={host.reset} />}
    {isList ? result?.skipped ? <p>{formatCount(ui, 'skipped', result.skipped, { skipped: result.skipped }, host.locale)}</p> : null :
      <div className="qr-readout" aria-live="polite">
        {hasLinks && <p>{ui.linkWarning}</p>}
        {result?.codes.length ? <ul>{result.codes.map((code, index) => <li key={index}>
          <span className="muted">{code.format}</span>
          <p className="qr-decoded" dir="auto">{code.text}</p>
        </li>)}</ul> : <p>{result ? ui.noCodes : ui.readEmpty}</p>}
      </div>}
  </Panel>;
}

export default function Workspace(props: Props) {
  const content = useMemo(() => resolveContent(props.host.manifest, props.host.locale), [props.host.manifest, props.host.locale]);
  return props.action?.operation === 'generate' ? <Generator {...props} content={content} /> : <FilesWorkspace {...props} content={content} />;
}
