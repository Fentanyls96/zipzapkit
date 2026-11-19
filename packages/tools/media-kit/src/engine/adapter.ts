// All Mediabunny input, output and codec APIs are kept here.
import {
  ADTS, FLAC, MATROSKA, MP3, MP4, OGG, QTFF, WAVE, WEBM,
  CanvasSink, Conversion, CustomSource, EncodedAudioPacketSource, EncodedPacketSink, Input, Output, StreamTarget,
  FlacOutputFormat, MkvOutputFormat, MovOutputFormat, Mp3OutputFormat, Mp4OutputFormat,
  OggOutputFormat, WavOutputFormat, WebMOutputFormat, PCM_AUDIO_CODECS,
  canDecode, canEncodeAudio,
  type AudioCodec, type InputAudioTrack, type InputFormat, type InputTrack, type InputVideoTrack, type OutputFormat, type ConversionAudioOptions, type ConversionVideoOptions, type StreamTargetChunk,
} from 'mediabunny';
import type { ArtifactRef, EngineContext, JsonValue, OperationResult } from '@repo/core/contract';
import { hasPositionedWrites } from '@repo/core/runtime';
import { gifLimits } from '../manifest.js';
import { encodeGif } from './gif.js';
import { audioPlan, canEncodeInBrowser, checkGif, encoderSettings, videoFamily, videoPlan,
  type AudioSettings, type Quality, type VideoFormat } from './transcode.js';

const nameFor = new Map<InputFormat, string>([
  [MP4, 'mp4'], [QTFF, 'mov'], [MATROSKA, 'mkv'], [WEBM, 'webm'], [WAVE, 'wav'],
  [FLAC, 'flac'], [MP3, 'mp3'], [ADTS, 'aac'], [OGG, 'ogg'],
]);
const formats = [...nameFor.keys()];
const containers = {
  mp4: () => new Mp4OutputFormat({ fastStart: false }),
  mov: () => new MovOutputFormat({ fastStart: false }),
  mkv: () => new MkvOutputFormat({ appendOnly: false }),
  webm: () => new WebMOutputFormat({ appendOnly: false }),
};
const pcm = new Set<string>(PCM_AUDIO_CODECS);
// The pinned libFLAC extension lists the rates it accepts before registration.
const flacRates = new Set([8000, 16000, 22050, 24000, 32000, 44100, 48000, 88200, 96000, 176400, 192000]);
const runtime = globalThis as unknown as {
  WritableStream: new (sink: { write(chunk: StreamTargetChunk): Promise<void> }) => ConstructorParameters<typeof StreamTarget>[0];
};

export type Container = keyof typeof containers;
export type { AudioSettings, VideoFormat, Quality } from './transcode.js';
type ExportJob = { operation: 'remux'; container: Container }
  | { operation: 'trim'; mode: 'fast' | 'exact'; start: number; end: number }
  | { operation: 'convert'; videoFormat: VideoFormat }
  | { operation: 'compress'; maxHeight: number; quality: Quality }
  | { operation: 'extract-audio'; audioFormat: 'original' | 'aac' | 'opus' }
  | { operation: 'remove-audio' }
  | ({ operation: 'audio-convert' } & AudioSettings);

function poll(ctx: EngineContext) {
  if (ctx.signal.aborted) throw { code: 'cancelled' };
}

function source(ref: ArtifactRef, ctx: EngineContext, inspect = false) {
  const files = ctx.files as EngineContext['files'] & {
    readRange?: (ref: ArtifactRef, position: number, length: number) => Promise<Uint8Array>;
  };
  const readRange = files.readRange?.bind(files);
  let fallback: Promise<Uint8Array> | undefined;
  return new Input({ formats, source: new CustomSource({
    getSize: () => ref.bytes,
    prefetchProfile: inspect ? 'none' : 'fileSystem',
    async read(start, end) {
      poll(ctx);
      const bytes = readRange
        ? await readRange(ref, start, end - start)
        : (await (fallback ??= files.read(ref))).subarray(start, end);
      poll(ctx);
      return bytes;
    },
  }) });
}

