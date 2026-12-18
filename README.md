# Mizan · ميزان الأثر

**One extra sample. Which source tells us the most?** An offline Arabic lab for exploring how changes in a crude oil blend can hide changes in its iron concentration.

Open [index.html](index.html) locally with [model.js](model.js) beside it. No server or dependencies are needed. All inputs are synthetic.

## Try the puzzle

A tank reading falls from 8 to 4 mg/kg. Source A used to supply 60% of the blend. It now supplies 20%. Would the reading still have fallen if we had kept the old proportions?

| Source concentrations in mg/kg | A | B | C | Current blend, 20/40/40 | Original shares, 60/20/20 |
|---|---:|---:|---:|---:|---:|
| Possible batch 1 | 4 | 1 | 7 | 4 | **4** |
| Possible batch 2 | 16 | 1 | 1 | 4 | **10** |

Select **افحص ب** to test B. Both batches give 1. Now select **افحص أ** to test A instead. Under ideal mixing, the concentration at the old shares is exactly half the current tank reading plus half the reading from A. One sample distinguishes the two outcomes. Toggle **عيّنة أ غير متاحة** to see how the recommendation changes.

## Reproduce the experiment

The **اختبار النموذج** tab compares eight policies across five simulated sources. For a command-line comparison and regression tests, use Node.js 18 or newer.

```sh
node benchmark.js
node --test model.test.js
```

```mermaid
flowchart TD
 A["500 simulated training batches"] --> B["Estimate how the five sources vary together"]
 B --> C{"Do recent samples still fit?"}
 C -- No --> D["Pause recommendations"]
 C -- Yes --> E["Combine the blend reading with source history"]
 E --> F["Rank the available samples by uncertainty reduction"]
 F --> G["Measure one source and update the estimate"]
 G --> H{"Is the change clear enough?"}
 H -- No --> I["Leave unresolved"]
 H -- Yes --> J["Report the direction of change"]
```

The model estimates the covariance of concentration changes from 500 complete batches. After observing a noisy mixture, it selects the source expected to reduce uncertainty the most at the original blend proportions. The baseline assumes independent sources with equal variance **when selecting the sample**. Both policies use the same estimator afterward.

Each scenario uses 20 runs of 2,000 batches with fixed training data. Counts below include only cases still unresolved after observing the blend. A false improvement is a subset of wrong calls.

| Scenario | Sample selection | Correct | Wrong | False improvement | Unresolved |
|---|---|---:|---:|---:|---:|
| Stable | Learned covariance | 14,669 | 67 | 40 | 16,599 |
| Stable | Equal variance | 12,231 | 58 | 36 | 19,046 |
| Shifted, warning ignored | Learned covariance | 10,970 | 425 | 204 | 18,784 |
| Shifted, warning ignored | Equal variance | 12,081 | 249 | 121 | 17,849 |

With stable sources, Mizan resolved 2,438 more cases correctly at the cost of nine additional wrong calls. Changing the source variability reversed the advantage. The stability check suspended recommendations in all 20 shifted runs. The last two rows show what would have happened had the warning been ignored.

## Limits

The simulator knows the starting concentrations and uses ideal mixing with synthetic measurement noise. It leaves a case unresolved if the estimated change is within 1.96 model standard deviations of zero. This threshold has no field calibration. The stability check compares 40 recent complete batches with the training history and can miss changes in correlation.

This research demo cannot certify a batch, replace laboratory tests, or identify what caused a change.
