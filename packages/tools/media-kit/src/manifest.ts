import type { OperationSpec, ParamsSchema, PresetSpec, ToolContent, ToolManifest } from '@repo/core/contract';

const videoTypes = ['video/mp4', 'video/quicktime', 'video/x-matroska', 'video/webm'];
const audioTypes = ['audio/wav', 'audio/flac', 'audio/mpeg', 'audio/mp4', 'audio/aac', 'audio/ogg', 'audio/x-matroska', 'audio/webm'];
const types = [...videoTypes, ...audioTypes];
const audioOutputs = ['audio/mp4', 'audio/ogg', 'audio/wav', 'audio/flac'];
const maxFiles = 20;

const audioParams: ParamsSchema = {
  audioFormat: { type: 'enum', values: ['wav', 'flac', 'aac', 'opus'], default: 'wav' },
  sampleRate: { type: 'enum', values: ['keep', '48000', '44100', '16000'], default: 'keep' },
  channels: { type: 'enum', values: ['keep', 'mono', 'stereo'], default: 'keep' },
};

const operations: OperationSpec[] = [
  { id: 'inspect', input: types, output: [], params: {} },
  { id: 'capabilities', input: types, output: [], params: audioParams },
  { id: 'remux', input: [...videoTypes, 'audio/mp4', 'audio/x-matroska', 'audio/webm'], output: videoTypes,
    params: { container: { type: 'enum', values: ['mp4', 'mov', 'mkv', 'webm'], default: 'mp4' } } },
  { id: 'trim', input: videoTypes, output: videoTypes,
    params: {
      mode: { type: 'enum', values: ['fast'], default: 'fast' },
      start: { type: 'number', min: 0, max: Number.MAX_SAFE_INTEGER, default: 0 },
      end: { type: 'number', min: 0, max: Number.MAX_SAFE_INTEGER, default: 0 },
    } },
  { id: 'remove-audio', input: videoTypes, output: videoTypes, params: {} },
  { id: 'extract-audio', input: types, output: [...audioOutputs, 'audio/mpeg'], params: {} },
  { id: 'audio-convert', input: types, output: audioOutputs, params: audioParams },
];

const browserFaq = { q: 'Which browsers can I use?', a: 'Use a current desktop browser or Safari 26 or later. Keep the tab open while your file is being processed.' };
const formatsFaq = { q: 'Can I open AVI, WMV or FLV?', a: 'This tool reads MP4, MOV, MKV, WebM, WAV, FLAC, MP3, AAC and Ogg. AVI, WMV and FLV cannot be read.' };
const privacyFaq = { q: 'What happens to file details?', a: 'Subtitles and descriptive tags such as title and location are removed. Your file is processed on this device.' };
const mp3Faq = { q: 'Can I save as MP3?', a: 'MP3 is unavailable as a conversion format. You can extract an existing MP3 track in its original format.' };