function errorFor(error: unknown, ctx: EngineContext, otherwise: string) {
  const code = (error as { code?: string } | undefined)?.code;
  if (ctx.signal.aborted) return { code: 'cancelled' };
  return { code: code && ['cancelled', 'storage-required', 'decode-unavailable', 'audio-encode-unavailable',
    'video-encode-unavailable', 'codec-unavailable', 'gif-limit', 'input-unsupported',
    'codec-not-allowed-in-container', 'invalid-options', 'file-unavailable', 'file-not-found'].includes(code)
    ? code === 'file-not-found' ? 'file-unavailable' : code : otherwise };
}

export async function inspect(ref: ArtifactRef, ctx: EngineContext): Promise<OperationResult> {
  const input = source(ref, ctx, true);
  try {
    const format = await input.getFormat();
    const tracks = await input.getTracks();
    if (!tracks.some(track => track.isVideoTrack() || track.isAudioTrack())) throw { code: 'input-unsupported' };
    const details = await Promise.all(tracks.map(async (track): Promise<JsonValue> => {
      const codec = await track.getCodec();
      if (track.isVideoTrack()) return {
        kind: 'video', codec, width: await track.getDisplayWidth(), height: await track.getDisplayHeight(),
      };
      if (track.isAudioTrack()) return {
        kind: 'audio', codec, sampleRate: await track.getSampleRate(), channels: await track.getNumberOfChannels(),
      };
      return { kind: 'subtitle', codec };
    }));
    // Some elementary streams lack a duration header. Their demuxers can seek
    // to packet headers without returning the encoded samples.
    const duration = await input.getDurationFromMetadata() ?? await input.computeDuration();
    const summary: Record<string, JsonValue> = {
      duration: Number.isFinite(duration) ? duration : null, container: nameFor.get(format)!, tracks: details,
    };
    const video = tracks.find(track => track.isVideoTrack());
    if (video && (format === MP4 || format === QTFF)) {
      const sink = new EncodedPacketSink(video);
      const keyframes: number[] = [];
      let key = await sink.getFirstKeyPacket({ metadataOnly: true });
      // Keep the inspection response small, even for very long recordings.
      while (key && keyframes.length < 10_000) {
        poll(ctx);
        keyframes.push(key.timestamp);
        key = await sink.getNextKeyPacket(key, { metadataOnly: true });
      }
      if (!key) summary.keyframes = keyframes.sort((a, b) => a - b);
    }
    poll(ctx);
    return { outputs: [], summary };
  } catch (error) { throw errorFor(error, ctx, 'input-unsupported'); }
  finally { input.dispose(); }
}

let flacReady: Promise<void> | undefined;
export function prepareFlacEncoder() {
  return flacReady ??= import('@mediabunny/flac-encoder').then(({ registerFlacEncoder }) => {
    registerFlacEncoder();
  }).catch(error => { flacReady = undefined; throw error; });
}

// WAVE stores multi-byte PCM little-endian and 8-bit PCM unsigned.
function waveCodec(codec: AudioCodec): AudioCodec {
  if (codec === 'pcm-s8') return 'pcm-u8';
  return pcm.has(codec) ? codec.replace(/be$/, '') as AudioCodec : codec;
}

async function copyPcmToWave(track: InputAudioTrack, codec: AudioCodec, output: Output, ctx: EngineContext) {
  const wavCodec = waveCodec(codec);
  const source = new EncodedAudioPacketSource(wavCodec);
  const sampleRate = await track.getSampleRate();
  const numberOfChannels = await track.getNumberOfChannels();
  output.addAudioTrack(source);
  await output.start();
  const sink = new EncodedPacketSink(track);
  const first = await sink.getFirstPacket();
  if (!first) throw { code: 'input-unsupported' };
  const width = Number(codec.match(/\d+/)?.[0]) / 8;
  const decoderConfig = { codec: wavCodec, sampleRate, numberOfChannels };
  for await (const packet of sink.packets(first)) {
    poll(ctx);
    const data = packet.data.slice();
    if (data.length % width) throw { code: 'input-unsupported' };
    for (let i = 0; i < data.length; i += width) {
      if (width === 1) data[i] = data[i]! ^ 128;
      else data.subarray(i, i + width).reverse();
    }
    await source.add(packet.clone({ data, timestamp: packet.timestamp - first.timestamp }), { decoderConfig });
  }
  source.close();
  await output.finalize();
}

