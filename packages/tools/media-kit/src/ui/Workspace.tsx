import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { fileBadge, formatCount, formatFileSize, resolveContent } from '@repo/core';
import { useCopy } from '../../../../../apps/web/src/locale-copy';
import type { ActionSpec, ArtifactRef, JsonValue, WorkspaceHost } from '@repo/core/contract';
import { gifLimits } from '../manifest';
import { FileStrip, Foot, PrivacyLine } from '../../../pdf-kit/src/ui/ToolLayout';

type Track = {
  kind: 'video' | 'audio' | 'subtitle';
  codec: string | null;
  width?: number;
  height?: number;
  sampleRate?: number;
  channels?: number;
};
type Inspection = { duration: number | null; container: string; tracks: Track[] };
type Capabilities = {
  encode: Record<string, boolean>;
  containers: Record<string, boolean>;
  audioDecode: boolean;
  audioExtract: boolean;
  video: Record<string, string | null>;
  videoDuration: number | null;
  compress: Record<string, string | null>;
  extract: Record<string, string | null>;
};
type Details = { info: Inspection } | { error: string };
type Result = {
  input: ArtifactRef; output?: ArtifactRef; actual?: { start: number; end: number };
  sizes?: { beforeBytes: number; afterBytes: number }; warnings?: string[]; error?: string;
};
type Props = {
  host: WorkspaceHost;
  action?: ActionSpec;
  scene?: ReactNode;
  duration?: string;
  onAddFiles?: () => void;
  onStateChange?: (state: 'idle' | 'working' | 'done' | 'error') => void;
  onOptionsChange?: (operation: string, params: Record<string, JsonValue>, inputs: ArtifactRef[]) => void;
};

const containers = ['mp4', 'mov', 'mkv', 'webm'];
const audioFormats = ['wav', 'flac', 'aac', 'opus'];
const videoFormats = ['mp4', 'webm'];
const heights = ['1080', '720', '480'];
const compressionQualities = ['low', 'medium', 'high'];
const extractionFormats = ['original', 'aac', 'opus'];

function time(seconds: number, precision = 1) {
  const scale = 10 ** precision;
  const ticks = Math.round(seconds * scale);
  const minutes = Math.floor(ticks / (60 * scale));
  const remainder = (ticks % (60 * scale)) / scale;
  return `${String(minutes).padStart(2, '0')}:${remainder.toFixed(precision).padStart(3 + precision, '0')}`;
}

function parseTime(value: string) {
  const match = /^(\d+):([0-5]\d)(\.\d+)?$/.exec(value.trim());
  return match ? Number(match[1]) * 60 + Number(match[2] + (match[3] ?? '')) : NaN;
}

function fields(code: string, catalog: Record<string, string>, values: Record<string, string | number>, locale: string) {
  return formatCount(catalog, code, 0, values, locale);
}

function Options({ name, values, label, labels, copy, value, onChange, disabled }: {
  name: string; values: string[]; label: string; labels: Record<string, string>; copy: Record<string, string>;
  value: string; onChange: (value: string) => void; disabled: boolean;
}) {
  const group = useId();
  return <fieldset className="tool-options" disabled={disabled}>
    <legend>{label}</legend>
    {values.map(option => <label className="tool-option" key={option}>
      <input type="radio" name={group} value={option} checked={option === value} onChange={() => onChange(option)} />
      <span><strong>{labels[option]}</strong><span>{copy[`${name === 'videoFormat' ? 'videoOption' : 'option'}.${option}`] ?? copy[`hint.${name}`]}</span></span>
    </label>)}
  </fieldset>;
}

