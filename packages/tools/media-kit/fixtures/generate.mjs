// Independent synthetic media. No platform codecs and no muxing library.
import { writeFileSync } from 'node:fs';

const rate = 48000;
const pcmFrames = rate * 2;
const pcm = Buffer.alloc(pcmFrames * 4);
for (let i = 0; i < pcmFrames; i++) {
  pcm.writeInt16LE(Math.round(Math.sin(2 * Math.PI * 440 * i / rate) * 12000), i * 4);
  pcm.writeInt16LE(Math.round(Math.sin(2 * Math.PI * 880 * i / rate) * 12000), i * 4 + 2);
}

const ascii = value => Buffer.from(value, 'ascii');
const concat = (...values) => Buffer.concat(values);
const zero = count => Buffer.alloc(count);
function ints(width, values, endian = 'BE') {
  const bytes = Buffer.alloc(width * values.length);
  values.forEach((value, index) => bytes['writeUInt' + endian](value, index * width, width));
  return bytes;
}
const u16 = (...values) => ints(2, values);
const u32 = (...values) => ints(4, values);
const le16 = (...values) => ints(2, values, 'LE');
const le32 = (...values) => ints(4, values, 'LE');
const wav = concat(ascii('RIFF'), le32(36 + pcm.length), ascii('WAVEfmt '),
  le32(16), le16(1, 2), le32(rate, rate * 4), le16(4, 16), ascii('data'), le32(pcm.length), pcm);

class Bits {
  data = [];
  byte = 0;
  used = 0;
  bit(value) {
    this.byte = (this.byte << 1) | (value & 1);
    if (++this.used === 8) {
      this.data.push(this.byte);
      this.byte = this.used = 0;
    }
  }
  fixed(value, count) {
    for (let i = count - 1; i >= 0; i--) this.bit(value >>> i);
  }
  ue(value) {
    const width = Math.floor(Math.log2(value + 1));
    this.fixed(0, width);
    this.fixed(value + 1, width + 1);
  }
  se(value) { this.ue(value <= 0 ? -2 * value : 2 * value - 1); }
  align() { while (this.used) this.bit(0); }
  raw(count, value) { for (let i = 0; i < count; i++) this.data.push(value); }
  nal(header) {
    this.bit(1);
    this.align();
    const bytes = [header];
    let zeros = 0;
    for (const byte of this.data) {
      if (zeros >= 2 && byte <= 3) { bytes.push(3); zeros = 0; }
      bytes.push(byte);
      zeros = byte === 0 ? zeros + 1 : 0;
    }
    return Buffer.from(bytes);
  }
}

const sps = new Bits();
sps.fixed(66, 8); sps.fixed(0xc0, 8); sps.fixed(10, 8); // Constrained Baseline, Level 1
sps.ue(0); sps.ue(0); sps.ue(2); sps.ue(1); sps.bit(0); // SPS id, 4-bit frame number, POC 2, one reference
sps.ue(3); sps.ue(3); sps.bit(1); sps.bit(1); sps.bit(0); sps.bit(0); // 4 × 4 macroblocks, no crop or VUI
const spsNal = sps.nal(0x67);
const pps = new Bits();
pps.ue(0); pps.ue(0); pps.bit(0); pps.bit(0); pps.ue(0); // CAVLC, one slice group
pps.ue(0); pps.ue(0); pps.bit(0); pps.fixed(0, 2); // One default reference, no weighting
pps.se(0); pps.se(0); pps.se(0); pps.bit(0); pps.bit(0); pps.bit(0);
const ppsNal = pps.nal(0x68);

const fps = 25;
const colors = [[81, 90, 240], [145, 54, 34], [41, 240, 110], [210, 16, 146]]; // Y, Cb, Cr
const samples = colors.flatMap(([y, cb, cr], second) =>
  Array.from({ length: fps }, (_, frame) => {
    const slice = new Bits();
    slice.ue(0); slice.ue(frame ? 0 : 2); slice.ue(0); slice.fixed(frame % 16, 4);
    if (frame === 0) {
      slice.ue(second % 2); slice.bit(0); slice.bit(0); // IDR id and reference flags
      slice.se(0);
      for (let mb = 0; mb < 16; mb++) {
        slice.ue(25); slice.align(); // I_PCM, then raw 4:2:0 samples
        slice.raw(256, y); slice.raw(64, cb); slice.raw(64, cr);
      }
    } else {
      slice.bit(0); slice.bit(0); slice.bit(0); // Default references, no reordering, no adaptive marking
      slice.se(0); slice.ue(16); // All macroblocks are P_Skip
    }
    const nal = slice.nal(frame ? 0x41 : 0x65);
    return concat(u32(nal.length), nal);
  }));

