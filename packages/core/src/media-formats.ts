export const mediaExtensions = {
  mp4: 'video/mp4', m4v: 'video/mp4', mov: 'video/quicktime', qt: 'video/quicktime',
  mkv: 'video/x-matroska', webm: 'video/webm', mka: 'audio/x-matroska',
  m4a: 'audio/mp4', m4b: 'audio/mp4', wav: 'audio/wav', flac: 'audio/flac',
  mp3: 'audio/mpeg', aac: 'audio/aac', ogg: 'audio/ogg', oga: 'audio/ogg', opus: 'audio/ogg',
} as const;

function ebmlDocType(bytes: Uint8Array): string | undefined {
  function vint(offset: number, marker: boolean, limit: number) {
    const first = bytes[offset] ?? 0;
    let width = 1;
    while (width <= limit && !(first & (0x80 >> (width - 1)))) width++;
    if (width > limit || offset + width > bytes.length) return;
    let value = marker ? first : first & (0xff >> width);
    for (let index = 1; index < width; index++) value = value * 256 + bytes[offset + index]!;
    return { value, width };
  }
  const header = vint(4, false, 8);
  if (!header) return;
  const end = Math.min(4 + header.width + header.value, bytes.length);
  let offset = 4 + header.width;
  while (offset < end) {
    const id = vint(offset, true, 4);
    if (!id) return;
    const size = vint(offset + id.width, false, 8);
    if (!size) return;
    const start = offset + id.width + size.width;
    offset = start + size.value;
    if (offset > end) return;
    if (id.value === 0x4282) return String.fromCharCode(...bytes.subarray(start, offset));
  }
}

export function detectMediaType(bytes: Uint8Array, text: (offset: number, value: string) => boolean): string | undefined {
  if ((text(0, 'RIFF') || text(0, 'RF64')) && text(8, 'WAVE')) return 'audio/wav';
  if (text(0, 'OggS')) return 'audio/ogg';
  if (text(0, 'fLaC')) return 'audio/flac';
  if (text(0, 'ID3')) return 'audio/mpeg';
  if (bytes[0] === 0xff && bytes.length >= 4) {
    const sync = bytes[1]!, flags = bytes[2]!;
    if ((sync & 0xf6) === 0xf0 && ((flags >>> 2) & 15) < 13) return 'audio/aac';
    if ((sync & 0xe0) === 0xe0 && (sync & 0x18) !== 0x08 && (sync & 6) !== 0 &&
        (flags & 0xf0) !== 0xf0 && (flags & 0x0c) !== 0x0c) return 'audio/mpeg';
  }
  if (text(0, '\x1a\x45\xdf\xa3')) {
    const docType = ebmlDocType(bytes);
    if (docType === 'webm') return 'video/webm';
    if (docType === 'matroska') return 'video/x-matroska';
  }
}