/** Above this size the file is not copied into page memory for a preview; the choices and the work are unchanged. */
const previewBytes = 512 * 1024 * 1024;
function MediaPlayer({ host, file, video, player }: { host: WorkspaceHost; file: ArtifactRef; video: boolean; player: React.RefObject<HTMLVideoElement & HTMLAudioElement | null> }) {
  const [url, setUrl] = useState<string>();
  useEffect(() => {
    let ended = false, made: string | undefined;
    setUrl(undefined);
    if (file.bytes > previewBytes) return;
    void host.files.read(file).then(data => {
      if (ended) return;
      made = URL.createObjectURL(new Blob([new Uint8Array(data)], { type: file.type }));
      setUrl(made);
    }).catch(() => {});
    return () => { ended = true; if (made) URL.revokeObjectURL(made); };
  }, [host, file.id]);
  if (!url) return null;
  return video ? <video ref={player} className="media-player" src={url} controls preload="metadata" playsInline /> : <audio ref={player} className="media-player" src={url} controls preload="metadata" />;
}

export default function Workspace({ host, action, scene, duration, onAddFiles, onStateChange, onOptionsChange }: Props) {
  const { ui, paramLabels: labels, errorMessages } = resolveContent(host.manifest, host.locale);
  const message = (error: unknown) => errorMessages[(error as { code?: string })?.code ?? ''] ?? errorMessages['internal-error']!;
  const operation = action?.operation ?? 'remux';
  const [files, setFiles] = useState(host.inputs);
  const [details, setDetails] = useState<Record<string, Details>>({});
  const [probes, setProbes] = useState<{ key: string; values: Record<string, Capabilities> }>();
  const [container, setContainer] = useState(String(host.initialParams.container ?? 'mp4'));
  const [audioFormat, setAudioFormat] = useState(String(operation === 'extract-audio'
    ? extractionFormats.includes(String(host.initialParams.audioFormat)) ? host.initialParams.audioFormat : 'original'
    : host.initialParams.audioFormat ?? 'wav'));
  const [videoFormat, setVideoFormat] = useState(String(host.initialParams.videoFormat ?? action?.params.videoFormat ?? 'mp4'));
  const [maxHeight, setMaxHeight] = useState(String(host.initialParams.maxHeight ?? '720'));
  const [quality, setQuality] = useState(String(host.initialParams.quality ?? 'medium'));
  const [trimMode, setTrimMode] = useState(String(host.initialParams.mode ?? 'fast'));
  const [width, setWidth] = useState(String(host.initialParams.width ?? 480));
  const [fps, setFps] = useState(String(host.initialParams.fps ?? 10));
  const [progress, setProgress] = useState<number>();
  const [sampleRate, setRate] = useState(String(host.initialParams.sampleRate ?? 'keep'));
  const [channels, setChannels] = useState(String(host.initialParams.channels ?? 'keep'));
  const [start, setStart] = useState(time(Number(host.initialParams.start ?? 0), 3));
  const [end, setEnd] = useState<string | undefined>(() => Number(host.initialParams.end) ? time(Number(host.initialParams.end), 3) : undefined);
  const [results, setResults] = useState<Result[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const mounted = useRef(false);
  const player = useRef<HTMLVideoElement & HTMLAudioElement>(null);
  const { messages } = useCopy();
  useEffect(() => { mounted.current = true; return () => { mounted.current = false; }; }, []);

  useEffect(() => {
    let current = true;
    for (const file of files) {
      void host.run('inspect', { inputs: [file], params: {} }).then(
        result => { if (current) setDetails(previous => ({ ...previous, [file.id]: { info: result.summary as unknown as Inspection } })); },
        reason => { if (current) setDetails(previous => ({ ...previous, [file.id]: { error: message(reason) } })); },
      );
    }
    return () => { current = false; };
  }, [files, host]);

  const usesProbe = ['remux', 'extract-audio', 'audio-convert', 'trim', 'convert', 'compress', 'gif'].includes(operation);
  const probeKey = JSON.stringify([files.map(file => file.id), operation, sampleRate, channels, audioFormat === 'flac', operation === 'compress' ? quality : null]);
  useEffect(() => {
    if (!usesProbe) return;
    let current = true;
    const params = operation === 'audio-convert' ? { sampleRate, channels, audioFormat } :
      operation === 'compress' ? { quality } : {};
    void Promise.all(files.map(async file => {
      try {
        const { summary } = await host.run('capabilities', { inputs: [file], params });
        return [file.id, summary as unknown as Capabilities] as const;
      } catch { return undefined; }
    })).then(entries => {
      if (current) setProbes({ key: probeKey, values: Object.fromEntries(entries.filter(entry => entry !== undefined)) });
    });
    return () => { current = false; };
  }, [host, probeKey, usesProbe]);

  const fieldsFor = (code: string, values: Record<string, string | number>) => fields(code, ui, values, host.locale);
  const loading = files.some(file => !details[file.id]) || usesProbe && probes?.key !== probeKey;
  const inspected = files.flatMap(file => {
    const result = details[file.id];
    return result && 'info' in result ? [{ file, info: result.info }] : [];
  });
  const hasVideo = ({ info }: typeof inspected[number]) => info.tracks.some(track => track.kind === 'video');
  const hasAudio = ({ info }: typeof inspected[number]) => info.tracks.some(track => track.kind === 'audio');
  const available = probes?.key === probeKey ? probes.values : {};
  const relevant = inspected.filter(item => ['audio-convert', 'extract-audio'].includes(operation)
    ? hasAudio(item) : ['trim', 'remove-audio', 'convert', 'compress', 'gif'].includes(operation) ? hasVideo(item) : true);
  const probeFiles = relevant.filter(({ file }) => available[file.id]);
  const supported = (values: string[], test: (probe: Capabilities, value: string, info: Inspection) => boolean) =>
    values.filter(value => probeFiles.some(({ file, info }) => test(available[file.id]!, value, info)));
  const allowedContainers = supported(containers, (probe, value) => !!probe.containers[value]);
  const allowedAudio = operation === 'extract-audio'
    ? supported(extractionFormats, (probe, value) => value === 'original' ? probe.audioExtract : probe.extract?.[value] === null)
    : supported(audioFormats, (probe, value) => probe.audioDecode && !!probe.encode[value]);
  const allowedVideo = supported(videoFormats, (probe, value) => probe.video?.[value] === null);
  const allowedHeights = supported(heights, (probe, value) => probe.compress?.[value] === null);
  const allowedTrim = supported(['fast', 'exact'], (probe, value, info) =>
    value === 'fast' ? !!probe.containers[info.container] : probe.video?.exact === null);
  const pick = (allowed: string[], requested: string) => allowed.includes(requested) ? requested : allowed[0];
  const selectedContainer = pick(allowedContainers, container);
  const selectedAudio = operation === 'extract-audio' ? pick(allowedAudio, audioFormat) :
    allowedAudio.includes(audioFormat) ? audioFormat : undefined;
  const selectedVideo = pick(allowedVideo, videoFormat);
  const selectedHeight = pick(allowedHeights, maxHeight);
  const selectedTrim = pick(allowedTrim, trimMode);

  function reason(file: ArtifactRef, info: Inspection) {
    const probe = available[file.id];
    if (!usesProbe) return null;
    if (!probe) return 'input-unsupported';
    const refused = (code: string | null | undefined) => code === undefined ? 'codec-unavailable' : code;
    switch (operation) {
      case 'remux': return selectedContainer && probe.containers[selectedContainer] ? null : 'codec-not-allowed-in-container';
      case 'audio-convert': return !probe.audioDecode ? 'decode-unavailable' :
        selectedAudio && probe.encode[selectedAudio] ? null : 'audio-encode-unavailable';
      case 'extract-audio': return selectedAudio === 'original' ? probe.audioExtract ? null : 'codec-unavailable' :
        refused(probe.extract?.[selectedAudio ?? audioFormat]);
      case 'trim': return selectedTrim === 'fast' ? probe.containers[info.container] ? null : 'codec-not-allowed-in-container' :
        refused(probe.video?.exact);
      case 'convert': return refused(probe.video?.[selectedVideo ?? videoFormat]);
      case 'compress': return refused(probe.compress?.[selectedHeight ?? maxHeight]);
      case 'gif': return refused(probe.video?.gif);
      default: return null;
    }
  }
  const compatible = relevant.filter(({ file, info }) => reason(file, info) === null);
  const shortest = Math.min(...compatible.map(({ info, file }) =>
    (operation === 'gif' ? available[file.id]?.videoDuration : info.duration) ?? 0));
  const startSeconds = parseTime(start);
  const defaultEnd = operation === 'gif' ? Math.min(shortest, startSeconds + gifLimits.seconds) : shortest;
  const endSeconds = end === undefined ? defaultEnd : parseTime(end);
  const validTrim = Number.isFinite(startSeconds) && Number.isFinite(endSeconds) &&
    startSeconds < endSeconds && endSeconds <= shortest + 1e-7;
  const validGif = validTrim && endSeconds - startSeconds <= gifLimits.seconds + 1e-9 &&
    Number.isInteger(Number(width)) && Number(width) >= gifLimits.minWidth && Number(width) <= gifLimits.maxWidth &&
    Number(fps) >= gifLimits.minFps && Number(fps) <= gifLimits.maxFps;
  const range = {
    ...(Number.isFinite(startSeconds) ? { start: startSeconds } : {}),
    ...(Number.isFinite(endSeconds) ? { end: endSeconds } : {}),
  };
  let params: Record<string, JsonValue> = {};
  switch (operation) {
    case 'remux': params = { container: selectedContainer ?? container }; break;
    case 'audio-convert': params = { audioFormat: selectedAudio ?? audioFormat, sampleRate, channels }; break;
    case 'extract-audio': params = { audioFormat: selectedAudio ?? audioFormat }; break;
    case 'convert': params = { videoFormat: selectedVideo ?? videoFormat }; break;
    case 'compress': params = { maxHeight: selectedHeight ?? maxHeight, quality }; break;
    case 'trim': params = { mode: selectedTrim ?? trimMode, ...range }; break;
    case 'gif': params = { ...range, width: Number(width), fps: Number(fps) }; break;
  }
  const valid = compatible.length > 0 && (operation !== 'trim' || validTrim) && (operation !== 'gif' || validGif);
  const reasons = [...new Set(relevant.map(({ file, info }) => reason(file, info)).filter(code => code !== null))];
  const bytes = new Intl.NumberFormat(host.locale, { style: 'unit', unit: 'byte' });
  const optionKey = JSON.stringify(params);
  useEffect(() => { onOptionsChange?.(operation, params, files); }, [operation, optionKey, files]);

  function clearResults() {
    for (const result of results) if (result.output) void host.files.remove(result.output.id);
    setResults([]);
    setError('');
    onStateChange?.('idle');
  }

  function remove(file: ArtifactRef) {
    if (files.length === 1) { host.reset(); return; }
    clearResults();
    setFiles(files.filter(item => item.id !== file.id));
    void host.files.remove(file.id);
  }

  async function run() {
    setBusy(true);
    setProgress(undefined);
    setError('');
    const completed: Result[] = [];
    const candidates = new Set(compatible.map(({ file }) => file.id));
    for (const file of files) {
      if (!mounted.current) return;
      if (!candidates.has(file.id)) {
        const detail = details[file.id];
        completed.push({ input: file, error: detail && 'error' in detail ? detail.error :
          message({ code: detail && relevant.some(item => item.file.id === file.id) ? reason(file, detail.info) : 'input-unsupported' }) });
        continue;
      }
      try {
        const result = await host.run(operation, { inputs: [file], params }, ({ done, total }) => {
          if (mounted.current && done !== undefined && total) {
            setProgress((completed.length + Math.max(0, Math.min(1, done / total))) / files.length);
          }
        });
        completed.push({
          input: file, output: result.outputs[0]!,
          ...(operation === 'trim' && result.summary ? { actual: result.summary as NonNullable<Result['actual']> } : {}),
          ...(operation === 'compress' && result.summary ? { sizes: result.summary as NonNullable<Result['sizes']> } : {}),
          ...(result.warnings ? { warnings: result.warnings.map(warning => warning.code) } : {}),
        });
      } catch (reason) {
        completed.push({ input: file, error: message(reason) });
      }
    }
    if (mounted.current) {
      setResults(completed);
      setBusy(false);
      onStateChange?.(completed.some(result => result.output) ? 'done' : 'error');
    }
  }

  async function download(output: ArtifactRef) {
    try { await host.download(output); } catch (reason) { setError(message(reason)); }
  }

  const successful = results.flatMap(result => result.output ? [result.output] : []);
  const firstOutput = successful[0];
  const heading = busy ? ui.working : loading ? ui.inspecting : successful.length ? ui.ready : ui[`action.${operation}`];
  const optionProps = { labels, copy: ui, disabled: busy || loading };
  function about(file: ArtifactRef) {
    const detail = details[file.id];
    const result = results.find(item => item.input.id === file.id);
    return <>
      {detail && ('error' in detail ? <p role="alert">{detail.error}</p> : <>
        <p className="tool-file-meta">{fieldsFor('duration', { time: detail.info.duration === null ? ui.unknown! : time(detail.info.duration) })}</p>
        {detail.info.tracks.map((track, index) => {
          const codec = track.codec && ui[`codec.${/^pcm-|^[au]law$/.test(track.codec) ? 'pcm' : track.codec}`];
          return <p className="tool-file-meta" key={index}>{ui[track.kind]} · {codec || track.codec || ui.unknown}
            {track.width && track.height ? ` · ${fieldsFor('dimensions', { width: track.width, height: track.height })}` : ''}
            {track.channels && track.sampleRate ? ` · ${fieldsFor('audioDetails', { channels: track.channels, rate: track.sampleRate })}` : ''}
          </p>;
        })}
      </>)}
      {result?.actual && <p role="status">{fieldsFor('actualTrim', { start: time(result.actual.start, 3), end: time(result.actual.end, 3) })}</p>}
      {result?.sizes && <p role="status">{fieldsFor('compressedSizes', {
        before: bytes.format(result.sizes.beforeBytes), after: bytes.format(result.sizes.afterBytes),
      })}</p>}
      {result?.warnings?.map(code => <p key={code}>{ui[code]}</p>)}
      {result?.error && <p role="alert">{result.error}</p>}
      {result?.output && result.output.id !== firstOutput?.id && <button type="button" className="secondary"
        aria-label={fieldsFor('downloadFile', { name: result.output.name })} onClick={() => void download(result.output!)}>{ui.download}</button>}
    </>;
  }
  const single = files.length === 1 ? files[0] : undefined;
  const singleInfo = single && details[single.id] && 'info' in details[single.id]! ? (details[single.id] as { info: Inspection }).info : undefined;
  const picture = singleInfo?.tracks.find(track => track.kind === 'video' && track.width && track.height);
  const ranged = ['trim', 'gif'].includes(operation) && Number.isFinite(shortest) && shortest > 0;
  const setRange = (key: 'start' | 'end', seconds: number) => {
    clearResults();
    if (key === 'start') setStart(time(seconds, 3)); else setEnd(time(seconds, 3));
    if (player.current) player.current.currentTime = seconds;
  };
  return <section className="workspace-result tool-layout media-workspace" aria-label={ui[`action.${operation}`]}>
    <div className="tool-files">
      {single ? <>
        <FileStrip name={single.name} other={ui.menuBadge!} changeLabel={messages.changeFile} onChange={() => host.reset()}
          meta={[...(singleInfo ? [time(singleInfo.duration ?? 0)] : []), ...(picture ? [fieldsFor('dimensions', { width: picture.width!, height: picture.height! })] : []), formatFileSize(single.bytes, host.locale)].join(messages.selectionSeparator)} />
        <div className="media-pane">
          <MediaPlayer host={host} file={single} video={!!singleInfo?.tracks.some(track => track.kind === 'video')} player={player} />
          {ranged && <div className="media-range" aria-hidden="true">
            <div className="media-track"><span style={{ left: `${Math.max(0, Math.min(100, startSeconds / shortest * 100))}%`, right: `${Math.max(0, Math.min(100, 100 - endSeconds / shortest * 100))}%` }} /></div>
            <input type="range" tabIndex={-1} min={0} max={shortest} step={0.1} value={Number.isFinite(startSeconds) ? Math.min(startSeconds, shortest) : 0} disabled={busy} onChange={event => setRange('start', event.target.valueAsNumber)} />
            <input type="range" tabIndex={-1} min={0} max={shortest} step={0.1} value={Number.isFinite(endSeconds) ? Math.min(endSeconds, shortest) : shortest} disabled={busy} onChange={event => setRange('end', event.target.valueAsNumber)} />
            <p className="media-times"><span>{time(0)}</span><span>{Number.isFinite(startSeconds) ? time(startSeconds) : ''} – {Number.isFinite(endSeconds) ? time(endSeconds) : ''}</span><span>{time(shortest)}</span></p>
          </div>}
          <div className="media-about">{about(single)}</div>
        </div>
        {onAddFiles && files.length < host.manifest.accepts.maxFiles && <button type="button" className="text-button tool-sort" disabled={busy || loading} onClick={onAddFiles}>{ui.addFiles}</button>}
      </> : <>
        <div className="tool-files-heading"><h2>{formatCount(ui, 'files', files.length, {}, host.locale)}</h2></div>
        <ul className="tool-file-cards">
          {files.map(file => {
            const badge = fileBadge(file.name, ui.menuBadge!);
            return <li className="tool-file-card" key={file.id}>
              <span className="tool-thumb" aria-hidden="true"><span className={`type-badge type-${badge.kind}`}>{badge.label}</span></span>
              <strong className="tool-file-name" title={file.name}>{file.name}</strong>
              <button type="button" className="tool-remove secondary" aria-label={fieldsFor('removeFile', { name: file.name })}
                disabled={busy || loading} onClick={() => remove(file)}><span aria-hidden="true">×</span></button>
              <p className="tool-file-meta">{formatFileSize(file.bytes, host.locale)}</p>
              {about(file)}
            </li>;
          })}
          {onAddFiles && files.length < host.manifest.accepts.maxFiles && <li className="tool-add-cell"><button type="button" className="tool-file-add secondary" disabled={busy || loading} onClick={onAddFiles}><span aria-hidden="true">+</span>{ui.addFiles}</button></li>}
        </ul>
      </>}
    </div>
    <div className="tool-side">
      <div className="tool-side-body">
        <div className="workspace-heading">{scene}<div><h2 role="status">{heading}</h2>{duration && <p className="muted">{duration}</p>}</div>
          <button type="button" className="text-button" onClick={() => host.reset()}>{busy ? ui.cancel : ui.reset}</button>
        </div>
        <div className="tool-controls">
          {operation === 'remux' && !loading && <>
            <Options {...optionProps} name="container" label={labels.container!} values={allowedContainers} value={selectedContainer ?? ''} onChange={value => { clearResults(); setContainer(value); }} />
            {allowedContainers.length < containers.length && <p>{ui['missing.containers']}</p>}
          </>}
          {operation === 'convert' && !loading && <>
            <Options {...optionProps} name="videoFormat" label={labels.videoFormat!} values={allowedVideo} value={selectedVideo ?? ''} onChange={value => { clearResults(); setVideoFormat(value); }} />
            {videoFormats.filter(format => !allowedVideo.includes(format)).map(format => {
              const code = probeFiles.map(({ file }) => available[file.id]?.video?.[format]).find(Boolean);
              return code && <p key={format}>{format === 'mp4' && code === 'audio-encode-unavailable'
                ? ui['missing.mp4Audio'] : fieldsFor('missing.video', { format: labels[format]!, reason: message({ code }) })}</p>;
            })}
          </>}
          {operation === 'compress' && <>
            {!loading && <Options {...optionProps} name="maxHeight" label={labels.maxHeight!} values={allowedHeights} value={selectedHeight ?? ''} onChange={value => { clearResults(); setMaxHeight(value); }} />}
            {!loading && allowedHeights.length > 0 && allowedHeights.length < heights.length && <p>{ui['missing.heights']}</p>}
            <Options {...optionProps} name="quality" label={labels.quality!} values={compressionQualities} value={quality} onChange={value => { clearResults(); setQuality(value); }} />
          </>}
          {operation === 'trim' && !loading && <>
            <Options {...optionProps} name="mode" label={labels.mode!} values={allowedTrim} value={selectedTrim ?? ''} onChange={value => { clearResults(); setTrimMode(value); }} />
            {!allowedTrim.includes('exact') && allowedTrim.includes('fast') && <p>{ui['missing.trim']}</p>}
          </>}
          {['trim', 'gif'].includes(operation) && <>
            <label>{labels.start}<input type="text" value={start} disabled={busy} onChange={event => { clearResults(); setStart(event.target.value); }} /></label>
            <label>{labels.end}<input type="text" value={end ?? (Number.isFinite(defaultEnd) ? time(defaultEnd, 3) : '')} disabled={busy} onChange={event => { clearResults(); setEnd(event.target.value); }} /></label>
            <p>{ui.timeHint}</p>
            {!loading && operation === 'trim' && compatible.length > 0 && !validTrim && <p role="alert">{ui.invalidTrim}</p>}
          </>}
          {operation === 'gif' && <>
            <label>{labels.width}<input type="number" min={gifLimits.minWidth} max={gifLimits.maxWidth} value={width} disabled={busy} onChange={event => { clearResults(); setWidth(event.target.value); }} /></label>
            <label>{labels.fps}<input type="number" min={gifLimits.minFps} max={gifLimits.maxFps} step="any" value={fps} disabled={busy} onChange={event => { clearResults(); setFps(event.target.value); }} /></label>
            <p>{ui.gifHint}</p>
            {!loading && compatible.length > 0 && !validGif && <p role="alert">{message({ code: 'gif-limit' })}</p>}
          </>}
          {['audio-convert', 'extract-audio'].includes(operation) && !loading && <>
            <Options {...optionProps} name="audioFormat" label={labels.audioFormat!} values={allowedAudio} value={selectedAudio ?? ''} onChange={value => { clearResults(); setAudioFormat(value); }} />
            {operation === 'extract-audio' && allowedAudio.length < extractionFormats.length && <p>{ui['missing.audioFormats']}</p>}
            {operation === 'audio-convert' && allowedAudio.length < audioFormats.length && <p>{ui['missing.encoders']}</p>}
            {operation === 'audio-convert' && probeFiles.some(({ file }) => !available[file.id]?.audioDecode) && <p>{ui['missing.decoder']}</p>}
          </>}
          {operation === 'audio-convert' && <>
            <Options {...optionProps} name="sampleRate" label={labels.sampleRate!} values={['keep', '48000', '44100', '16000']} value={sampleRate} onChange={value => { clearResults(); setRate(value); }} />
            <Options {...optionProps} name="channels" label={labels.channels!} values={['keep', 'mono', 'stereo']} value={channels} onChange={value => { clearResults(); setChannels(value); }} />
          </>}
          {!loading && !compatible.length && (reasons.length ? reasons : ['input-unsupported']).map(code =>
            <p role="alert" key={code}>{message({ code })}</p>)}
          {busy && <>
            <p role="status">{ui.keepOpen}</p>
            <progress aria-label={ui.progress} max={1} value={progress} />
          </>}
          {error && <p role="alert">{error}</p>}
        </div>
      </div>
      <Foot outcome={<p className="step-outcome">{ui[`outcome.${operation}`]}</p>} lock={<PrivacyLine text={ui.privacy!} />}>
        <button type="button" className="pdf-primary primary" disabled={busy || loading || !valid}
          aria-label={firstOutput && successful.length > 1 ? fieldsFor('downloadFile', { name: firstOutput.name }) : undefined}
          onClick={() => { if (firstOutput) void download(firstOutput); else void run(); }}>{firstOutput ? ui.download : ui[`button.${operation}`]}</button>
      </Foot>
    </div>
  </section>;
}
