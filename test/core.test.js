// Run: node --test test/*.test.js
const test = require('node:test');
const assert = require('node:assert');
const { toInk, rerank, replaceRange, bbox } = require('../js/core.js');

test('toInk converts strokes to [[xs],[ys],[ts]]', () => {
  assert.deepStrictEqual(toInk([[{ x: 1.4, y: 2.6, t: 0 }, { x: 3, y: 4, t: 16.2 }]]), [[[1, 3], [3, 4], [0, 16]]]);
});

test('rerank puts Kannada first, dedupes and trims', () => {
  const kn = /[ಀ-೿]/;
  assert.deepStrictEqual(rerank(['0', 'O', '೦', ' ೦ ', '', '೯'], kn), ['೦', '೯', '0', 'O']);
  assert.deepStrictEqual(rerank(['a', 'a'], null), ['a']);
});

test('replaceRange swaps the pending word and returns its new range', () => {
  const r = replaceRange('ನಮ್ಮ ಊರು', { start: 5, end: 8 }, 'ಕನ್ನಡ');
  assert.strictEqual(r.value, 'ನಮ್ಮ ಕನ್ನಡ');
  assert.deepStrictEqual(r.range, { start: 5, end: 10 });
  assert.strictEqual(replaceRange('ab', { start: 9, end: 9 }, 'c').value, 'abc'); // clamps out-of-range
});

test('bbox pads the ink bounds', () => {
  assert.deepStrictEqual(bbox([[{ x: 10, y: 20 }, { x: 30, y: 25 }]], 5), { x: 5, y: 15, w: 30, h: 15 });
});
