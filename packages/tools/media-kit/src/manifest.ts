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

const quality = { type: 'enum', values: ['low', 'medium', 'high'], default: 'medium' } as const;
const range: ParamsSchema = {
  start: { type: 'number', min: 0, max: Number.MAX_SAFE_INTEGER, default: 0 },
  end: { type: 'number', min: 0, max: Number.MAX_SAFE_INTEGER, default: 0 },
};
export const gifLimits = { seconds: 15, minWidth: 120, maxWidth: 640, minFps: 5, maxFps: 15 };

const operations: OperationSpec[] = [
  { id: 'inspect', input: types, output: [], params: {} },
  { id: 'capabilities', input: types, output: [], params: { ...audioParams, quality } },
  { id: 'remux', input: [...videoTypes, 'audio/mp4', 'audio/x-matroska', 'audio/webm'], output: videoTypes,
    params: { container: { type: 'enum', values: ['mp4', 'mov', 'mkv', 'webm'], default: 'mp4' } } },
  { id: 'trim', input: videoTypes, output: videoTypes,
    params: {
      mode: { type: 'enum', values: ['fast', 'exact'], default: 'fast' },
      ...range,
    } },
  { id: 'remove-audio', input: videoTypes, output: videoTypes, params: {} },
  { id: 'extract-audio', input: types, output: [...audioOutputs, 'audio/mpeg'],
    params: { audioFormat: { type: 'enum', values: ['original', 'aac', 'opus'], default: 'original' } } },
  { id: 'audio-convert', input: types, output: audioOutputs, params: audioParams },
  { id: 'convert', input: videoTypes, output: ['video/mp4', 'video/webm'],
    params: { videoFormat: { type: 'enum', values: ['mp4', 'webm'], default: 'mp4' } } },
  { id: 'compress', input: videoTypes, output: ['video/mp4', 'video/webm'],
    params: { maxHeight: { type: 'enum', values: ['1080', '720', '480'], default: '720' }, quality } },
  { id: 'gif', input: videoTypes, output: ['image/gif'], params: {
    ...range,
    width: { type: 'number', min: gifLimits.minWidth, max: gifLimits.maxWidth, default: 480 },
    fps: { type: 'number', min: gifLimits.minFps, max: gifLimits.maxFps, default: 10 },
  } },
];

const browserFaq = { q: 'Which browsers can I use?', a: 'Use a current desktop browser or Safari 26 or later. Keep the tab open while your file is being processed.' };
const transcodeBrowsers = { q: 'Which browsers can I use?', a: 'Use Chrome, Edge or Safari 26 or later. Firefox desktop cannot make AAC audio, so choose WebM for videos that need new audio, and Firefox for Android can only copy tracks.' };
const keepOpenFaq = { q: 'Can I close the tab?', a: 'Keep the tab open until processing finishes. The work happens in this tab on your device.' };
const qualityFaq = { q: 'Will the quality change?', a: 'Re-encoding lowers quality slightly. The source file stays on your device.' };
const sizeFaq = { q: 'Will the file be smaller?', a: 'The result size depends on the video and settings. The result may be larger than the original.' };
const formatsFaq = { q: 'Can I open AVI, WMV or FLV?', a: 'This tool reads MP4, MOV, MKV, WebM, WAV, FLAC, MP3, AAC and Ogg. AVI, WMV and FLV cannot be read.' };
const privacyFaq = { q: 'What happens to file details?', a: 'Subtitles and descriptive tags such as title and location are removed. Your file is processed on this device.' };
const mp3Faq = { q: 'Can I save as MP3?', a: 'MP3 is unavailable as a conversion format. You can extract an existing MP3 track in its original format.' };

