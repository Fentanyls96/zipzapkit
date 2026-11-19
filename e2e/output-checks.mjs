// Inspect downloaded files with independent readers, never the tool engines.
import assert from 'node:assert/strict';
import sharp from 'sharp';
import { getDocument, OPS } from 'pdfjs-dist/legacy/build/pdf.mjs';
import { createCanvas } from '@napi-rs/canvas';
import { unzipSync } from 'fflate';
import Papa from 'papaparse';

export function signature(bytes, text) {
  assert.equal(Buffer.from(bytes).subarray(0, text.length).toString('latin1'), text);
}

export function archive(download) {
  signature(download.bytes, 'PK\x03\x04');
  return Object.fromEntries(Object.entries(unzipSync(new Uint8Array(download.bytes))).map(([name, bytes]) => [name, Buffer.from(bytes)]));
}

export function csvRows(bytes) {
  const result = Papa.parse(Buffer.from(bytes).toString('utf8').replace(/^\uFEFF/, ''), { skipEmptyLines: true });
  assert.deepEqual(result.errors, [], 'download is valid CSV');
  return result.data;
}

export async function pixels(bytes, format, width, height) {
  const magic = { png: '\x89PNG\r\n\x1a\n', jpeg: '\xff\xd8\xff', webp: 'RIFF' };
  signature(bytes, magic[format]);
  if (format === 'webp') assert.equal(Buffer.from(bytes).subarray(8, 12).toString(), 'WEBP');
  const metadata = await sharp(bytes).metadata();
  assert.equal(metadata.format, format);
  assert.equal(metadata.width, width);
  assert.equal(metadata.height, height);
  return sharp(bytes).toColourspace('srgb').ensureAlpha().raw().toBuffer();
}

export function near(actual, expected, tolerance = 5) {
  assert.equal(actual.length, expected.length);
  actual.forEach((value, index) => assert.ok(Math.abs(value - expected[index]) <= tolerance, `channel ${index}: ${value}, expected ${expected[index]} ± ${tolerance}`));
}

export async function readPdf(bytes, inspect, password) {
  signature(bytes, '%PDF-');
  const task = getDocument({ data: Uint8Array.from(bytes), verbosity: 0, password,
    standardFontDataUrl: new URL('../node_modules/pdfjs-dist/standard_fonts/', import.meta.url).pathname });
  try { return await inspect(await task.promise); }
  finally { await task.destroy(); }
}

export async function pdfPages(bytes, expected, rotations) {
  return readPdf(bytes, async document => {
    assert.equal(document.numPages, expected.length);
    for (let index = 0; index < expected.length; index++) {
      const page = await document.getPage(index + 1);
      const text = (await page.getTextContent()).items.filter(item => 'str' in item).map(item => item.str).join(' ').replace(/\s+/g, ' ').trim();
      assert.equal(text, expected[index], `page ${index + 1} text/order`);
      if (rotations) assert.equal(page.rotate, rotations[index]);
      page.cleanup();
    }
  });
}

export async function renderedPage(page, scale = 1) {
  const viewport = page.getViewport({ scale });
  const canvas = createCanvas(Math.ceil(viewport.width), Math.ceil(viewport.height));
  const context = canvas.getContext('2d');
  await page.render({ canvas: null, canvasContext: context, viewport, background: '#ffffff' }).promise;
  return { width: canvas.width, height: canvas.height, data: context.getImageData(0, 0, canvas.width, canvas.height).data };
}

export async function hasPicture(page) {
  const operations = await page.getOperatorList();
  assert.ok(operations.fnArray.some(op => [OPS.paintImageXObject, OPS.paintInlineImageXObject, OPS.paintImageXObjectRepeat].includes(op)), 'page paints an embedded picture');
}

// Base kit pages deliberately ask the user which action to take.
export async function pickAction(page, name) {
  const picker = page.locator('[data-action-picker]');
  await picker.waitFor({ state: 'visible' });
  const choice = picker.getByRole('button', { name, exact: true });
  if (!await choice.isVisible()) await picker.locator('button[aria-expanded=false]').click();
  await choice.click();
}

