// Page logic. Classic script, ES2017, no network, no storage: the photo never leaves this page.
(function () {
  'use strict';
  var core = window.PhotoCore;
  var MAX_SIDE = 2400;
  var $ = function (id) { return document.getElementById(id); };
  var el = {
    again: $('again'), pick: $('pick'), edit: $('edit'), done: $('done'), file: $('file'), pickError: $('pickError'),
    stage: $('stage'), frame: $('frame'), view: $('view'), zoom: $('zoom'), presets: $('presets'), custom: $('custom'),
    width: $('width'), height: $('height'), max: $('max'), min: $('min'), steps: $('steps'), editError: $('editError'),
    card: $('card'), thumb: $('thumb'), badge: $('badge'), size: $('size'), dims: $('dims'), rowSource: $('rowSource'),
    rowWanted: $('rowWanted'), rowResult: $('rowResult'), note: $('note'), saved: $('saved'), doneError: $('doneError'),
    followBox: $('followBox'), follow: $('follow'), go: $('go'), save: $('save'), back: $('back'), app: $('app')
  };
  var state = { source: null, view: { scale: 0, x: 0, y: 0 }, frame: { width: 0, height: 0 }, preset: 'one', result: null, busy: false };

  function miniTool() { return window.xhs && window.xhs.miniTool ? window.xhs.miniTool : null; }
  function has(name) { var tool = miniTool(); return !!tool && typeof tool[name] === 'function'; }
  function show(node, on) { node.hidden = !on; }
  function say(node, text) { node.textContent = text || ''; show(node, !!text); }

  function screen(name) {
    show(el.pick, name === 'pick'); show(el.edit, name === 'edit'); show(el.done, name === 'done');
    show(el.again, name !== 'pick'); show(el.go, name === 'edit'); show(el.save, name === 'done'); show(el.back, name === 'done');
    window.scrollTo(0, 0);
  }

  // ---------- choosing and reading the photo ----------
  function readBytes(file) {
    return new Promise(function (resolve, reject) {
      var reader = new FileReader();
      reader.onload = function () { resolve(new Uint8Array(reader.result)); };
      reader.onerror = function () { reject(new Error('read')); };
      reader.readAsArrayBuffer(file);
    });
  }
  function loadImage(file) {
    return new Promise(function (resolve, reject) {
      var url = URL.createObjectURL(file), image = new Image();
      image.onload = function () { resolve({ image: image, url: url }); };
      image.onerror = function () { URL.revokeObjectURL(url); reject(new Error('decode')); };
      image.src = url;
    });
  }
  /** Newer browsers turn the photo upright by themselves; older ones need the EXIF value applied by hand. */
  function browserTurnsPhotos() {
    return !!(window.CSS && CSS.supports && CSS.supports('image-orientation', 'from-image'));
  }
  function drawUpright(image, orientation) {
    var w = image.naturalWidth, h = image.naturalHeight, turned = orientation >= 5;
    var ratio = Math.min(1, MAX_SIDE / Math.max(w, h)), dw = Math.max(1, Math.round(w * ratio)), dh = Math.max(1, Math.round(h * ratio));
    var canvas = el.view;
    canvas.width = turned ? dh : dw; canvas.height = turned ? dw : dh;
    var ctx = canvas.getContext('2d');
    ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.save();
    switch (orientation) {
      case 2: ctx.transform(-1, 0, 0, 1, dw, 0); break;
      case 3: ctx.transform(-1, 0, 0, -1, dw, dh); break;
      case 4: ctx.transform(1, 0, 0, -1, 0, dh); break;
      case 5: ctx.transform(0, 1, 1, 0, 0, 0); break;
      case 6: ctx.transform(0, 1, -1, 0, dh, 0); break;
      case 7: ctx.transform(0, -1, -1, 0, dh, dw); break;
      case 8: ctx.transform(0, -1, 1, 0, 0, dw); break;
      default: break;
    }
    ctx.drawImage(image, 0, 0, dw, dh);
    ctx.restore();
    return { width: turned ? h : w, height: turned ? w : h };
  }
  async function choose(file) {
    say(el.pickError, '');
    if (!file) return;
    if (!/^image\//.test(file.type || 'image/')) { say(el.pickError, '这不是照片。请选一张图片。'); return; }
    try {
      var bytes = await readBytes(file), loaded = await loadImage(file);
      var orientation = browserTurnsPhotos() ? 1 : core.readJpegOrientation(bytes);
      var original = drawUpright(loaded.image, orientation);
      URL.revokeObjectURL(loaded.url);
      state.source = { width: el.view.width, height: el.view.height, originalWidth: original.width, originalHeight: original.height, bytes: bytes.length };
      state.view = { scale: 0, x: 0, y: 0 }; state.result = null; el.zoom.value = '0';
      screen('edit'); layout();
    } catch (error) {
      say(el.pickError, '这张照片打不开。请换一张，或先在相册里另存为 JPG。');
    }
  }

  // ---------- size and limits ----------
  function target() {
    if (state.preset !== 'custom') {
      var preset = core.PRESETS.filter(function (item) { return item.id === state.preset; })[0];
      return { width: preset.width, height: preset.height };
    }
    var width = core.readInt(el.width.value, 20, 4000), height = core.readInt(el.height.value, 20, 4000);
    return width && height ? { width: width, height: height } : null;
  }
  function limits() {
    var max = core.readInt(el.max.value, 2, 9999), minText = el.min.value.trim(), min = minText ? core.readInt(minText, 1, 9999) : 0;
    if (max === null) return { error: '“不超过”请填 2 到 9999 之间的整数。' };
    if (min === null) return { error: '“不小于”请填整数，或留空。' };
    if (min && min >= max) return { error: '“不小于”要比“不超过”小。' };
    return { max: max, min: min };
  }
  function renderChips() {
    el.presets.textContent = '';
    core.PRESETS.concat([{ id: 'custom', name: '自定义' }]).forEach(function (item) {
      var chip = document.createElement('button');
      chip.type = 'button'; chip.className = 'chip' + (state.preset === item.id ? ' on' : ''); chip.textContent = item.name;
      chip.setAttribute('aria-pressed', String(state.preset === item.id));
      if (item.width) { var small = document.createElement('small'); small.textContent = item.width + '×' + item.height; chip.appendChild(small); }
      chip.addEventListener('click', function () { state.preset = item.id; show(el.custom, item.id === 'custom'); renderChips(); layout(); });
      el.presets.appendChild(chip);
    });
    el.steps.textContent = '';
    core.SIZE_STEPS.forEach(function (kb) {
      var chip = document.createElement('button');
      chip.type = 'button'; chip.className = 'chip' + (el.max.value.trim() === String(kb) ? ' on' : ''); chip.textContent = kb + ' KB';
      chip.addEventListener('click', function () { el.max.value = String(kb); renderChips(); });
      el.steps.appendChild(chip);
    });
  }

  // ---------- the crop frame ----------
  function layout() {
    if (!state.source || el.edit.hidden) return;
    var size = target() || { width: 295, height: 413 };
    var room = { width: Math.max(80, el.stage.clientWidth - 40), height: el.stage.clientHeight - 36 };
    var fit = Math.min(room.width / size.width, room.height / size.height);
    state.frame = { width: Math.round(size.width * fit), height: Math.round(size.height * fit) };
    el.frame.style.width = state.frame.width + 'px'; el.frame.style.height = state.frame.height + 'px';
    place();
  }
  function place() {
    var s = state.source, f = state.frame;
    state.view = core.clampOffset(state.view, s.width, s.height, f.width, f.height);
    var v = state.view;
    el.view.style.transform = 'translate(' + (v.x - s.width * v.scale / 2) + 'px,' + (v.y - s.height * v.scale / 2) + 'px) scale(' + v.scale + ')';
  }
  function least() { return core.coverScale(state.source.width, state.source.height, state.frame.width, state.frame.height); }
  function zoomTo(scale) {
    state.view.scale = scale; place();
    el.zoom.value = String(Math.round(Math.min(100, Math.max(0, (state.view.scale / least() - 1) / 3 * 100))));
  }
  var pointers = {}, pinch = null;
  function pointerList() { return Object.keys(pointers).map(function (id) { return pointers[id]; }); }
  function span(list) { return Math.hypot(list[0].x - list[1].x, list[0].y - list[1].y); }
  el.stage.addEventListener('pointerdown', function (event) {
    if (!state.source) return;
    pointers[event.pointerId] = { x: event.clientX, y: event.clientY };
    if (el.stage.setPointerCapture) { try { el.stage.setPointerCapture(event.pointerId); } catch (error) { /* older WebView */ } }
    var list = pointerList();
    pinch = list.length === 2 ? { distance: span(list), scale: state.view.scale } : null;
  });
  el.stage.addEventListener('pointermove', function (event) {
    var before = pointers[event.pointerId];
    if (!before || !state.source) return;
    var now = { x: event.clientX, y: event.clientY };
    pointers[event.pointerId] = now;
    var list = pointerList();
    if (list.length === 1) { state.view.x += now.x - before.x; state.view.y += now.y - before.y; place(); }
    else if (list.length === 2 && pinch && pinch.distance > 0) zoomTo(pinch.scale * span(list) / pinch.distance);
    event.preventDefault();
  });
  function release(event) { delete pointers[event.pointerId]; pinch = null; }
  el.stage.addEventListener('pointerup', release);
  el.stage.addEventListener('pointercancel', release);
  el.zoom.addEventListener('input', function () { if (state.source) { state.view.scale = least() * (1 + Number(el.zoom.value) / 100 * 3); place(); } });

  // ---------- compressing ----------
  function blobOf(canvas, quality) {
    return new Promise(function (resolve, reject) {
      canvas.toBlob(function (blob) { if (blob) resolve(blob); else reject(new Error('encode')); }, 'image/jpeg', quality);
    });
  }
  function bytesOf(blob) {
    return new Promise(function (resolve, reject) {
      var reader = new FileReader();
      reader.onload = function () { resolve(new Uint8Array(reader.result)); };
      reader.onerror = function () { reject(new Error('read')); };
      reader.readAsArrayBuffer(blob);
    });
  }
  function dataUrlOf(bytes) {
    var text = '';
    for (var at = 0; at < bytes.length; at += 8192) text += String.fromCharCode.apply(null, bytes.subarray(at, at + 8192));
    return 'data:image/jpeg;base64,' + btoa(text);
  }
  function render(size) {
    var s = state.source, f = state.frame, rect = core.sourceRect(state.view, s.width, s.height, f.width, f.height);
    var steps = core.shrinkSteps(Math.round(rect.width), Math.round(rect.height), size.width, size.height), from = el.view, area = rect, canvas = null;
    steps.forEach(function (step) {
      canvas = document.createElement('canvas'); canvas.width = step.width; canvas.height = step.height;
      var ctx = canvas.getContext('2d');
      ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, step.width, step.height);
      ctx.imageSmoothingEnabled = true; if ('imageSmoothingQuality' in ctx) ctx.imageSmoothingQuality = 'high';
      ctx.drawImage(from, area.x, area.y, area.width, area.height, 0, 0, step.width, step.height);
      from = canvas; area = { x: 0, y: 0, width: step.width, height: step.height };
    });
    return canvas;
  }
  async function compress() {
    if (state.busy || !state.source) return;
    var size = target(), limit = limits();
    if (!size) { say(el.editError, '宽和高请填 20 到 4000 之间的整数。'); return; }
    if (limit.error) { say(el.editError, limit.error); return; }
    say(el.editError, ''); state.busy = true; el.go.disabled = true; el.go.textContent = '压缩中…';
    try {
      var canvas = render(size), blobs = {};
      var found = await core.searchQuality(async function (quality) { var blob = await blobOf(canvas, quality); blobs[quality] = blob; return blob.size; }, limit.max * core.KB);
      var bytes = await bytesOf(blobs[found.quality]);
      if (found.fits && limit.min) bytes = core.padJpeg(bytes, limit.min * core.KB);
      state.result = { bytes: bytes, url: dataUrlOf(bytes), fits: found.fits && bytes.length <= limit.max * core.KB, size: size, limit: limit };
      showResult();
    } catch (error) {
      say(el.editError, '压缩没有完成。请换一张照片再试。');
    } finally {
      state.busy = false; el.go.disabled = false; el.go.textContent = '压缩';
    }
  }
  function showResult() {
    var r = state.result, s = state.source, pixels = r.size.width + ' × ' + r.size.height;
    el.card.className = 'card' + (r.fits ? '' : ' over');
    el.thumb.src = r.url;
    el.badge.textContent = r.fits ? '符合要求' : '超出上限';
    el.size.textContent = core.formatBytes(r.bytes.length);
    el.dims.textContent = pixels + ' 像素 · JPG';
    el.rowSource.textContent = s.originalWidth + ' × ' + s.originalHeight + ' · ' + core.formatBytes(s.bytes);
    el.rowWanted.textContent = pixels + ' · ' + (r.limit.min ? r.limit.min + '–' + r.limit.max + ' KB' : '≤ ' + r.limit.max + ' KB');
    el.rowResult.textContent = pixels + ' · ' + core.formatBytes(r.bytes.length);
    el.note.textContent = r.fits ? '各考试要求不同，请以报名网站的说明为准。' : '画质已降到最低，仍超过上限。请调大上限，或选小一些的尺寸。';
    say(el.saved, ''); say(el.doneError, ''); show(el.followBox, false);
    el.save.disabled = false; el.save.textContent = '保存到相册';
    screen('done');
  }

  // ---------- saving and following ----------
  async function save() {
    if (!state.result || state.busy) return;
    state.busy = true; el.save.disabled = true; say(el.doneError, '');
    try {
      if (has('saveImageToPhotosAlbum')) {
        var path = state.result.url;
        if (has('writeTempFile')) { try { path = (await miniTool().writeTempFile({ data: state.result.url })).filePath || path; } catch (error) { /* fall back to the data URI */ } }
        await miniTool().saveImageToPhotosAlbum({ filePath: path });
        say(el.saved, '已保存到相册。上传前，请在报名网站再核对一次大小。');
      } else {
        // Outside the app (a desktop browser used for checking): hand the file to the browser instead.
        var link = document.createElement('a');
        link.href = state.result.url; link.download = 'photo-' + state.result.size.width + 'x' + state.result.size.height + '.jpg';
        document.body.appendChild(link); link.click(); link.remove();
        say(el.saved, '已下载。');
      }
      offerFollow();
    } catch (error) {
      say(el.doneError, '没有保存成功。请允许访问相册后再试一次。');
    } finally {
      state.busy = false; el.save.disabled = false;
    }
  }
  async function offerFollow() {
    if (!has('followAuthor') || !has('getFollowStatus')) return;
    try { var status = await miniTool().getFollowStatus(); show(el.followBox, !!status && status.follow_status === 0); } catch (error) { /* stay hidden */ }
  }
  el.follow.addEventListener('click', async function () {
    if (!has('followAuthor')) return;
    try { var result = await miniTool().followAuthor(); if (result && result.follow_status === 1) show(el.followBox, false); } catch (error) { /* closed or rate-limited: leave the button */ }
  });

  // ---------- container insets ----------
  async function fitContainer() {
    if (!has('getWindowInfo')) return;
    try {
      var info = await miniTool().getWindowInfo(), top = 12, area = info && info.safeArea, buttons = (info && info.menuButtons) || {};
      if (area && area.top > 0) top = Math.max(top, area.top + 4);
      ['back', 'me', 'share'].forEach(function (name) { var rect = buttons[name]; if (rect && rect.top < 120) top = Math.max(top, rect.bottom + 8); });
      el.app.style.paddingTop = top + 'px';
      if (area && info.windowHeight > area.bottom) el.app.style.paddingBottom = (info.windowHeight - area.bottom) + 'px';
    } catch (error) { /* keep the default spacing */ }
  }

  el.file.addEventListener('change', function () { var file = el.file.files && el.file.files[0]; el.file.value = ''; choose(file); });
  el.again.addEventListener('click', function () { el.file.click(); });
  el.go.addEventListener('click', compress);
  el.save.addEventListener('click', save);
  el.back.addEventListener('click', function () { screen('edit'); layout(); });
  [el.width, el.height].forEach(function (input) { input.addEventListener('input', layout); });
  el.max.addEventListener('input', renderChips);
  window.addEventListener('resize', layout);
  renderChips(); screen('pick'); fitContainer();
})();
