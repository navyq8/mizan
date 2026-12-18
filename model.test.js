'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { mizanRun, series, screen, classify } = require('./model');

test('zero on either boundary leaves the direction unresolved', () => {
  assert.equal(classify(1.96, 1), 0);
  assert.equal(classify(-1.96, 1), 0);
  assert.equal(classify(-1.97, 1), -1);
  assert.equal(classify(1.97, 1), 1);
});

test('the screen stops on missing history and flat observations', () => {
  const { P } = mizanRun(false, 42, 1);
  const recent = Array.from({ length: 40 }, () => [1, 1, 1, 1, 1]);
  assert.equal(screen(recent.slice(1), P).stop, true);
  assert.equal(screen(recent, P).stop, true);
});

test('each initially pending batch gets one outcome for each policy', () => {
  for (const shift of [false, true]) {
    const r = mizanRun(shift);
    assert.equal(r.gate.stop, shift);
    assert.equal(r.counts[7].unsure, r.eligible);
    assert.equal(r.counts.length, 8);
    for (const c of r.counts) {
      assert.equal(c.correct + c.wrong + c.unsure, r.eligible);
      assert.ok(c.falseBetter <= c.wrong);
    }
    const sample = r.evidence[0];
    assert.equal(sample.gain[sample.line], Math.max(...sample.gain));
  }
});

test('stable run reproduces the reference comparison', () => {
  const result = series(false);
  assert.equal(result.stops, 0);
  assert.equal(result.eligible, 31335);
  assert.deepEqual(result.pool, [
    { correct: 14669, wrong: 67, falseBetter: 40, unsure: 16599 },
    { correct: 12231, wrong: 58, falseBetter: 36, unsure: 19046 }
  ]);
});

test('the shifted series triggers the gate in every run', () => {
  const result = series(true);
  assert.equal(result.stops, 20);
  assert.equal(result.eligible, 30179);
  assert.deepEqual(result.pool, [
    { correct: 10970, wrong: 425, falseBetter: 204, unsure: 18784 },
    { correct: 12081, wrong: 249, falseBetter: 121, unsure: 17849 }
  ]);
});
