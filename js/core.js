/* Kaibaraha Sanchaya — pure helpers (no DOM), shared by the browser app and the Node tests. */
(function (root) {
  'use strict';

  /** Strokes [[{x,y,t}]] → Google/“ink” wire format [[xs],[ys],[ts]] per stroke. */
  function toInk(strokes) {
    return strokes.map(function (s) {
      return [s.map(function (p) { return Math.round(p.x); }),
              s.map(function (p) { return Math.round(p.y); }),
              s.map(function (p) { return Math.round(p.t); })];
    });
  }

  /** Trim, drop empties/duplicates, and move candidates written in the target script to the front. */
  function rerank(cands, scriptRe) {
    var seen = {}, clean = [];
    (cands || []).forEach(function (c) {
      c = String(c).trim();
      if (c && !seen[c]) { seen[c] = 1; clean.push(c); }
    });
    if (!scriptRe) return clean;
    return clean.filter(function (c) { return scriptRe.test(c); })
      .concat(clean.filter(function (c) { return !scriptRe.test(c); }));
  }

  /** Replace [start,end) of `value` with `text`; returns the new value and the new range of the text. */
  function replaceRange(value, range, text) {
    var start = Math.max(0, Math.min(range.start, value.length));
    var end = Math.max(start, Math.min(range.end, value.length));
    return { value: value.slice(0, start) + text + value.slice(end), range: { start: start, end: start + text.length } };
  }

  /** Bounding box of all points, padded. */
  function bbox(strokes, pad) {
    var b = { x0: Infinity, y0: Infinity, x1: -Infinity, y1: -Infinity };
    strokes.forEach(function (s) { s.forEach(function (p) {
      if (p.x < b.x0) b.x0 = p.x; if (p.y < b.y0) b.y0 = p.y;
      if (p.x > b.x1) b.x1 = p.x; if (p.y > b.y1) b.y1 = p.y;
    }); });
    pad = pad || 0;
    return { x: b.x0 - pad, y: b.y0 - pad, w: b.x1 - b.x0 + 2 * pad, h: b.y1 - b.y0 + 2 * pad };
  }

  var api = { toInk: toInk, rerank: rerank, replaceRange: replaceRange, bbox: bbox };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.KaibarahaCore = api;
})(this);