function boxes(bytes, start = 0, end = bytes.length) {
  const found = [];
  while (start + 8 <= end) {
    let size = bytes.readUInt32BE(start);
    const type = bytes.toString('latin1', start + 4, start + 8);
    const header = size === 1 ? 16 : 8;
    if (size === 1) size = Number(bytes.readBigUInt64BE(start + 8));
    if (size === 0) size = end - start;
    assert.ok(size >= header && start + size <= end, `invalid ${type} box size`);
    found.push({ type, start: start + header, end: start + size });
    start += size;
  }
  assert.equal(start, end, 'ISO BMFF boxes cover their parent');
  return found;
}

export function movieInfo(bytes) {
  assert.equal(bytes.toString('ascii', 4, 8), 'ftyp');
  const moov = boxes(bytes).find(box => box.type === 'moov');
  assert.ok(moov, 'movie header');
  const children = boxes(bytes, moov.start, moov.end);
  const mvhd = children.find(box => box.type === 'mvhd');
  assert.ok(mvhd, 'movie duration header');
  const long = bytes[mvhd.start] === 1;
  const time = mvhd.start + (long ? 20 : 12);
  const ticks = long ? Number(bytes.readBigUInt64BE(time + 4)) : bytes.readUInt32BE(time + 4);
  const tracks = children.filter(box => box.type === 'trak').map(track => {
    const media = boxes(bytes, track.start, track.end).find(box => box.type === 'mdia');
    assert.ok(media);
    const handler = boxes(bytes, media.start, media.end).find(box => box.type === 'hdlr');
    assert.ok(handler);
    return bytes.toString('ascii', handler.start + 8, handler.start + 12);
  });
  return { duration: ticks / bytes.readUInt32BE(time), tracks };
}

export function waveInfo(bytes) {
  signature(bytes, 'RIFF');
  assert.equal(bytes.toString('ascii', 8, 12), 'WAVE');
  assert.equal(bytes.readUInt32LE(4) + 8, bytes.length);
  let format, data;
  for (let offset = 12; offset + 8 <= bytes.length;) {
    const type = bytes.toString('ascii', offset, offset + 4);
    const length = bytes.readUInt32LE(offset + 4);
    assert.ok(offset + 8 + length <= bytes.length);
    if (type === 'fmt ') format = offset + 8;
    if (type === 'data') data = bytes.subarray(offset + 8, offset + 8 + length);
    offset += 8 + length + (length % 2);
  }
  assert.ok(format !== undefined && data, 'WAV format and data chunks');
  return {
    channels: bytes.readUInt16LE(format + 2), rate: bytes.readUInt32LE(format + 4),
    frames: data.length / bytes.readUInt16LE(format + 12), data,
  };
}

export function flacInfo(bytes) {
  signature(bytes, 'fLaC');
  assert.equal(bytes[4] & 0x7f, 0, 'first FLAC metadata block is STREAMINFO');
  assert.equal(bytes.readUIntBE(5, 3), 34);
  const packed = bytes.readBigUInt64BE(18);
  return {
    rate: Number(packed >> 44n), channels: Number((packed >> 41n) & 7n) + 1,
    bits: Number((packed >> 36n) & 31n) + 1, samples: Number(packed & 0xfffffffffn),
  };
}