const content: ToolContent = {
  title: 'Audio and video tools', h1: 'Edit audio and video.',
  tagline: 'Change the file type, trim a clip or save its sound.',
  description: 'Change a video container, trim at a keyframe, mute a video, extract sound or convert WAV to FLAC on your device.',
  answer: 'Audio and video tools can change a container, trim video, remove sound, extract an audio track or convert audio to WAV or FLAC. Track copies keep the original quality. Audio conversion may also offer AAC or Opus when your browser provides an encoder. The tool removes subtitles and descriptive tags.',
  featureList: ['Processing on your device', 'Track copying', 'WAV and FLAC conversion'],
  steps: ['Choose an audio or video file.', 'Pick an action and check the settings.', 'Download the result.'],
  faq: [formatsFaq, privacyFaq, mp3Faq, browserFaq],
  paramLabels: {
    container: 'File type', mp4: 'MP4', mov: 'MOV', mkv: 'MKV', webm: 'WebM',
    mode: 'Trim mode', fast: 'Fast trim', start: 'Start time', end: 'End time',
    audioFormat: 'Audio format', wav: 'WAV', flac: 'FLAC', aac: 'AAC', opus: 'Opus',
    sampleRate: 'Sample rate', keep: 'Keep original', '48000': '48 kHz', '44100': '44.1 kHz', '16000': '16 kHz',
    channels: 'Channels', mono: 'Mono', stereo: 'Stereo',
  },
  ui: {
    'video/mp4': 'MP4', 'video/quicktime': 'MOV', 'video/x-matroska': 'MKV', 'video/webm': 'WebM',
    'audio/wav': 'WAV', 'audio/flac': 'FLAC', 'audio/mpeg': 'MP3', 'audio/mp4': 'M4A',
    'audio/aac': 'AAC', 'audio/ogg': 'Ogg', 'audio/x-matroska': 'Matroska audio', 'audio/webm': 'WebM audio',
    menuBadge: 'AV', menuLine: 'Trim video and save sound.', openGroup: 'Open media tools',
    bubbleIdle: 'Drop your audio or video.', dropHint: 'MP4, MOV, MKV, WebM and audio',
    unsupportedNext: 'Choose a supported audio or video file.',
    'action.remux': 'Change video container', 'actionHint.remux': 'Save the same tracks in another file type',
    'action.trim': 'Trim video', 'actionHint.trim': 'Cut a clip at a keyframe',
    'action.remove-audio': 'Remove audio', 'actionHint.remove-audio': 'Save the picture without sound',
    'action.extract-audio': 'Extract audio', 'actionHint.extract-audio': 'Save the original sound separately',
    'action.audio-convert': 'Convert audio', 'actionHint.audio-convert': 'Change audio format or sample settings',
    'button.remux': 'Change container', 'button.trim': 'Trim video', 'button.remove-audio': 'Remove audio',
    'button.extract-audio': 'Extract audio', 'button.audio-convert': 'Convert audio',
    'outcome.remux': 'The original tracks in your chosen file type.',
    'outcome.trim': 'A clip starting at a keyframe.',
    'outcome.remove-audio': 'A video with the sound removed.',
    'outcome.extract-audio': 'The main audio track in its original encoding.',
    'outcome.audio-convert': 'The main audio track in your chosen format.',
    'option.mp4': 'A common format for sharing video.', 'option.mov': 'A QuickTime file.',
    'option.mkv': 'A Matroska file that can hold many kinds of tracks.', 'option.webm': 'A web video file for compatible tracks.',
    'option.wav': 'Uncompressed sound.', 'option.flac': 'Compresses audio while preserving samples at the chosen settings.',
    'option.aac': 'Compressed audio in an M4A file.', 'option.opus': 'Compressed audio in an Opus file.',
    'hint.sampleRate': 'Choose how often the audio is sampled.', 'hint.channels': 'Keep the channels or mix to mono or stereo.',
    'missing.containers': 'Some file types are hidden because they cannot hold these tracks.',
    'missing.encoders': 'Some audio formats are hidden because your browser cannot encode them at these settings.',
    'missing.decoder': 'Your browser cannot decode this audio track.',
    inspecting: 'Reading file details…', working: 'Working…', ready: 'All yours.', keepOpen: 'Keep this tab open.',
    files: '{n} files', filesOne: '{n} file', addFiles: 'Add files', removeFile: 'Remove {name}',
    reset: 'Start over', cancel: 'Cancel', download: 'Download', downloadFile: 'Download {name}',
    duration: 'Duration {time}', video: 'Video', audio: 'Audio', subtitle: 'Subtitles', unknown: 'Unknown',
    dimensions: '{width} × {height}', audioDetails: '{channels} ch · {rate} Hz',
    timeHint: 'Use minutes and seconds, for example 01:23.4.',
    invalidTrim: 'Enter a start and end within the video duration.',
    actualTrim: 'Actual clip {start} to {end}',
    privacy: 'No upload. No account.', 'pcm-audio': 'Some players cannot play the PCM audio in this MP4.',
    'codec.avc': 'H.264', 'codec.hevc': 'H.265', 'codec.vp8': 'VP8', 'codec.vp9': 'VP9', 'codec.av1': 'AV1',
    'codec.aac': 'AAC', 'codec.opus': 'Opus', 'codec.mp3': 'MP3', 'codec.vorbis': 'Vorbis',
    'codec.flac': 'FLAC', 'codec.pcm': 'PCM', 'codec.webvtt': 'WebVTT',
  },
  sampleLabels: {}, featureLabels: {}, limitLabels: {},
  errorMessages: {
    'input-unsupported': 'This file or track could not be opened. Try a supported file.',
    'decode-unavailable': 'Your browser could not decode this audio track.',
    'codec-not-allowed-in-container': 'The selected file type cannot hold these tracks. Choose another file type.',
    'audio-encode-unavailable': 'Your browser cannot make that audio format at these settings.',
    'storage-required': 'Local storage is unavailable or full. Free some space or choose a smaller file.',
    cancelled: 'Processing stopped.',
    'invalid-options': 'Check the settings and try again.',
    'internal-error': 'Could not finish this file. Try again.',
    'file-unavailable': 'The local file is unavailable. Choose it again.',
    'export-failed': 'Could not save the download. Try again.',
  },
};

