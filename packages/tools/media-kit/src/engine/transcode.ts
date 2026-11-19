import {
  QUALITY_HIGH, QUALITY_LOW, QUALITY_MEDIUM, canEncodeAudio, canEncodeVideo,
  type ConversionAudioOptions, type ConversionVideoOptions, type InputAudioTrack, type InputVideoTrack,
} from 'mediabunny';

export type VideoFormat = 'mp4' | 'webm';
export type Quality = 'low' | 'medium' | 'high';
export type AudioSettings = { audioFormat: 'wav' | 'flac' | 'aac' | 'opus'; sampleRate: string; channels: string };

const runtime = globalThis as unknown as {
  AudioEncoder?: unknown;
  VideoEncoder?: unknown;
  OffscreenCanvas?: unknown;
  process?: { versions?: { node?: string } };
};

const inNode = () => Boolean(runtime.process?.versions?.node);
export const videoFamily = (container: string): VideoFormat => container === 'webm' ? 'webm' : 'mp4';

export function encoderSettings(track: InputAudioTrack | undefined, settings: AudioSettings) {
  return Promise.all([
    settings.sampleRate === 'keep' ? track?.getSampleRate() ?? 48000 : Number(settings.sampleRate),
    settings.channels === 'keep' ? track?.getNumberOfChannels() ?? 2 : settings.channels === 'mono' ? 1 : 2,
  ]).then(([sampleRate, numberOfChannels]) => ({ sampleRate, numberOfChannels }));
}

export async function canEncodeInBrowser(codec: 'aac' | 'opus', settings: Awaited<ReturnType<typeof encoderSettings>>) {
  return !inNode() && !!runtime.AudioEncoder && canEncodeAudio(codec, { ...settings, quality: QUALITY_HIGH }).catch(() => false);
}

export async function audioPlan(track: InputAudioTrack, codec: 'aac' | 'opus', exact = false): Promise<ConversionAudioOptions> {
  if (!exact && await track.getCodec() === codec) return { codec };
  const sampleRate = codec === 'opus' ? 48000 : await track.getSampleRate();
  const numberOfChannels = await track.getNumberOfChannels();
  if (!await canEncodeInBrowser(codec, { sampleRate, numberOfChannels })) throw { code: 'audio-encode-unavailable' };
  if (!await track.canDecode().catch(() => false)) throw { code: 'decode-unavailable' };
  return { codec, sampleRate, numberOfChannels, forceTranscode: true };
}

const qualities = { low: QUALITY_LOW, medium: QUALITY_MEDIUM, high: QUALITY_HIGH };

export async function videoPlan(track: InputVideoTrack, format: VideoFormat, quality: Quality, maxHeight?: number): Promise<ConversionVideoOptions> {
  if (inNode() || !runtime.VideoEncoder) throw { code: 'video-encode-unavailable' };
  const codec = format === 'mp4' ? 'avc' : 'vp9';
  const inputWidth = await track.getDisplayWidth();
  const inputHeight = await track.getDisplayHeight();
  const height = Math.max(2, Math.min(maxHeight ?? Infinity, 2 * Math.ceil(inputHeight / 2)));
  const width = Math.max(2, 2 * Math.round(inputWidth * height / inputHeight / 2));
  if (!await canEncodeVideo(codec, { width, height, quality: qualities[quality] }).catch(() => false)) {
    throw { code: 'video-encode-unavailable' };
  }
  if (!await track.canDecode().catch(() => false)) throw { code: 'decode-unavailable' };
  return { codec, width, height, quality: qualities[quality], fit: 'contain', forceTranscode: true, allowTransformationMetadata: false };
}

export async function checkGif(track: InputVideoTrack) {
  if (inNode() || !await track.canDecode().catch(() => false)) throw { code: 'decode-unavailable' };
  if (!runtime.OffscreenCanvas) throw { code: 'codec-unavailable' };
}