// The media element must decode data and advance playback, as well as accept the header.
export async function playableMedia(page, bytes, kind, duration) {
  const actual = await page.evaluate(async ({ base64, kind }) => {
    const blob = new Blob([Uint8Array.from(atob(base64), byte => byte.charCodeAt(0))]);
    const url = URL.createObjectURL(blob);
    const media = document.createElement(kind);
    media.muted = true;
    media.playsInline = true;
    document.body.append(media);
    let timer;
    try {
      return await new Promise((resolve, reject) => {
        timer = setTimeout(() => reject(new Error('Media playback did not advance')), 8000);
        media.addEventListener('error', () => reject(new Error(media.error?.message || 'Media decode failed')), { once: true });
        media.addEventListener('timeupdate', () => {
          if (media.currentTime > 0 && (kind === 'audio' || media.videoWidth > 0)) resolve(media.duration);
        });
        media.src = url;
        media.play().catch(reject);
      });
    } finally {
      clearTimeout(timer);
      media.pause();
      media.remove();
      URL.revokeObjectURL(url);
    }
  }, { base64: bytes.toString('base64'), kind });
  assert.ok(Math.abs(actual - duration) <= 0.04, `played ${actual} s, expected ${duration} s`);
}

export function mp4VideoPackets(bytes) {
  const moov = boxes(bytes).find(box => box.type === 'moov');
  assert.ok(moov);
  for (const track of boxes(bytes, moov.start, moov.end).filter(box => box.type === 'trak')) {
    const child = (parent, type) => {
      const found = boxes(bytes, parent.start, parent.end).find(box => box.type === type);
      assert.ok(found, type);
      return found;
    };
    const media = child(track, 'mdia');
    const handler = child(media, 'hdlr');
    if (bytes.toString('ascii', handler.start + 8, handler.start + 12) !== 'vide') continue;
    const table = child(child(media, 'minf'), 'stbl');
    const sizes = child(table, 'stsz').start + 4;
    const uniformSize = bytes.readUInt32BE(sizes);
    const count = bytes.readUInt32BE(sizes + 4);
    const map = child(table, 'stsc').start + 4;
    const entries = Array.from({ length: bytes.readUInt32BE(map) }, (_, index) => {
      const offset = map + 4 + index * 12;
      return { firstChunk: bytes.readUInt32BE(offset), count: bytes.readUInt32BE(offset + 4) };
    });
    const offsets = boxes(bytes, table.start, table.end).find(box => ['stco', 'co64'].includes(box.type));
    assert.ok(offsets);
    const width = offsets.type === 'co64' ? 8 : 4;
    const packets = [];
    let entry = 0;
    for (let i = 0; i < bytes.readUInt32BE(offsets.start + 4); i++) {
      if (entries[entry + 1]?.firstChunk === i + 1) entry++;
      const location = offsets.start + 8 + i * width;
      let at = width === 8 ? Number(bytes.readBigUInt64BE(location)) : bytes.readUInt32BE(location);
      for (let j = 0; j < entries[entry].count; j++) {
        const size = uniformSize || bytes.readUInt32BE(sizes + 8 + packets.length * 4);
        assert.ok(at + size <= bytes.length);
        packets.push(bytes.subarray(at, at + size));
        at += size;
      }
    }
    assert.equal(packets.length, count);
    return packets;
  }
  assert.fail('No video track found');
}

function ebmlVideo(bytes) {
  function vint(at, id = false) {
    let width = 1;
    while (width <= 8 && !(bytes[at] & (0x80 >> (width - 1)))) width++;
    assert.ok(width <= 8 && at + width <= bytes.length, 'EBML variable-width integer');
    let value = BigInt(id ? bytes[at] : bytes[at] & (0xff >> width));
    for (let i = 1; i < width; i++) value = value * 256n + BigInt(bytes[at + i]);
    return { width, value };
  }
  function* elements(start, end) {
    while (start < end) {
      const id = vint(start, true);
      const length = vint(start + id.width);
      const data = start + id.width + length.width;
      const stop = length.value === (1n << BigInt(7 * length.width)) - 1n ? end : data + Number(length.value);
      assert.ok(stop <= end);
      yield { id: Number(id.value), start: data, end: stop };
      start = stop;
    }
  }
  signature(bytes, '\x1a\x45\xdf\xa3');
  const children = element => [...elements(element.start, element.end)];
  const segment = [...elements(0, bytes.length)].find(element => element.id === 0x18538067);
  assert.ok(segment);
  const sections = children(segment);
  const tracks = sections.find(element => element.id === 0x1654ae6b);
  assert.ok(tracks);
  const uint = element => bytes.readUIntBE(element.start, element.end - element.start);
  const video = children(tracks).map(children).find(track => track.some(item => item.id === 0x83 && uint(item) === 1));
  assert.ok(video, 'video track');
  return { vint, children, sections, uint, video };
}