const presets: PresetSpec[] = [
  { id: 'mov-to-mp4', slug: 'mov-to-mp4', params: { container: 'mp4' }, content: { en: {
    title: 'MOV to MP4', h1: 'Convert MOV to MP4.',
    tagline: 'Keep the original picture and sound.',
    description: 'Copy the picture and audio from MOV to MP4 on your device without re-encoding.',
    answer: 'MOV to MP4 copies compatible video and audio tracks into an MP4 file on your device. There is no re-encoding, so the picture and sound quality stay the same. It removes subtitles and descriptive tags such as title and location. Some players cannot play PCM audio in MP4.',
    steps: ['Choose a MOV file.', 'Confirm MP4 as the file type.', 'Change the container and download the MP4.'],
    faq: [{ q: 'Will the quality change?', a: 'The picture and audio tracks are copied without re-encoding. Quality stays the same.' }, privacyFaq, formatsFaq, browserFaq],
  } } },
  { id: 'trim-video', slug: 'trim-video', params: { mode: 'fast' }, content: { en: {
    title: 'Fast video trim', h1: 'Trim a video.',
    tagline: 'Keep the part you want.',
    description: 'Trim a video without re-encoding and see where the saved clip starts and ends.',
    answer: 'Fast video trim saves a clip without re-encoding, so the original picture and sound quality stay the same. It starts at the nearest keyframe at or before your chosen start and shows the actual range. The clip can include extra frames around the cut. Subtitles and descriptive tags are removed.',
    steps: ['Choose a video.', 'Enter the start and end times.', 'Trim, check the actual range and download.'],
    faq: [{ q: 'Why did the start time move?', a: 'A keyframe can start playback by itself. Fast trim uses the closest keyframe at or before your chosen start.' }, privacyFaq, formatsFaq, browserFaq],
  } } },
  { id: 'remove-audio-from-video', slug: 'remove-audio-from-video', params: { mode: 'fast' }, content: { en: {
    title: 'Remove audio from video', h1: 'Remove audio from video.',
    tagline: 'Save a silent copy.',
    description: 'Remove all sound from a video on your device while keeping the original picture quality.',
    answer: 'Remove audio from video saves a silent file by copying its video tracks and leaving out every audio track. The picture quality stays the same because there is no re-encoding. The output keeps the input container. Subtitles and descriptive tags such as title and location are removed during export.',
    steps: ['Choose a video with sound.', 'Select Remove audio.', 'Download the silent copy.'],
    faq: [{ q: 'Will the picture look the same?', a: 'The tool copies the video without re-encoding. The original picture quality stays the same.' }, privacyFaq, formatsFaq, browserFaq],
  } } },
  { id: 'extract-audio', slug: 'extract-audio', params: { mode: 'fast' }, content: { en: {
    title: 'Extract audio from video', h1: 'Extract audio from video.',
    tagline: 'Save the original sound.',
    description: 'Copy the main audio track from a video into its own file on your device.',
    answer: 'Extract audio saves the main audio track as a separate file on your device. The sound is copied without re-encoding, so quality stays the same. The download format depends on the original audio encoding. The output contains no picture or subtitles, and descriptive tags like title and location are removed.',
    steps: ['Choose a file with sound.', 'Check the audio track listed.', 'Extract and download the sound.'],
    faq: [{ q: 'Which audio file will I get?', a: 'AAC becomes M4A, Opus becomes an Opus file, and MP3 stays MP3. PCM becomes WAV, FLAC stays FLAC, and Vorbis becomes Ogg.' }, mp3Faq, privacyFaq, formatsFaq, browserFaq],
  } } },
  { id: 'wav-to-flac', slug: 'wav-to-flac', params: { audioFormat: 'flac' }, content: { en: {
    title: 'WAV to FLAC', h1: 'Convert WAV to FLAC.',
    tagline: 'Keep your samples in a FLAC file.',
    description: 'Turn WAV into FLAC on your device and keep the original sample rate and channels.',
    answer: 'WAV to FLAC compresses uncompressed WAV audio on your device. With compatible PCM audio and the original rate and channel settings, FLAC preserves the samples. You can also change the sample rate or mix the channels before saving. Descriptive tags are removed, and the original file stays on your device.',
    steps: ['Choose a WAV file.', 'Confirm FLAC and your sample settings.', 'Convert and download the FLAC.'],
    faq: [{ q: 'Will FLAC change the sound?', a: 'FLAC preserves the samples from compatible PCM audio. Keep the original rate and channels to avoid resampling or mixing.' }, mp3Faq, privacyFaq, formatsFaq, browserFaq],
  } } },
];

