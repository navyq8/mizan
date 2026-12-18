'use strict';
const { series } = require('./model');
for (const shifted of [false, true]) {
  const { pool, eligible, stops } = series(shifted);
  console.log(shifted ? 'Shifted sources (counterfactual)' : 'Stable sources');
  console.log(`${eligible} initially unresolved / 40,000 batches. Gate stopped ${stops} / 20 runs.`);
  console.table({ learned: pool[0], equalVariance: pool[1] });
}
