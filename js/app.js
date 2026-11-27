/* Kaibaraha Sanchaya — pen capture, live recognition loop, candidate picking and jquery.ime corrections. */
(function ($) {
  'use strict';
  var C = window.KAIBARAHA_CONFIG, core = window.KaibarahaCore, R = window.KaibarahaRecognizers, LANGS = window.KAIBARAHA_LANGS;
  var $id = function (id) { return document.getElementById(id); };
  var canvas = $id('pad'), ctx = canvas.getContext('2d'), out = $id('output'), hint = $id('hint'),
      statusEl = $id('status'), dot = $id('dot'), chipsEl = $id('candidates'), countEl = $id('strokeCount'),
      langSel = $id('lang'), engineSel = $id('engine'), commitSel = $id('autocommit'), widthEl = $id('width');

  var strokes = [], current = null, t0 = 0, ink = '#111';
  var pending = null;  // {start,end}: textarea range of the word being written — replaced live on every recognition
  var last = null;     // {start,end}: last committed word, so a different candidate can still be picked
  var cands = [], dirty = false, seq = 0, ctrl = null, recTimer, commitTimer, inflight = Promise.resolve();

  function pref(k, v) { // per-viewer convenience only; the app works without storage
    try { if (v === undefined) return localStorage.getItem('kaibaraha.' + k); localStorage.setItem('kaibaraha.' + k, v); } catch (e) { return null; }
  }
  function lang() { return LANGS.find(function (l) { return l.code === langSel.value; }) || LANGS[0]; }
  function setStatus(msg, state) { statusEl.textContent = msg; dot.className = 'dot' + (state ? ' ' + state : ''); }

  /* ---------- settings ---------- */
  LANGS.forEach(function (l) { langSel.add(new Option(l.name + ' — ' + l.en, l.code)); });
  R.all.forEach(function (r) { engineSel.add(new Option(r.label, r.id)); });
  langSel.value = pref('lang') || C.defaultLang; if (!langSel.value) langSel.value = 'kn';
  engineSel.value = pref('engine') || 'auto'; if (!engineSel.value) engineSel.value = 'auto';
  commitSel.value = pref('autocommit') || String(C.autoCommitMs); if (!commitSel.value) commitSel.value = '0';
  widthEl.value = pref('width') || widthEl.value;

  langSel.onchange = function () { pref('lang', langSel.value); applyLang(); if (strokes.length) inflight = recognize(); };
  engineSel.onchange = function () { pref('engine', engineSel.value); if (strokes.length) inflight = recognize(); };
  commitSel.onchange = function () { pref('autocommit', commitSel.value); if (strokes.length) scheduleCommit(); };
  widthEl.oninput = function () { pref('width', widthEl.value); redraw(); };

  /* ---------- jquery.ime: keyboard corrections in any script without an OS keyboard layout ---------- */
  $(out).ime({ imePath: C.imePath });
  $(out).on('imeMethodChange', function () {
    var im = $(out).data('ime').getIM();
    if (im) pref('im.' + lang().code, im.id);
  });
  function applyLang() {
    var L = lang(), sel = $(out).data('imeselector');
    out.lang = L.code; out.dir = L.dir || 'ltr';
    chipsEl.lang = L.code; chipsEl.dir = out.dir;
    $id('samples').textContent = (L.samples || []).join(' · ');
    if (!sel) return;
    sel.selectLanguage(L.code);
    var im = pref('im.' + L.code) || L.ime;
    if (im) sel.selectIM(im); else sel.disableIM();
  }

  /* ---------- drawing ---------- */
  function resize() {
    var r = canvas.getBoundingClientRect(), dpr = window.devicePixelRatio || 1;
    canvas.width = Math.round(r.width * dpr); canvas.height = Math.round(r.height * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0); redraw();
  }
  function lineW(p, type) { var w = +widthEl.value; return type === 'pen' ? w * (0.6 + p.p * 0.8) : w; }
  function seg(a, b, type) { ctx.lineWidth = lineW(b, type); ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke(); }
  function dotAt(p, type) { ctx.beginPath(); ctx.arc(p.x, p.y, lineW(p, type) / 2, 0, Math.PI * 2); ctx.fill(); }
  function drawStroke(s) { if (s.length === 1) return dotAt(s[0], s.type); for (var i = 1; i < s.length; i++) seg(s[i - 1], s[i], s.type); }
  function prep() { ctx.strokeStyle = ctx.fillStyle = ink; ctx.lineCap = ctx.lineJoin = 'round'; }
  function redraw() {
    var r = canvas.getBoundingClientRect();
    ink = getComputedStyle(canvas).color;
    ctx.clearRect(0, 0, r.width, r.height); prep();
    strokes.forEach(drawStroke); if (current) drawStroke(current);
    hint.hidden = strokes.length > 0 || !!current;
    countEl.textContent = strokes.length + (strokes.length === 1 ? ' stroke' : ' strokes');
  }
  /** Black-on-white crop of the ink, for image-based recognizers (Tesseract). */
  function renderInk(s) {
    var b = core.bbox(s, 24), k = Math.min(3, Math.max(1, 120 / b.h)), c = document.createElement('canvas'), x = c.getContext('2d');
    c.width = Math.ceil(b.w * k); c.height = Math.ceil(b.h * k);
    x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height);
    x.setTransform(k, 0, 0, k, -b.x * k, -b.y * k);
    x.strokeStyle = '#000'; x.lineCap = x.lineJoin = 'round'; x.lineWidth = Math.max(3, +widthEl.value);
    s.forEach(function (st) { x.beginPath(); x.moveTo(st[0].x, st[0].y); st.forEach(function (p) { x.lineTo(p.x + 0.01, p.y); }); x.stroke(); });
    return c;
  }

  function pt(e) { var r = canvas.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top, t: e.timeStamp - t0, p: e.pressure || 0.5 }; }
  canvas.addEventListener('pointerdown', function (e) {
    if (e.button > 0) return;
    e.preventDefault();
    clearTimeout(commitTimer);
    canvas.setPointerCapture(e.pointerId);
    if (!strokes.length) {
      t0 = e.timeStamp;
      if (!pending) { pending = { start: out.selectionStart, end: out.selectionEnd }; last = null; }
    }
    current = [pt(e)]; current.type = e.pointerType;
    hint.hidden = true; prep(); dotAt(current[0], current.type);
  });
  canvas.addEventListener('pointermove', function (e) {
    if (!current) return;
    e.preventDefault();
    var evs = (e.getCoalescedEvents && e.getCoalescedEvents()) || [];
    (evs.length ? evs : [e]).forEach(function (ev) {
      var p = pt(ev), a = current[current.length - 1];
      current.push(p); seg(a, p, current.type);
    });
  });
  function endStroke() {
    if (!current) return;
    strokes.push(current); current = null; redraw();
    dirty = true; clearTimeout(recTimer);
    recTimer = setTimeout(function () { inflight = recognize(); }, C.debounceMs);
    scheduleCommit();
  }
  canvas.addEventListener('pointerup', endStroke);
  canvas.addEventListener('pointercancel', endStroke);
  window.addEventListener('resize', resize);

  /* ---------- live recognition ---------- */
  function recognize() {
    clearTimeout(recTimer); dirty = false;
    if (!strokes.length) return Promise.resolve();
    var my = ++seq, L = lang(), r = canvas.getBoundingClientRect(), snap = strokes.slice();
    if (ctrl) ctrl.abort();
    ctrl = window.AbortController ? new AbortController() : null;
    var opts = { lang: L.hw || L.code, width: r.width, height: r.height, signal: ctrl && ctrl.signal, image: function () { return renderInk(snap); } };
    setStatus('Recognising…', 'busy');
    return R.chain(opts.lang, engineSel.value).then(function (chain) {
      if (!chain.length) return setStatus('No recognizer available for ' + L.en + ' here — try another engine', 'err');
      var lastErr;
      // Auto mode walks the chain: on-device → online → offline OCR, until one answers.
      return chain.reduce(function (p, eng) {
        return p.then(function (done) {
          if (done || my !== seq) return true;
          var t = performance.now();
          return eng.recognize(snap, opts).then(function (res) {
            if (my !== seq) return true; // a newer stroke superseded this request
            res = core.rerank(res, L.script);
            showCandidates(res);
            if (pending && res[0]) setPending(res[0]);
            setStatus(eng.label + ' · ' + Math.round(performance.now() - t) + ' ms' + (res.length ? '' : ' · nothing recognised'));
            return true;
          }, function (err) {
            if (err.name !== 'AbortError') { lastErr = err; console.warn(err); }
            return false;
          });
        });
      }, Promise.resolve(false)).then(function (done) {
        if (!done && my === seq) setStatus('Recognition failed' + (lastErr ? ': ' + lastErr.message : ''), 'err');
      });
    });
  }

  function setPending(text) {
    var r = core.replaceRange(out.value, pending, text);
    out.value = r.value; pending = r.range;
    out.setSelectionRange(r.range.end, r.range.end);
  }
  function insertText(text) {
    var r = core.replaceRange(out.value, { start: out.selectionStart, end: out.selectionEnd }, text);
    out.value = r.value; out.setSelectionRange(r.range.end, r.range.end);
  }

  function scheduleCommit() { clearTimeout(commitTimer); var ms = +commitSel.value; if (ms) commitTimer = setTimeout(commit, ms); }
  /** Accept the current word: wait for its recognition, then clear the pad for the next word. */
  function commit() {
    clearTimeout(commitTimer);
    if (!strokes.length) return Promise.resolve();
    var n = strokes.length;
    if (dirty) inflight = recognize();
    return inflight.then(function () {
      if (strokes.length !== n || current) return; // the writer kept going
      finishWord();
    });
  }
  function finishWord() {
    clearTimeout(commitTimer); clearTimeout(recTimer); dirty = false;
    if (pending && pending.end > pending.start) {
      last = { start: pending.start, end: pending.end };
      if (C.autoSpace && !/\s/.test(out.value.charAt(pending.end))) {
        out.value = core.replaceRange(out.value, { start: pending.end, end: pending.end }, ' ').value;
      }
      var caret = pending.end + (/\s/.test(out.value.charAt(pending.end)) ? 1 : 0);
      out.setSelectionRange(caret, caret);
    } else last = null;
    pending = null; strokes = []; redraw();
  }
  function clearPad() {
    ++seq; if (ctrl) ctrl.abort(); clearTimeout(recTimer); clearTimeout(commitTimer); dirty = false;
    if (pending) setPending('');
    pending = null; strokes = []; current = null; redraw(); showCandidates([]);
  }
  /** Any direct edit of the textarea (typing, IME, paste) ends live tracking: the text is the user's now. */
  function detach() {
    if (!pending && !last && !strokes.length && !cands.length) return;
    ++seq; if (ctrl) ctrl.abort(); clearTimeout(recTimer); clearTimeout(commitTimer); dirty = false;
    pending = null; last = null; strokes = []; redraw(); showCandidates([]);
  }
  out.addEventListener('keydown', function (e) { if (e.key.length === 1 || /^(Backspace|Delete|Enter)$/.test(e.key)) detach(); });
  out.addEventListener('input', detach);

  /* ---------- candidates ---------- */
  function showCandidates(list, active) {
    cands = list; active = active || list[0];
    chipsEl.innerHTML = '';
    if (!list.length) { chipsEl.innerHTML = '<span class="muted">Candidates appear here as you write</span>'; return; }
    list.slice(0, C.maxCandidates).forEach(function (c) {
      var b = document.createElement('button');
      b.type = 'button'; b.className = 'chip' + (c === active ? ' active' : ''); b.textContent = c;
      b.onclick = function () { pick(c); };
      chipsEl.appendChild(b);
    });
  }
  function pick(text) {
    if (pending) {
      ++seq; if (ctrl) ctrl.abort();
      setPending(text); finishWord();
    } else if (last) {
      var r = core.replaceRange(out.value, last, text);
      out.value = r.value; last = r.range;
      var caret = last.end + (/\s/.test(out.value.charAt(last.end)) ? 1 : 0);
      out.setSelectionRange(caret, caret);
    } else return;
    showCandidates(cands, text);
  }

  /* ---------- on-screen edit keys (no keyboard needed) ---------- */
  $id('undo').onclick = function () {
    if (!strokes.length) return;
    strokes.pop(); redraw();
    if (strokes.length) { inflight = recognize(); scheduleCommit(); } else clearPad();
  };
  $id('clear').onclick = clearPad;
  $id('commit').onclick = commit;
  $id('space').onclick = function () {
    if (strokes.length) return commit().then(function () { if (!C.autoSpace) insertText(' '); });
    last = null; insertText(' ');
  };
  $id('newline').onclick = function () { commit().then(function () { last = null; insertText('\n'); }); };
  $id('backspace').onclick = function () {
    if (strokes.length) return $id('undo').onclick();
    last = null;
    var s = out.selectionStart, e = out.selectionEnd;
    if (s === e && s > 0) s -= Array.from(out.value.slice(0, s)).pop().length; // whole code point
    out.value = out.value.slice(0, s) + out.value.slice(e); out.setSelectionRange(s, s);
  };

  /* ---------- output actions ---------- */
  $id('copy').onclick = function () {
    if (!out.value) return;
    navigator.clipboard.writeText(out.value).then(function () { setStatus('Unicode text copied'); },
      function () { out.select(); setStatus('Press Ctrl+C / ⌘C to copy', 'err'); });
  };
  $id('download').onclick = function () {
    var a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([out.value], { type: 'text/plain;charset=utf-8' }));
    a.download = 'kaibaraha-' + lang().code + '.txt'; a.click();
    setTimeout(function () { URL.revokeObjectURL(a.href); }, 1000);
  };
  $id('cleartext').onclick = function () { clearPad(); last = null; out.value = ''; };

  applyLang(); showCandidates([]); setTimeout(resize, 0);
  if (window.matchMedia) window.matchMedia('(prefers-color-scheme: dark)').addEventListener('change', redraw);
})(jQuery);