function audioDestination(codec: AudioCodec | null | undefined) {
  switch (codec) {
    case 'aac': return { format: containers.mp4(), ext: 'm4a', type: 'audio/mp4' };
    case 'opus': return { format: new OggOutputFormat(), ext: 'ogg', type: 'audio/ogg' };
    case 'vorbis': return { format: new OggOutputFormat() };
    case 'mp3': return { format: new Mp3OutputFormat() };
    case 'flac': return { format: new FlacOutputFormat() };
    default: return codec && pcm.has(codec) ? { format: new WavOutputFormat() } : undefined;
  }
}

async function fits(format: OutputFormat, tracks: InputTrack[]) {
  const codecs = format.getSupportedCodecs();
  const counts = format.getSupportedTrackCounts();
  const videoCount = tracks.filter(track => track.isVideoTrack()).length;
  const audioCount = tracks.length - videoCount;
  return tracks.length > 0 && tracks.length <= counts.total.max &&
    videoCount <= counts.video.max && audioCount <= counts.audio.max &&
    (await Promise.all(tracks.map(track => track.getCodec()))).every(codec => codec !== null && codecs.includes(codec));
}

async function videoExportPlan(tracks: InputTrack[], container: Container, quality: Quality, height?: number, exact = false) {
  const video = new Map<InputVideoTrack, ConversionVideoOptions>();
  const audio = new Map<InputAudioTrack, ConversionAudioOptions>();
  if (!tracks.some(track => track.isVideoTrack())) throw { code: 'input-unsupported' };
  const format = videoFamily(container);
  const counts = containers[container]().getSupportedTrackCounts();
  if (tracks.length > counts.total.max) throw { code: 'codec-not-allowed-in-container' };
  for (const track of tracks) {
    if (track.isVideoTrack()) video.set(track, await videoPlan(track, format, quality, height));
    if (track.isAudioTrack()) audio.set(track, await audioPlan(track, format === 'webm' ? 'opus' : 'aac', exact));
  }
  if (video.size > counts.video.max || audio.size > counts.audio.max) throw { code: 'codec-not-allowed-in-container' };
  return { video, audio };
}

async function refusal(check: Promise<unknown>) {
  try { await check; return null; }
  catch (error) { return (error as { code?: string }).code ?? 'codec-unavailable'; }
}