const source = 'https://github.com/Vanilagy/mediabunny/tree/134f1e29299ab4bb7e8609bb712c7166ca2c7496';
export const manifest: ToolManifest = {
  id: 'media-kit', version: '0.1.0', category: 'media', status: 'beta', related: [],
  accepts: { types, extensions: ['.mp4', '.m4v', '.mov', '.qt', '.mkv', '.webm', '.mka', '.m4a', '.m4b', '.wav', '.flac', '.mp3', '.aac', '.ogg', '.oga', '.opus'], maxFiles, maxBytes: Number.MAX_SAFE_INTEGER },
  operations,
  actions: operations.slice(2).map((operation, index) => ({
    id: operation.id, operation: operation.id, accepts: operation.input, params: {},
    minFiles: 1, maxFiles, rank: 680 + index, presetId: presets[index]!.id,
  })),
  features: [], freeLimits: {}, requires: [], assets: [], network: 'none', samples: [], presets, benchmarks: [],
  dependencies: [
    { name: 'saxes', spdx: 'ISC', url: 'https://www.npmjs.com/package/saxes', use: 'runtime' },
    { name: 'xmlchars', spdx: 'MIT', url: 'https://www.npmjs.com/package/xmlchars', use: 'runtime' },
    { name: 'mediabunny', spdx: 'MPL-2.0', url: source, use: 'runtime' },
    { name: '@mediabunny/flac-encoder', spdx: 'MPL-2.0', url: source + '/packages/flac-encoder', use: 'runtime' },
    { name: '@types/dom-mediacapture-transform', spdx: 'MIT', url: 'https://www.npmjs.com/package/@types/dom-mediacapture-transform', use: 'runtime' },
    { name: '@types/dom-webcodecs', spdx: 'MIT', url: 'https://www.npmjs.com/package/@types/dom-webcodecs', use: 'runtime' },
    { name: 'libFLAC', spdx: 'BSD-3-Clause', url: 'https://github.com/xiph/flac', use: 'runtime' },
    { name: 'fflate', spdx: 'MIT', url: 'https://www.npmjs.com/package/fflate', use: 'runtime' },
    { name: 'react', spdx: 'MIT', url: 'https://www.npmjs.com/package/react', use: 'runtime' },
  ],
  content: { en: content },
};

export const engineErrorCodes = Object.keys(content.errorMessages);
