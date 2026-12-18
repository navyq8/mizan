'use strict';

// Five synthetic sources. All concentration changes are measured in mg/kg.
const initial = [8, 5, 9, 6, 7];
const trainedScale = [0.25, 0.09, 0.16, 0.23, 0.07];
const shiftedScale = [0.06, 0.28, 0.14, 0.07, 0.31];
const mixNoise = 0.12;
const lineNoise = 0.18;
const vector = f => initial.map((_, i) => f(i));
const matrix = f => vector(i => vector(j => f(i, j)));
const sum = xs => xs.reduce((a, b) => a + b, 0);
const dot = (a, b) => sum(a.map((x, i) => x * b[i]));
const mul = (A, v) => A.map(row => dot(row, v));
const best = xs => xs.indexOf(Math.max(...xs));

function random(seed) {
  function uniform() {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return (seed + 0.5) / 4294967296;
  }
  function normal() {
    return Math.sqrt(-2 * Math.log(uniform())) * Math.cos(2 * Math.PI * uniform());
  }
  return { uniform, normal };
}

function changes(rng, scales) {
  const shared = rng.normal();
  return vector(i => {
    const e = 0.4 * shared + Math.sqrt(0.84) * rng.normal();
    const s = scales[i];
    return initial[i] * (Math.exp(s * e - 0.5 * s * s) - 1);
  });
}

function shares(rng) {
  const weights = vector(() => 0.1 - Math.log(rng.uniform()));
  const total = sum(weights);
  return weights.map(w => w / total);
}

function fit(profiles) {
  const mean = vector(i => sum(profiles.map(x => x[i])) / profiles.length);
  const cov = matrix((i, j) =>
    sum(profiles.map(x => (x[i] - mean[i]) * (x[j] - mean[j]))) / (profiles.length - 1)
  );
  return { mean, cov };
}

// The gate sees only recent complete profiles, never the generator's shift flag.
function screen(recent, cov) {
  if (recent.length < 40) return { stop: true, ratio: [] };
  const current = fit(recent).cov;
  const ratio = vector(i => Math.sqrt(current[i][i] / cov[i][i]));
  return { ratio, stop: ratio.some(x => !Number.isFinite(x) || x < 0.5 || x > 2) };
}

// Linear update given one noisy observation of a weighted sum.
function condition(cov, weights, observed, prior) {
  const v = mul(cov, weights);
  const d = dot(weights, v) + mixNoise ** 2;
  const residual = observed - dot(weights, prior);
  return {
    m: vector(i => prior[i] + v[i] * residual / d),
    p: matrix((i, j) => cov[i][j] - v[i] * v[j] / d)
  };
}

function gains(p, ref) {
  return mul(p, ref).map((x, i) => x * x / (p[i][i] + lineNoise ** 2));
}

function classify(effect, variance) {
  const margin = 1.96 * Math.sqrt(Math.max(variance, 0));
  return Math.abs(effect) <= margin ? 0 : Math.sign(effect);
}

function emptyCounts() {
  return { correct: 0, wrong: 0, falseBetter: 0, unsure: 0 };
}

function mizanRun(shift = false, seed = 17122026, n = 2000) {
  if (!Number.isSafeInteger(n) || n < 1) throw new RangeError('Expected a positive batch count');
  const train = random(5102026);
  const valid = random(seed + 29011);
  const test = random(seed);
  const scales = shift ? shiftedScale : trainedScale;
  const { mean, cov: P } = fit(Array.from({ length: 500 }, () => changes(train, trainedScale)));
  const gate = screen(Array.from({ length: 40 }, () => changes(valid, scales)), P);
  const average = sum(vector(i => P[i][i])) / initial.length;
  const flat = matrix((i, j) => i === j ? average : 0);
  const counts = Array.from({ length: 8 }, emptyCounts);
  const loss = Array(8).fill(0);
  const evidence = [];
  let eligible = 0;

  // Run even when the gate stops recommendations to measure the cost of ignoring it.
  for (let t = 0; t < n; t++) {
    const ref = shares(test);
    const w = shares(test);
    const actual = changes(test, scales);
    const target = dot(ref, actual);
    const obs = dot(w, actual) + mixNoise * test.normal();
    const { m, p } = condition(P, w, obs, mean);
    const prior = dot(m, ref);
    const v = mul(p, ref);
    const priorVar = dot(v, ref);
    const pending = classify(prior, priorVar) === 0;
    if (pending) eligible++;

    // Choose the line before revealing any of its measurements.
    const ratio = ref.map((x, i) => x / w[i]);
    const tight = best(vector(i => {
      const other = ratio.filter((_, j) => i !== j);
      return Math.min(...other) - Math.max(...other);
    }));
    const gain = gains(p, ref);
    const choices = [
      best(gain),                                         // learned covariance
      best(gains(condition(flat, w, obs, mean).p, ref)),  // isotropic covariance
      best(vector(i => Math.abs(ref[i] - w[i]))),
      best(w), best(ref), 0, tight, -1                    // -1 means no extra test
    ];
    const lab = vector(i => actual[i] + lineNoise * test.normal());
    choices.forEach((j, h) => {
      const estimate = prior + (j < 0 ? 0 : v[j] * (lab[j] - m[j]) / (p[j][j] + lineNoise ** 2));
      loss[h] += Math.abs(estimate - target);
      if (!pending) return;
      const verdict = classify(estimate, priorVar - (j < 0 ? 0 : gain[j]));
      const c = counts[h];
      if (verdict === 0) c.unsure++;
      else if (verdict === Math.sign(target)) c.correct++;
      else {
        c.wrong++;
        if (verdict < 0) c.falseBetter++;
      }
    });
    if (t === 0) evidence.push({ ref, w, line: choices[0], gain, target, obs, lab });
  }
  const mae = loss.map(x => x / n);
  return { counts, eligible, gate, mae, improve: (1 - mae[0] / mae[1]) * 100, mean, P, evidence };
}

function series(shift = false, runs = 20) {
  const pool = [emptyCounts(), emptyCounts()];
  let eligible = 0;
  let stops = 0;
  const diffs = [];
  for (let i = 0; i < runs; i++) {
    const r = mizanRun(shift, 17122026 + i * 100000);
    eligible += r.eligible;
    stops += Number(r.gate.stop);
    diffs.push(r.counts[0].correct - r.counts[1].correct);
    pool.forEach((c, j) => {
      for (const metric of Object.keys(c)) c[metric] += r.counts[j][metric];
    });
  }
  return { pool, eligible, stops, diffs };
}

if (typeof module !== 'undefined') module.exports = { mizanRun, series, screen, classify };