export async function capabilities(ref: ArtifactRef | undefined, settings: AudioSettings & { quality: Quality }, ctx: EngineContext, prepareFlac: boolean): Promise<OperationResult> {
  const input = ref && source(ref, ctx, true);
  try {
    const tracks = (input ? await input.getTracks() : []).filter(track => track.isVideoTrack() || track.isAudioTrack());
    const audio = await (input ? input.getPrimaryAudioTrack() : undefined);
    const codec = audio ? await audio.getCodec() : null;
    const inputContainer = input && nameFor.get(await input.getFormat())!;
    const video = input && await input.getPrimaryVideoTrack();
    const config = await encoderSettings(audio ?? undefined, settings);
    const flac = prepareFlac
      ? await prepareFlacEncoder().then(() => canEncodeAudio('flac', config)).catch(() => false)
      : config.numberOfChannels >= 1 && config.numberOfChannels <= 8 && flacRates.has(config.sampleRate);
    const [wav, aac, opus, decode, allowedContainers, audioDecode] = await Promise.all([
      canEncodeAudio('pcm-s16', config).catch(() => false),
      canEncodeInBrowser('aac', config), canEncodeInBrowser('opus', config),
      Promise.all((['avc', 'hevc', 'vp8', 'vp9', 'av1', 'aac', 'opus', 'mp3', 'vorbis', 'flac', 'pcm-s16'] as const)
        .map(async value => [value, await canDecode(value).catch(() => false)] as const)),
      Promise.all(Object.entries(containers).map(async ([id, make]) => [id, !ref || await fits(make(), tracks)] as const)),
      audio ? audio.canDecode().catch(() => false) : Promise.resolve(false),
    ]);
    const extract = audioDestination(codec);
    const [mp4, webm, exact, gif, compress, extractAac, extractOpus] = await Promise.all([
      refusal(videoExportPlan(tracks, 'mp4', 'high')),
      refusal(videoExportPlan(tracks, 'webm', 'high')),
      inputContainer && Object.hasOwn(containers, inputContainer)
        ? refusal(videoExportPlan(tracks, inputContainer as Container, 'high', undefined, true)) : 'input-unsupported',
      video ? refusal(checkGif(video)) : 'input-unsupported',
      Promise.all([1080, 720, 480].map(async height => [
        height, await refusal(videoExportPlan(tracks, videoFamily(inputContainer ?? ''), settings.quality, height)),
      ] as const)),
      audio ? refusal(audioPlan(audio, 'aac', true)) : 'input-unsupported',
      audio ? refusal(audioPlan(audio, 'opus', true)) : 'input-unsupported',
    ]);
    const videoDuration = gif === null && video
      ? await video.computeDuration() - await videoOrigin(video) : null;
    poll(ctx);
    return { outputs: [], summary: {
      encode: { wav, flac, aac, opus },
      decode: Object.fromEntries(decode), containers: Object.fromEntries(allowedContainers),
      audioDecode, audioExtract: !!extract && !!codec && extract.format.getSupportedCodecs().includes(waveCodec(codec)),
      video: { mp4, webm, exact, gif }, videoDuration, compress: Object.fromEntries(compress), extract: { aac: extractAac, opus: extractOpus },
    } };
  } catch (error) { throw errorFor(error, ctx, 'input-unsupported'); }
  finally { if (input) input.dispose(); }
}

function destination(inputContainer: string, job: ExportJob, codec: AudioCodec | null, hasVideo: boolean) {
  if (job.operation === 'extract-audio') {
    if (job.audioFormat !== 'original') return audioDestination(job.audioFormat);
    // Retain the original extension for a track-copy request.
    return codec === 'opus' ? { ...audioDestination(codec)!, ext: 'opus' } : audioDestination(codec);
  }
  if (job.operation === 'audio-convert') {
    if (job.audioFormat === 'wav') return { format: new WavOutputFormat() };
    return audioDestination(job.audioFormat);
  }
  const container = job.operation === 'remux' ? job.container :
    job.operation === 'convert' ? job.videoFormat :
    job.operation === 'compress' ? videoFamily(inputContainer) : inputContainer;
  if (!Object.hasOwn(containers, container)) return;
  const format = containers[container as Container]();
  if (!hasVideo && container === 'mp4') return { format, type: 'audio/mp4' };
  return { format };
}

const round = (seconds: number) => Math.round(seconds * 1e9) / 1e9;
const videoOrigin = async (video: InputVideoTrack) => Math.max(0, await video.getFirstTimestamp());
const baseName = (ref: ArtifactRef) => ref.name.replace(/^.*[/\\]/, '').replace(/\.[^.]+$/, '') || 'media';

