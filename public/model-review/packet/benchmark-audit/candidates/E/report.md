## Audit Report: PACKET.md

### Observations vs. Inferences

**S1 (Sequential C1 Ledger):**
- *Observed:* A: 90 short@2s, 10 long@10s. B: 10 short@1s, 90 long@9s. Each request 512 tokens, sequential wall.
- *Inferred:* A_observed_C1_mean = 2.8s/request; B_observed_C1_mean = 8.2s/request. B's target-mix mean (90% short, 10% long) = 1.8s. Latency reduction vs A's target-mix (2.8s) = 35.71%. Pooled throughput ratio B/A = 280/820 = 0.3415.
- *Caution:* Observed means are confounded by different mixes. The packet explicitly warns against inferring per-request improvement from stratum means.

**S2 (C8 Cohort):**
- *Observed:* A: 20s wall, 1.2s p95 TTFT, 0/4096 cached. B: 16s wall, 1.5s p95 TTFT, 3072/4096 cached. 8 simultaneous requests, 512 tokens each.
- *Inferred:* A aggregate throughput = 204.8 tokens/s/cohort; B = 256.0 tokens/s/cohort. Ratio = 1.25. Wall reduction = 20%. TTFT increase = 25%. Cache = 75%.
- *Caution:* B ran after A, reusing source snapshot. No cold B run. No kernel-isolation experiment. The "slide claim" that kernel alone caused 25% faster requests is unsupported.

**S3 (B Asynchronous Trace):**
- *Observed:* Wall [0,12)s. Kernel [0,6)s, Transfer [2,8)s, Queue [7,10)s. Half-open intervals, one clock.
- *Inferred:* Sum = 15s, Union = 10s, Uncovered = 2s, Overlap double-count = 5s.
- *Caution:* Intervals may involve different requests. No other activity instrumented.

### Workload Aggregation

S1's observed means aggregate over heterogeneous strata (short vs long). A's mean (2.8s) is pulled up by 10% long requests at 10s. B's mean (8.2s) is pulled up by 90% long requests at 9s. Target-mix standardization (90/10) removes mix confounding, revealing B's stratum-level advantage (1.8s vs 2.8s). The pooled throughput ratio (0.3415) reflects B's heavier long-request burden in observed mix, not per-request performance.

### Timer Overlap

S3 proves `sum_of_reported_timers_is_elapsed_wall` is **false**: 15s sum > 12s wall. The overlap double-count (5s) arises from [2,6)s (kernel∩transfer) and [7,8)s (transfer∩queue). Uncovered wall (2s) is uninstrumented time—could be overhead, idle, or unmeasured activity.

### Uncertainty

- `unmatched_C1_mean_identifies_same_workload_regression`: UNKNOWN. Different mixes confound observed means; no evidence the unmatched mean correctly identifies regression.
- `kernel_alone_causes_C8_gain`: UNKNOWN. Caching (75%) co-varies with the gain. No kernel-isolation experiment.
- `C8_gain_persists_with_cold_balanced_order`: UNKNOWN. No cold reverse-order C8 run exists.
- `C8_aggregate_throughput_is_per_request_decode_rate`: FALSE. Aggregate throughput is cohort-level (8 simultaneous requests), not per-request.

### Competing Causal Explanations for S2 Gain

**Explanation 1 (Kernel):** B's kernel optimization reduces wall time independent of cache. Prediction: Cold B (no cache) would still show wall < 20s.

**Explanation 2 (Cache):** B's 75% input prefix cache avoids re-computation, reducing wall time. Prediction: Cold B (0% cache) would show wall ≈ 20s (A's level).

### Cheapest Discriminating Experiment

**Design:** Run B's C8 cohort with cold cache (0/4096 prefix tokens), same 8 requests, same hardware. Control: A's cold C8 run (baseline 20s).

**Predicted Outcomes:**
- If cold B wall ≈ 20s → caching is primary cause; kernel contribution minimal.
- If cold B wall < 20s (e.g., ~16s) → kernel contributes independently.

**What Remains Unproved:**
- Even if cold B ≈ A, kernel may still provide some gain (cache + kernel could both help).
- Even if cold B < A, caching may still contribute when warm.
- The experiment disentangles but does not fully prove single-cause attribution.