export function webmVideoInfo(bytes) {
  const { children, uint, video } = ebmlVideo(bytes);
  const codec = video.find(item => item.id === 0x86);
  const settings = children(video.find(item => item.id === 0xe0));
  return {
    codec: bytes.toString('ascii', codec.start, codec.end),
    width: uint(settings.find(item => item.id === 0xb0)),
    height: uint(settings.find(item => item.id === 0xba)),
  };
}

export function mkvVideoPackets(bytes) {
  const { vint, children, sections, uint, video } = ebmlVideo(bytes);
  const number = uint(video.find(item => item.id === 0xd7));
  assert.ok(sections.some(element => element.id === 0x1c53bb6b), 'seek cues');
  const packets = [];
  for (const cluster of sections.filter(element => element.id === 0x1f43b675)) {
    for (const item of children(cluster)) {
      const block = item.id === 0xa3 ? item : item.id === 0xa0 ? children(item).find(child => child.id === 0xa1) : undefined;
      if (!block) continue;
      const track = vint(block.start);
      if (Number(track.value) !== number) continue;
      assert.equal(bytes[block.start + track.width + 2] & 6, 0, 'unlaced video packet');
      packets.push(bytes.subarray(block.start + track.width + 3, block.end));
    }
  }
  return packets;
}

export function mp4SampleEntries(bytes) {
  const child = (parent, type) => {
    const match = boxes(bytes, parent.start, parent.end).find(box => box.type === type);
    assert.ok(match, type);
    return match;
  };
  const movie = child({ start: 0, end: bytes.length }, 'moov');
  return boxes(bytes, movie.start, movie.end).filter(box => box.type === 'trak').map(track => {
    const media = child(track, 'mdia');
    const table = child(child(media, 'minf'), 'stbl');
    const descriptions = child(table, 'stsd');
    const entries = boxes(bytes, descriptions.start + 8, descriptions.end);
    assert.equal(entries.length, bytes.readUInt32BE(descriptions.start + 4));
    return entries.map(entry => entry.type);
  });
}

export function gifInfo(bytes) {
  signature(bytes, 'GIF89a');
  const width = bytes.readUInt16LE(6), height = bytes.readUInt16LE(8);
  const paletteBytes = packed => packed & 0x80 ? 3 * (2 << (packed & 7)) : 0;
  let at = 13 + paletteBytes(bytes[10]), frames = 0, delayMs = 0, loops = null;
  function skipSubBlocks() {
    while (bytes[at]) at += 1 + bytes[at];
    assert.ok(at < bytes.length, 'GIF data terminator');
    at++;
  }
  while (at < bytes.length) {
    const block = bytes[at++];
    if (block === 0x3b) {
      assert.equal(at, bytes.length, 'GIF trailer');
      return { width, height, frames, delayMs, loops };
    }
    if (block === 0x21) {
      const kind = bytes[at++];
      if (kind === 0xf9) delayMs += bytes.readUInt16LE(at + 2) * 10;
      if (kind === 0xff && bytes.toString('ascii', at + 1, at + 12) === 'NETSCAPE2.0') {
        loops = bytes.readUInt16LE(at + 14);
      }
      skipSubBlocks();
    } else {
      assert.equal(block, 0x2c, 'GIF image descriptor');
      at += 9 + paletteBytes(bytes[at + 8]) + 1;
      skipSubBlocks();
      frames++;
    }
  }
  assert.fail('No GIF trailer found');
}