export async function exportGif(ref: ArtifactRef, { start, end, width, fps }: {
  start: number; end: number; width: number; fps: number;
}, ctx: EngineContext): Promise<OperationResult> {
  if (end <= start || round(end - start) > gifLimits.seconds || !Number.isInteger(width)) throw { code: 'gif-limit' };
  const input = source(ref, ctx);
  let pending: ArtifactRef | undefined;
  try {
    const video = await input.getPrimaryVideoTrack();
    if (!video) throw { code: 'input-unsupported' };
    const origin = await videoOrigin(video);
    if (origin + end > await video.computeDuration() + 1e-7) throw { code: 'gif-limit' };
    const height = Math.max(1, Math.round(width * await video.getDisplayHeight() / await video.getDisplayWidth()));
    if (height > 65535) throw { code: 'gif-limit' };
    await checkGif(video);
    const sink = new CanvasSink(video, { width, height, fit: 'contain', poolSize: 1 });
    const total = Math.max(1, Math.ceil(round((end - start) * fps)));
    const timestamps = Array.from({ length: total }, (_, index) => origin + start + index / fps);
    async function* frames() {
      let done = 0;
      ctx.report({ stage: 'gif', done, total });
      for await (const frame of sink.canvasesAtTimestamps(timestamps)) {
        poll(ctx);
        if (!frame) throw { code: 'decode-unavailable' };
        const pixels = frame.canvas.getContext('2d')!.getImageData(0, 0, width, height).data;
        yield { width, height, data: new Uint8Array(pixels.buffer, pixels.byteOffset, pixels.byteLength) };
        ctx.report({ stage: 'gif', done: ++done, total });
        // Service the worker's cancellation message even when frames are buffered.
        await new Promise<void>(resolve => setTimeout(resolve, 0));
        poll(ctx);
      }
    }
    poll(ctx);
    const bytes = await encodeGif(frames(), { delayMs: (end - start) * 1000 / total });
    poll(ctx);
    pending = await ctx.files.write(bytes, { name: `${baseName(ref)}.gif`, type: 'image/gif' });
    poll(ctx);
    return { outputs: [pending] };
  } catch (error) {
    if (pending) await ctx.files.remove(pending.id).catch(() => {});
    throw errorFor(error, ctx, 'decode-unavailable');
  } finally { input.dispose(); }
}