const box = (id, ...payload) => concat(u32(8 + payload.reduce((n, part) => n + part.length, 0)), ascii(id), ...payload);
const full = (id, flags, ...payload) => box(id, u32(flags), ...payload);
const matrix = u32(0x10000, 0, 0, 0, 0x10000, 0, 0, 0, 0x40000000);
const avcC = box('avcC', Buffer.from([1, 66, 0xc0, 10, 0xff, 0xe1]), u16(spsNal.length), spsNal,
  Buffer.from([1]), u16(ppsNal.length), ppsNal);
const avc1 = box('avc1', zero(6), u16(1), zero(16), u16(64, 64), u32(0x480000, 0x480000, 0),
  u16(1), zero(32), u16(24, 0xffff), avcC);
const sowt = box('sowt', zero(6), u16(1, 0, 0), u32(0), u16(2, 16, 0, 0), u32(rate * 65536));
const dref = box('dinf', full('dref', 0, u32(1), full('url ', 1)));

function handler(type, name) {
  return full('hdlr', 0, u32(0), ascii(type), zero(12), ascii(name + '\0'));
}
function track({ video, offset, count, timescale, delta }) {
  const duration = count * delta;
  const id = video ? 1 : 2;
  const sampleSize = video ? u32(0, count, ...samples.map(sample => sample.length)) : u32(4, count);
  const sync = video ? full('stss', 0, u32(colors.length, ...colors.map((_, index) => 1 + index * fps))) : zero(0);
  const stbl = box('stbl', full('stsd', 0, u32(1), video ? avc1 : sowt),
    full('stts', 0, u32(1, count, delta)), full('stsc', 0, u32(1, 1, count, 1)),
    full('stsz', 0, sampleSize), full('stco', 0, u32(1, offset)), sync);
  return box('trak',
    full('tkhd', 7, u32(0, 0, id, 0, duration * 1000 / timescale, 0, 0),
      u16(0, 0, video ? 0 : 0x100, 0), matrix, u32(video ? 64 * 65536 : 0, video ? 64 * 65536 : 0)),
    box('mdia', full('mdhd', 0, u32(0, 0, timescale, duration), u16(0x55c4, 0)),
      handler(video ? 'vide' : 'soun', video ? 'VideoHandler' : 'SoundHandler'),
      box('minf', video ? full('vmhd', 1, u16(0, 0, 0, 0)) : full('smhd', 0, u16(0, 0)), dref, stbl)));
}

const title = 'Private fixture title';
const locationKey = 'com.apple.quicktime.location.ISO6709';
function tags() {
  const keys = full('keys', 0, u32(2),
    box('mdta', ascii('com.apple.quicktime.title')), box('mdta', ascii(locationKey)));
  const item = (index, value) => {
    const data = full('data', 1, u32(0), ascii(value));
    return concat(u32(data.length + 8, index), data);
  };
  return box('udta', box('meta', handler('mdta', ''), keys, box('ilst',
    item(1, title), item(2, '+00.0000+000.0000/'))));
}
function movie(withAudio) {
  const ftyp = box('ftyp', ascii(withAudio ? 'qt  ' : 'isom'), u32(0), ascii(withAudio ? 'qt  ' : 'isomiso2avc1mp41'));
  const video = concat(...samples);
  const offset = ftyp.length + 8;
  const mdat = box('mdat', video, withAudio ? pcm : zero(0));
  const mvhd = full('mvhd', 0, u32(0, 0, 1000, 4000, 0x10000), u16(0x100, 0), zero(8), matrix,
    zero(24), u32(withAudio ? 3 : 2));
  const moov = box('moov', mvhd,
    track({ video: true, offset, count: samples.length, timescale: 1000, delta: 40 }),
    ...(withAudio ? [track({ video: false, offset: offset + video.length, count: pcmFrames, timescale: rate, delta: 1 }), tags()] : []));
  return concat(ftyp, mdat, moov);
}

for (const [name, bytes] of [['tone.wav', wav], ['gop.mp4', movie(false)], ['gop-av.mov', movie(true)]]) {
  writeFileSync(new URL(name, import.meta.url), bytes);
}
