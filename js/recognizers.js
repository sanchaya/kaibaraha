/*
 * Recognizer adapters. Every adapter has the same shape:
 *   { id, label, available(lang) → Promise<bool>, recognize(strokes, opts) → Promise<string[]> }
 * strokes: [[{x, y, t}]] in CSS pixels, t = ms since the first point of the word.
 * opts:    { lang, width, height, signal, image() → <canvas> of the ink, black on white }
 * To plug in a new model, add an adapter here and list its id in KAIBARAHA_CONFIG.engineOrder.
 */
(function () {
  'use strict';
  var core = window.KaibarahaCore;

  /** Online, stroke-based recognizer speaking the Google Input Tools “handwriting” JSON protocol.
   *  A self-hosted Sanchaya server only has to accept/return the same JSON to be a drop-in replacement. */
  function inkService(id, label, url) {
    return {
      id: id, label: label,
      available: function () { return Promise.resolve(!!url && navigator.onLine !== false); },
      recognize: function (strokes, o) {
        return fetch(url, {
          method: 'POST', signal: o.signal,
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            options: 'enable_pre_space',
            requests: [{
              writing_guide: { writing_area_width: Math.round(o.width), writing_area_height: Math.round(o.height) },
              ink: core.toInk(strokes),
              language: o.lang
            }]
          })
        }).then(function (r) {
          if (!r.ok) throw new Error(label + ': HTTP ' + r.status);
          return r.json();
        }).then(function (j) {
          if (j[0] !== 'SUCCESS') throw new Error(label + ': ' + j[0]);
          return (j[1] && j[1][0] && j[1][0][1]) || [];
        });
      }
    };
  }

  /** W3C Handwriting Recognition API — on-device and private, currently ChromeOS/Android Chrome only. */
  var native = {
    id: 'native', label: 'On-device (browser)',
    available: function (lang) {
      if (!navigator.queryHandwritingRecognizer) return Promise.resolve(false);
      return navigator.queryHandwritingRecognizer({ languages: [lang] })
        .then(function (r) { return !!r; }, function () { return false; });
    },
    recognize: function (strokes, o) {
      var self = this;
      var ready = (self._lang === o.lang && self._rec) ? Promise.resolve(self._rec)
        : navigator.createHandwritingRecognizer({ languages: [o.lang] }).then(function (rec) {
          if (self._rec) self._rec.finish();
          self._rec = rec; self._lang = o.lang; return rec;
        });
      return ready.then(function (rec) {
        var d = rec.startDrawing({ recognitionType: 'text', alternatives: 8 });
        strokes.forEach(function (s) {
          var hs = new HandwritingStroke();
          s.forEach(function (p) { hs.addPoint({ x: p.x, y: p.y, t: p.t }); });
          d.addStroke(hs);
        });
        return d.getPrediction().then(function (preds) {
          d.clear();
          return (preds || []).map(function (p) { return p.text; });
        });
      });
    }
  };

  /** Tesseract.js OCR on the rendered ink — works offline once the model is cached, but it is
   *  print OCR, so accuracy on handwriting is low. Used as a fallback, loaded only on first use. */
  var TESS_SRC = 'https://cdn.jsdelivr.net/npm/tesseract.js@5.1.1/dist/tesseract.min.js';
  var tessScript;
  var tesseract = {
    id: 'tesseract', label: 'Offline OCR (Tesseract)',
    available: function (lang) { return Promise.resolve(!!tessCode(lang)); },
    recognize: function (strokes, o) {
      var self = this, code = tessCode(o.lang);
      tessScript = tessScript || new Promise(function (ok, fail) {
        var s = document.createElement('script'); s.src = TESS_SRC; s.onload = ok;
        s.onerror = function () { tessScript = null; fail(new Error('Could not load Tesseract')); };
        document.head.appendChild(s);
      });
      return tessScript.then(function () {
        if (self._code === code) return self._worker;
        // Keep one warm worker per language: model download + init is the slow part.
        return Promise.resolve(self._worker && self._worker.terminate()).then(function () {
          return Tesseract.createWorker(code);
        }).then(function (w) {
          return w.setParameters({ tessedit_pageseg_mode: Tesseract.PSM.SINGLE_LINE }).then(function () {
            self._worker = w; self._code = code; return w;
          });
        });
      }).then(function (w) { return w.recognize(o.image()); })
        .then(function (res) { var t = (res.data.text || '').trim(); return t ? [t] : []; });
    }
  };
  function tessCode(lang) {
    var l = window.KAIBARAHA_LANGS.find(function (x) { return (x.hw || x.code) === lang; });
    return l && l.tess;
  }

  var cfg = window.KAIBARAHA_CONFIG || {};
  var all = [native, inkService('google', 'Google handwriting (online)', cfg.googleEndpoint), tesseract];
  if (cfg.sanchayaEndpoint) all.unshift(inkService('sanchaya', 'Sanchaya server', cfg.sanchayaEndpoint));

  window.KaibarahaRecognizers = {
    all: all,
    get: function (id) { return all.find(function (r) { return r.id === id; }); },
    /** Ordered list of usable adapters for a language: preferred id first, then config order. */
    chain: function (lang, preferred) {
      var order = (preferred && preferred !== 'auto') ? [preferred] : (cfg.engineOrder || ['sanchaya', 'native', 'google', 'tesseract']);
      var list = order.map(this.get).filter(Boolean);
      return Promise.all(list.map(function (r) { return r.available(lang); }))
        .then(function (ok) { return list.filter(function (_, i) { return ok[i]; }); });
    }
  };
})();