export async function exportMedia(ref: ArtifactRef, job: ExportJob, ctx: EngineContext): Promise<OperationResult> {
  const files = ctx.files;
  poll(ctx);
  const input = source(ref, ctx);
  let pending: ArtifactRef | undefined;
  let output: Output | undefined;
  let conversion: Conversion | undefined;
  let stopped = false;
  let conversionError = 'input-unsupported';
  try {
    const inputContainer = nameFor.get(await input.getFormat())!;
    const tracks = (await input.getTracks()).filter(track => track.isVideoTrack() || track.isAudioTrack());
    const video = tracks.filter(track => track.isVideoTrack());
    const audio = await input.getPrimaryAudioTrack();
    const codec = audio ? await audio.getCodec() : null;
    const selected = job.operation === 'remove-audio' ? video :
      job.operation === 'extract-audio' || job.operation === 'audio-convert' ? audio ? [audio] : [] : tracks;
    if (!selected.length || (job.operation === 'trim' && !video.length)) throw { code: 'input-unsupported' };

    const exact = job.operation === 'trim' && job.mode === 'exact';
    const encodesVideo = exact || job.operation === 'convert' || job.operation === 'compress';
    const encodesAudio = job.operation === 'audio-convert' || job.operation === 'extract-audio' && job.audioFormat !== 'original';
    const target = destination(inputContainer, job, codec, selected.some(track => track.isVideoTrack()));
    const unpackPcm = job.operation === 'extract-audio' && job.audioFormat === 'original' && codec && audio && waveCodec(codec) !== codec
      ? { codec, audio } : undefined;
    if (!target || (!encodesVideo && !encodesAudio && !unpackPcm && !await fits(target.format, selected))) {
      throw { code: 'codec-not-allowed-in-container' };
    }

    const plan = encodesVideo ? await videoExportPlan(selected,
      job.operation === 'convert' ? job.videoFormat : exact ? inputContainer as Container : videoFamily(inputContainer),
      job.operation === 'compress' ? job.quality : 'high',
      job.operation === 'compress' ? job.maxHeight : undefined, exact,
    ) : { video: new Map<InputVideoTrack, ConversionVideoOptions>(), audio: new Map<InputAudioTrack, ConversionAudioOptions>() };

    let hasPcmWarning = false;
    if (job.operation === 'remux' && inputContainer === 'mov' && job.container === 'mp4') {
      for (const track of selected) {
        if (!track.isAudioTrack() || !pcm.has(await track.getCodec() ?? '')) continue;
        try { plan.audio.set(track, await audioPlan(track, 'aac')); }
        catch (error) {
          if ((error as { code?: string }).code !== 'audio-encode-unavailable') throw error;
          hasPcmWarning = true;
        }
      }
    } else if (!encodesAudio && !encodesVideo && target.format instanceof Mp4OutputFormat) {
      hasPcmWarning = (await Promise.all(selected.map(track => track.getCodec()))).some(codec => !!codec && pcm.has(codec));
    }
    if (job.operation === 'extract-audio' && job.audioFormat !== 'original') {
      plan.audio.set(audio!, await audioPlan(audio!, job.audioFormat, true));
    }
    let convertAudio: (ConversionAudioOptions & { codec: AudioCodec }) | undefined;
    if (job.operation === 'audio-convert') {
      const config = await encoderSettings(audio!, job);
      const nativeCodec = job.audioFormat === 'aac' || job.audioFormat === 'opus' ? job.audioFormat : undefined;
      if (nativeCodec && !await canEncodeInBrowser(nativeCodec, config)) {
        throw { code: 'audio-encode-unavailable' };
      }
      if (!codec || !await audio!.canDecode().catch(() => false)) throw { code: 'decode-unavailable' };
      if (job.audioFormat === 'flac') await prepareFlacEncoder().catch(() => { throw { code: 'audio-encode-unavailable' }; });
      // Keep PCM precision for WAV. The pinned FLAC encoder accepts
      // s32 input and saves up to 24 bits per sample.
      const wavCodecs = target.format.getSupportedAudioCodecs();
      convertAudio = {
        codec: job.audioFormat === 'wav' ? wavCodecs.includes(waveCodec(codec)) ? waveCodec(codec) : 'pcm-s16' : job.audioFormat,
        ...(job.sampleRate === 'keep' ? {} : { sampleRate: config.sampleRate }),
        ...(job.channels === 'keep' ? {} : { numberOfChannels: config.numberOfChannels }),
        ...(job.audioFormat === 'flac' && /^pcm-s(?:24|32)/.test(codec) ? { sampleFormat: 's32' as const } : {}),
      };
      if (!nativeCodec && !await canEncodeAudio(convertAudio.codec, config).catch(() => false)) throw { code: 'audio-encode-unavailable' };
    }

    let trim: { start: number; end: number } | undefined;
    if (job.operation === 'trim') {
      const duration = await input.computeDuration(selected);
      if (job.end > duration + 1e-7 || job.end <= job.start) throw { code: 'invalid-options' };
      if (exact) trim = { start: job.start, end: Math.min(job.end, duration) };
      else {
        const starts = await Promise.all(video.map(async track => {
          const sink = new EncodedPacketSink(track);
          const key = await sink.getKeyPacket(job.start, { verifyKeyPackets: true })
            ?? await sink.getFirstKeyPacket({ verifyKeyPackets: true });
          if (!key || key.timestamp >= job.end) throw { code: 'invalid-options' };
          return key.timestamp;
        }));
        trim = { start: Math.min(...starts), end: Math.min(job.end, duration) };
      }
    }

    if (!hasPositionedWrites(files)) throw { code: 'storage-required' };
    const extension = 'ext' in target ? target.ext : target.format.fileExtension.slice(1);
    const type = 'type' in target ? target.type : target.format.mimeType;
    poll(ctx);
    pending = await files.begin({ name: `${baseName(ref)}.${extension}`, type });
    const outputRef = pending;
    let length = 0;
    output = new Output({
      format: target.format,
      target: new StreamTarget(new runtime.WritableStream({
        async write({ position, data }) {
          poll(ctx);
          if (position === length) await files.append(outputRef, data);
          else await files.writeAt(outputRef, position, data);
          length = Math.max(length, position + data.length);
        },
      }), { chunked: true, chunkSize: 256 * 1024 }),
    });
    conversionError = encodesVideo ? 'codec-unavailable' :
      encodesAudio || plan.audio.size ? 'audio-encode-unavailable' : 'codec-not-allowed-in-container';
    if (unpackPcm) {
      await copyPcmToWave(unpackPcm.audio, unpackPcm.codec, output, ctx);
    } else {
      conversion = await Conversion.init({
        input, output,
        video: track => selected.includes(track) ? plan.video.get(track) ?? {} : { discard: true },
        audio: track => selected.includes(track) ? convertAudio ?? plan.audio.get(track) ?? {} : { discard: true },
        tags: {}, showWarnings: false,
        ...(trim ? { trim } : {}),
        copy: { mode: encodesVideo || encodesAudio || plan.audio.size ? 'preferred' : 'forced', boundaryPolicy: 'expand', shiftTolerance: Infinity },
      });
      if (!conversion.isValid || selected.some(track => !conversion!.utilizedTracks.includes(track))) {
        throw { code: conversionError };
      }
      for (const track of output.tracks) {
        delete track.metadata.name;
        delete track.metadata.languageCode;
      }
      const active = conversion;
      function checkCancel() {
        if (stopped) return;
        if (ctx.signal.aborted) void active.cancel().catch(() => {});
        else setTimeout(checkCancel, 25);
      }
      poll(ctx);
      active.onProgress = progress => ctx.report({ stage: job.operation, done: progress, total: 1 });
      checkCancel();
      await active.execute();
    }
    poll(ctx);
    const saved = await files.finish(outputRef);
    const savedInput = source(saved, ctx, true);
    let summary: JsonValue | undefined;
    try {
      const resultTracks = await savedInput.getTracks();
      if (resultTracks.length !== selected.length ||
          (await Promise.all(resultTracks.map(track => track.getFirstTimestampOrNull()))).some(time => time === null)) {
        throw { code: conversionError };
      }
      if (trim && exact) {
        const start = round(trim.start + await savedInput.getFirstTimestamp());
        const end = round(trim.start + await savedInput.computeDuration());
        summary = { start, end, duration: round(end - start) };
      } else if (trim) {
        // The copy can include audio pre-roll ahead of the video anchor.
        const firstVideo = (await savedInput.getVideoTracks())[0]!;
        const originalFirstVideo = new EncodedPacketSink(video[0]!);
        const anchor = await originalFirstVideo.getKeyPacket(trim.start, { verifyKeyPackets: true })
          ?? await originalFirstVideo.getFirstKeyPacket({ verifyKeyPackets: true });
        const offset = anchor!.timestamp - await firstVideo.getFirstTimestamp();
        const start = round(offset + await savedInput.getFirstTimestamp());
        const end = round(offset + await savedInput.computeDuration());
        summary = { start, end, duration: round(end - start) };
      }
    } finally { savedInput.dispose(); }
    poll(ctx);
    if (job.operation === 'compress') summary = { beforeBytes: ref.bytes, afterBytes: saved.bytes };
    const warnings = hasPcmWarning ? [{ code: 'pcm-audio' }] : undefined;
    poll(ctx);
    pending = undefined;
    return { outputs: [saved], ...(summary ? { summary } : {}), ...(warnings ? { warnings } : {}) };
  } catch (error) {
    if (conversion && conversion.state !== 'done') await conversion.cancel().catch(() => {});
    if (output && output.state !== 'finalized' && output.state !== 'canceled') await output.cancel().catch(() => {});
    if (pending) await files.remove(pending.id).catch(() => {});
    throw errorFor(error, ctx, conversionError);
  } finally {
    stopped = true;
    input.dispose();
  }
}