const content: ToolContent = {
  title: 'Audio and video tools', h1: 'Edit audio and video.',
  tagline: 'Change the file type, trim a clip or save its sound.',
  description: 'Convert, compress or trim video, make a GIF, or save audio on your device.',
  answer: 'Convert video to MP4 or WebM, compress it, trim a clip or make a GIF. You can also extract sound or convert it to WAV, FLAC, AAC or Opus. Available formats depend on the codecs your browser supports. The tool removes subtitles and descriptive tags.',
  featureList: ['Processing on your device', 'Track copying', 'WAV and FLAC conversion'],
  steps: ['Choose an audio or video file.', 'Pick an action and check the settings.', 'Download the result.'],
  faq: [formatsFaq, privacyFaq, mp3Faq, browserFaq],
  paramLabels: {
    container: 'File type', mp4: 'MP4', mov: 'MOV', mkv: 'MKV', webm: 'WebM',
    mode: 'Trim mode', fast: 'Fast trim', exact: 'Exact trim', start: 'Start time', end: 'End time',
    audioFormat: 'Audio format', original: 'Original encoding', wav: 'WAV', flac: 'FLAC', aac: 'AAC', opus: 'Opus',
    sampleRate: 'Sample rate', keep: 'Keep original', '48000': '48 kHz', '44100': '44.1 kHz', '16000': '16 kHz',
    channels: 'Channels', mono: 'Mono', stereo: 'Stereo',
    videoFormat: 'Video format', maxHeight: 'Maximum height', quality: 'Quality',
    '1080': '1080 px', '720': '720 px', '480': '480 px', low: 'Low', medium: 'Medium', high: 'High',
    width: 'Width in pixels', fps: 'Frames per second',
  },
  ui: {
    'image/gif': 'GIF', 'video/mp4': 'MP4', 'video/quicktime': 'MOV', 'video/x-matroska': 'MKV', 'video/webm': 'WebM',
    'audio/wav': 'WAV', 'audio/flac': 'FLAC', 'audio/mpeg': 'MP3', 'audio/mp4': 'M4A',
    'audio/aac': 'AAC', 'audio/ogg': 'Ogg', 'audio/x-matroska': 'Matroska audio', 'audio/webm': 'WebM audio',
    menuBadge: 'AV', menuLine: 'Trim video and save sound.', openGroup: 'Open media tools',
    bubbleIdle: 'Drop your audio or video.', dropHint: 'MP4, MOV, MKV, WebM and audio',
    unsupportedNext: 'Choose a supported audio or video file.',
    'action.remux': 'Change video container', 'actionHint.remux': 'Save the same tracks in another file type',
    'action.trim': 'Trim video', 'actionHint.trim': 'Keep the part of the video you want',
    'action.remove-audio': 'Remove audio', 'actionHint.remove-audio': 'Save the picture without sound',
    'action.extract-audio': 'Extract audio', 'actionHint.extract-audio': 'Save the sound as a separate file',
    'action.audio-convert': 'Convert audio', 'actionHint.audio-convert': 'Change audio format or sample settings',
    'action.convert': 'Convert video', 'actionHint.convert': 'Make an MP4 or WebM with compatible codecs',
    'action.convert-video-to-mp4': 'Video to MP4', 'actionHint.convert-video-to-mp4': 'Make an MP4 with H.264 picture and AAC sound',
    'action.convert-video-to-webm': 'Video to WebM', 'actionHint.convert-video-to-webm': 'Make a WebM with VP9 picture and Opus sound',
    'action.compress': 'Compress video', 'actionHint.compress': 'Set a maximum height and compare the file sizes',
    'action.gif': 'Make a GIF', 'actionHint.gif': 'Turn a short clip into a silent loop',
    'button.convert': 'Convert video', 'button.compress': 'Compress video', 'button.gif': 'Make GIF',
    'outcome.convert': 'A video in your chosen format.',
    'outcome.compress': 'A video at your chosen height limit and quality.',
    'outcome.gif': 'A silent GIF that loops.',
    'button.remux': 'Change container', 'button.trim': 'Trim video', 'button.remove-audio': 'Remove audio',
    'button.extract-audio': 'Extract audio', 'button.audio-convert': 'Convert audio',
    'outcome.remux': 'The original tracks in your chosen file type.',
    'outcome.trim': 'A clip with its actual start and end times.',
    'outcome.remove-audio': 'A video with the sound removed.',
    'outcome.extract-audio': 'The main audio track as a separate file.',
    'outcome.audio-convert': 'The main audio track in your chosen format.',
    'option.mp4': 'A common format for sharing video.', 'option.mov': 'A QuickTime file.',
    'option.mkv': 'A Matroska file that can hold many kinds of tracks.', 'option.webm': 'A web video file for compatible tracks.',
    'option.wav': 'Uncompressed sound.', 'option.flac': 'Compresses audio while preserving samples at the chosen settings.',
    'option.aac': 'Compressed audio in an M4A file.', 'option.opus': 'Compressed audio in an Ogg file.',
    'option.original': 'Copy the track in its current encoding.',
    'option.fast': 'Copy the clip from the nearest keyframe.',
    'option.exact': 'Encode a new clip at the selected times.',
    'option.low': 'Use less data for the picture.',
    'option.medium': 'Balance picture detail and file size.',
    'option.high': 'Keep more picture detail.',
    'hint.maxHeight': 'Limit the picture height without stretching it.',
    'videoOption.mp4': 'H.264 picture with AAC sound when present.',
    'videoOption.webm': 'VP9 picture with Opus sound when present.',
    'missing.mp4Audio': 'MP4 needs an AAC encoder for this audio track. Choose WebM if available.',
    'missing.video': '{format} is unavailable. {reason}',
    'missing.heights': 'Some heights are unavailable at this quality setting.',
    'missing.audioFormats': 'Some formats are unavailable for these audio tracks or browser settings.',
    'missing.trim': 'Exact trim is unavailable for this video. You can still choose fast trim if available.',
    progress: 'Conversion progress',
    gifHint: 'Choose up to 15 seconds, a width from 120 to 640 pixels and 5 to 15 frames per second.',
    compressedSizes: 'Before {before} · After {after}',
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
    'decode-unavailable': 'Your browser could not decode a track in this file.',
    'codec-not-allowed-in-container': 'The selected file type cannot hold these tracks. Choose another file type.',
    'audio-encode-unavailable': 'Your browser cannot make that audio format at these settings.',
    'video-encode-unavailable': 'Your browser cannot encode the video at these settings.',
    'codec-unavailable': 'Your browser cannot process this file at these settings.',
    'gif-limit': 'Choose a range within the video and keep the GIF within the listed limits.',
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
    description: 'Copy MOV video into MP4 on your device and save PCM sound as AAC when your browser supports it.',
    answer: 'MOV to MP4 copies the picture and compatible audio tracks into an MP4 on your device. If your browser can make AAC, it converts PCM sound to AAC. Otherwise it keeps the PCM track, which some players cannot play in MP4. Subtitles and descriptive tags are removed.',
    steps: ['Choose a MOV file.', 'Confirm MP4 as the file type.', 'Change the container and download the MP4.'],
    faq: [{ q: 'Will the quality change?', a: 'The picture stays the same. PCM sound can be re-encoded to AAC, which slightly lowers sound quality.' }, privacyFaq, formatsFaq, browserFaq],
  } } },
  { id: 'trim-video', slug: 'trim-video', params: { mode: 'fast' }, content: { en: {
    title: 'Fast video trim', h1: 'Trim a video.',
    tagline: 'Keep the part you want.',
    description: 'Trim a video at a keyframe or choose exact trim and see where the saved clip starts and ends.',
    answer: 'Fast video trim saves a clip without re-encoding, so the original picture and sound quality stay the same. It starts at the nearest keyframe at or before your chosen start and shows the actual range. Choose exact trim to re-encode the clip at the times you enter. Subtitles and descriptive tags are removed.',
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
    description: 'Save the main audio track on your device in its original encoding, AAC or Opus.',
    answer: 'Extract audio saves the main audio track as a separate file on your device. Copy the original track to preserve its quality or choose AAC or Opus if your browser supports it. The output contains no picture, subtitles or descriptive tags. Check the format options before you extract.',
    steps: ['Choose a file with sound.', 'Pick the original encoding or an available format.', 'Extract and download the sound.'],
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
  { id: 'convert-video-to-mp4', slug: 'convert-video-to-mp4', params: { videoFormat: 'mp4' }, content: { en: {
    title: 'Video to MP4', h1: 'Convert video to MP4.',
    tagline: 'Save an MP4 for sharing.',
    description: 'Convert video to MP4 with H.264 picture and AAC sound on your device.',
    answer: 'Convert video to MP4 on your device with H.264 picture and AAC sound. Compatible AAC tracks are copied. If your browser cannot make the AAC audio your file needs, choose WebM when available. Re-encoding lowers quality slightly, and the original file stays on your device. Keep this tab open until the download is ready.',
    steps: ['Choose a video.', 'Select MP4 if the format is available.', 'Convert and download the MP4.'],
    faq: [transcodeBrowsers, qualityFaq, sizeFaq, keepOpenFaq],
  } } },
  { id: 'convert-video-to-webm', slug: 'convert-video-to-webm', params: { videoFormat: 'webm' }, content: { en: {
    title: 'Video to WebM', h1: 'Convert video to WebM.',
    tagline: 'Save a video for the web.',
    description: 'Convert video to WebM with VP9 picture and Opus sound on your device.',
    answer: 'Convert video to WebM on your device with VP9 picture and Opus sound. The tool copies compatible Opus tracks when the video has them. Re-encoding lowers quality slightly, and the result size depends on the video. Keep the tab open until processing finishes and the download is ready.',
    steps: ['Choose a video.', 'Select WebM if the format is available.', 'Convert and download the WebM.'],
    faq: [transcodeBrowsers, qualityFaq, sizeFaq, keepOpenFaq],
  } } },
  { id: 'compress-video', slug: 'compress-video', params: { maxHeight: '720', quality: 'medium' }, content: { en: {
    title: 'Video compressor', h1: 'Compress a video.',
    tagline: 'Choose a height and quality.',
    description: 'Compress video on your device and see the actual file sizes before and after.',
    answer: 'Compress video on your device by choosing a maximum height and a quality setting. MP4 stays MP4, WebM stays WebM, and other supported videos become MP4. Re-encoding lowers quality slightly. The result size depends on the source video and your settings. It may exceed the original size.',
    steps: ['Choose a video.', 'Select a height limit and quality.', 'Compress, compare the sizes and download.'],
    faq: [sizeFaq, qualityFaq, transcodeBrowsers, keepOpenFaq],
  } } },
  { id: 'video-to-gif', slug: 'video-to-gif', params: {}, content: { en: {
    title: 'Video to GIF', h1: 'Turn video into a GIF.',
    tagline: 'Save a short clip that loops.',
    description: 'Make a silent looping GIF from a short video clip on your device.',
    answer: 'Video to GIF makes a silent loop from a short clip on your device. Choose the start, end, width and frame rate. GIFs use at most 256 colours per frame and are usually much larger than the video. Keep this tab open until the GIF is ready to download.',
    steps: ['Choose a video.', 'Set the clip times, width and frame rate.', 'Make and download the GIF.'],
    faq: [
      { q: 'Will the GIF have sound?', a: 'The GIF contains a loop of pictures without sound.' },
      { q: 'Why did the colours change?', a: 'A GIF frame can use at most 256 colours, so some shades may change. GIFs are usually much larger than the original video.' },
      transcodeBrowsers, keepOpenFaq,
    ],
  } } },
];

const source = 'https://github.com/Vanilagy/mediabunny/tree/134f1e29299ab4bb7e8609bb712c7166ca2c7496';
export const manifest: ToolManifest = {
  id: 'media-kit', version: '0.1.0', category: 'media', status: 'beta', related: [],
  accepts: { types, extensions: ['.mp4', '.m4v', '.mov', '.qt', '.mkv', '.webm', '.mka', '.m4a', '.m4b', '.wav', '.flac', '.mp3', '.aac', '.ogg', '.oga', '.opus'], maxFiles, maxBytes: Number.MAX_SAFE_INTEGER },
  operations,
  actions: [
    ['remux', 'remux', 'mov-to-mp4'],
    ['trim', 'trim', 'trim-video'],
    ['remove-audio', 'remove-audio', 'remove-audio-from-video'],
    ['extract-audio', 'extract-audio', 'extract-audio'],
    ['audio-convert', 'audio-convert', 'wav-to-flac'],
    ['convert-video-to-mp4', 'convert', 'convert-video-to-mp4'],
    ['convert-video-to-webm', 'convert', 'convert-video-to-webm'],
    ['compress', 'compress', 'compress-video'],
    ['gif', 'gif', 'video-to-gif'],
  ].map(([id, operation, presetId], index) => ({
    id: id!, operation: operation!, accepts: operations.find(spec => spec.id === operation)!.input,
    params: operation === 'convert' ? { videoFormat: presetId === 'convert-video-to-webm' ? 'webm' : 'mp4' } : {},
    minFiles: 1, maxFiles, rank: 680 + index, presetId: presetId!,
  })),
  features: [], freeLimits: {}, requires: [], assets: [], network: 'none', samples: [], presets, benchmarks: [],
  dependencies: [
    { name: 'gifenc', spdx: 'MIT AND MPL-2.0', url: 'https://github.com/mattdesl/gifenc/tree/15e2c3e65ed03c977b42fec48de59b05ee9b9f54', use: 'runtime' },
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
