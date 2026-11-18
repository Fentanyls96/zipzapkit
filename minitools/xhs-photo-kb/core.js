// Pure logic for the photo tool. Classic script (ES2017): no DOM here, so it also runs in tests.
(function (root) {
  'use strict';
  var KB = 1024;
  var PRESETS = [
    { id: 'one', name: '一寸', width: 295, height: 413 },
    { id: 'small-two', name: '小二寸', width: 413, height: 531 },
    { id: 'two', name: '二寸', width: 413, height: 579 }
  ];
  var SIZE_STEPS = [20, 30, 50, 100, 200];

  /** Whole number within [min, max], or null when the text is not one. */
  function readInt(text, min, max) {
    var s = String(text == null ? '' : text).trim();
    if (!/^[0-9]{1,6}$/.test(s)) return null;
    var n = parseInt(s, 10);
    return n >= min && n <= max ? n : null;
  }

  /** Smallest zoom at which the image still covers the whole frame. */
  function coverScale(imageWidth, imageHeight, frameWidth, frameHeight) {
    return Math.max(frameWidth / imageWidth, frameHeight / imageHeight);
  }

  /** Keep the image covering the frame: offset is the image centre relative to the frame centre, in frame pixels. */
  function clampOffset(view, imageWidth, imageHeight, frameWidth, frameHeight) {
    var least = coverScale(imageWidth, imageHeight, frameWidth, frameHeight);
    var scale = Math.min(Math.max(view.scale, least), least * 8);
    var maxX = Math.max(0, (imageWidth * scale - frameWidth) / 2);
    var maxY = Math.max(0, (imageHeight * scale - frameHeight) / 2);
    return { scale: scale, x: Math.min(Math.max(view.x, -maxX), maxX), y: Math.min(Math.max(view.y, -maxY), maxY) };
  }

  /** The part of the image shown inside the frame, in image pixels. */
  function sourceRect(view, imageWidth, imageHeight, frameWidth, frameHeight) {
    var v = clampOffset(view, imageWidth, imageHeight, frameWidth, frameHeight);
    var width = Math.min(imageWidth, frameWidth / v.scale), height = Math.min(imageHeight, frameHeight / v.scale);
    var x = imageWidth / 2 - v.x / v.scale - width / 2, y = imageHeight / 2 - v.y / v.scale - height / 2;
    return { x: Math.min(Math.max(x, 0), imageWidth - width), y: Math.min(Math.max(y, 0), imageHeight - height), width: width, height: height };
  }

  /** Sizes to pass through when shrinking: halve until the target is reached, which keeps edges clean. */
  function shrinkSteps(fromWidth, fromHeight, toWidth, toHeight) {
    var steps = [], w = fromWidth, h = fromHeight;
    while (w / 2 >= toWidth && h / 2 >= toHeight) { w = Math.round(w / 2); h = Math.round(h / 2); steps.push({ width: w, height: h }); }
    if (!steps.length || steps[steps.length - 1].width !== toWidth || steps[steps.length - 1].height !== toHeight) steps.push({ width: toWidth, height: toHeight });
    return steps;
  }

  /** EXIF orientation (1–8) of a JPEG, or 1 when absent or unreadable. */
  function readJpegOrientation(bytes) {
    if (!bytes || bytes.length < 4 || bytes[0] !== 0xff || bytes[1] !== 0xd8) return 1;
    var at = 2;
    while (at + 4 <= bytes.length) {
      if (bytes[at] !== 0xff) return 1;
      var marker = bytes[at + 1], size = (bytes[at + 2] << 8) | bytes[at + 3];
      if (marker === 0xda || marker === 0xd9 || size < 2) return 1;
      if (marker === 0xe1 && at + 10 <= bytes.length && bytes[at + 4] === 0x45 && bytes[at + 5] === 0x78 && bytes[at + 6] === 0x69 && bytes[at + 7] === 0x66) {
        var tiff = at + 10, end = Math.min(bytes.length, at + 2 + size);
        if (tiff + 8 > end) return 1;
        var little = bytes[tiff] === 0x49 && bytes[tiff + 1] === 0x49;
        if (!little && !(bytes[tiff] === 0x4d && bytes[tiff + 1] === 0x4d)) return 1;
        var u16 = function (p) { return little ? bytes[p] | (bytes[p + 1] << 8) : (bytes[p] << 8) | bytes[p + 1]; };
        var u32 = function (p) { return little ? (bytes[p] | (bytes[p + 1] << 8) | (bytes[p + 2] << 16) | (bytes[p + 3] << 24)) >>> 0 : ((bytes[p] << 24) | (bytes[p + 1] << 16) | (bytes[p + 2] << 8) | bytes[p + 3]) >>> 0; };
        var dir = tiff + u32(tiff + 4);
        if (dir + 2 > end) return 1;
        var count = u16(dir);
        for (var i = 0; i < count; i++) {
          var entry = dir + 2 + i * 12;
          if (entry + 12 > end) return 1;
          if (u16(entry) === 0x0112) { var value = u16(entry + 8); return value >= 1 && value <= 8 ? value : 1; }
        }
        return 1;
      }
      at += 2 + size;
    }
    return 1;
  }

  /**
   * Highest quality whose file fits. `encode(quality)` resolves to the byte length at that quality.
   * Resolves to { quality, bytes, fits }: when even the lowest quality is too large, fits is false.
   */
  async function searchQuality(encode, maxBytes) {
    var low = 0.05, high = 0.95;
    var top = await encode(high);
    if (top <= maxBytes) return { quality: high, bytes: top, fits: true };
    var bottom = await encode(low);
    if (bottom > maxBytes) return { quality: low, bytes: bottom, fits: false };
    var best = { quality: low, bytes: bottom, fits: true };
    for (var i = 0; i < 7; i++) {
      var middle = (low + high) / 2, size = await encode(middle);
      if (size <= maxBytes) { best = { quality: middle, bytes: size, fits: true }; low = middle; } else high = middle;
    }
    return best;
  }

  /** Grow a JPEG to at least `minBytes` with comment segments placed right after the start marker. The picture is unchanged. */
  function padJpeg(bytes, minBytes) {
    if (bytes.length >= minBytes || bytes.length < 2 || bytes[0] !== 0xff || bytes[1] !== 0xd8) return bytes;
    var missing = minBytes - bytes.length, segments = [];
    while (missing > 0) {
      // A segment is 2 marker bytes + 2 length bytes + payload; the length field (payload + 2) is at most 65535.
      var payload = Math.min(65533, Math.max(0, missing - 4));
      segments.push(payload);
      missing -= payload + 4;
    }
    var extra = segments.reduce(function (total, payload) { return total + payload + 4; }, 0);
    var out = new Uint8Array(bytes.length + extra), at = 2;
    out[0] = 0xff; out[1] = 0xd8;
    segments.forEach(function (payload) {
      out[at] = 0xff; out[at + 1] = 0xfe; out[at + 2] = ((payload + 2) >> 8) & 0xff; out[at + 3] = (payload + 2) & 0xff;
      for (var i = 0; i < payload; i++) out[at + 4 + i] = 0x20;
      at += payload + 4;
    });
    out.set(bytes.subarray(2), at);
    return out;
  }

  /** "18.6 KB", "2.4 MB". One decimal, never rounded down below the real size at the KB limit. */
  function formatBytes(bytes) {
    if (bytes < KB * KB) return (Math.ceil(bytes / KB * 10) / 10).toFixed(1) + ' KB';
    return (Math.ceil(bytes / KB / KB * 10) / 10).toFixed(1) + ' MB';
  }

  var api = { KB: KB, PRESETS: PRESETS, SIZE_STEPS: SIZE_STEPS, readInt: readInt, coverScale: coverScale, clampOffset: clampOffset, sourceRect: sourceRect,
    shrinkSteps: shrinkSteps, readJpegOrientation: readJpegOrientation, searchQuality: searchQuality, padJpeg: padJpeg, formatBytes: formatBytes };
  if (typeof module === 'object' && module.exports) module.exports = api; else root.PhotoCore = api;
})(typeof self !== 'undefined' ? self : this);
