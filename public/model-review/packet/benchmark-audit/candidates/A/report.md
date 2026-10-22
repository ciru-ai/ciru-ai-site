# PACKET audit

Summary in `claims.json`. Numbers recomputed from the packet; see the trace below.

## Computed quantities

**S1 sequential C1 (512 outputs/request, sequential wall = sum of mean times)**
- A wall = 90·2 + 10·10 = **280 s**; B wall = 10·1 + 90·9 = **820 s** (100 req each).
- A observed mean = 280/100 = **2.8 s/req**; B observed mean = 820/100 = **8.2 s/req**.
- Standardized to target mix 90/10: A = 0.9·2+0.1·10 = **2.8**; B = 0.9·1+0.1·9 = **1.8**.
- B target-mix latency reduction vs A's 90/10 = (2.8−1.8)/2.8 = **35.714 %**.
- Pooled throughput = 51200 outputs / wall; A = 182.86/s, B = 62.44/s; B/A = 280/820 = **0.3415** (equal counts & outputs cancel, so it equals A_wall/B_wall).

**S2 C8 cohort (8 req × 512 = 4096 tokens; wall = submit→last completion)**
- A agg = 4096/20 = **204.8**; B agg = 4096/16 = **256.0** tokens/s/cohort; B/A = **1.25**.
- Wall reduction = (20−16)/20 = **20 %**; TTFT increase = (1.5−1.2)/1.2 = **25 %**; cached = 3072/4096 = **75 %**.

**S3 B async trace (one clock, exact half-open; [0,12) wall)**
- Durations: kernel [0,6)=6, transfer [2,8)=6, queue [7,10)=3 → sum = **15 s**.
- Union = [0,10) = **10 s**; uncovered = 12−10 = **2 s**; overlap/double-count = 15−10 = **5 s**.

## Observation vs inference
- **Observed:** stratum means (A 2/10, B 1/9), cohort wall (20/16), p95 TTFT (1.2/1.5), cache hit (0/4096 vs 3072/4096), trace intervals.
- **Inferred (unsupported):** that "B's kernel made every request 25% faster." Kernel effect is *inferred*, not measured — no isolation, no repeatability. We classify those claims `unknown`.

## Workload aggregation (S1)
B's two mixes are the trap. A runs 90/10, B runs 10/90; comparing raw means (2.8 vs 8.2) confounds mix with speed and would falsely read B as a regression. Standardizing both to the 90/10 target mix flips the verdict: B is 35.7% faster. The packet forbids each package's observed mix and forbids inferring per-request improvement from stratum means. Cohort aggregate throughput (S2) sums 8 concurrent requests into one rate; it is a cohort metric, not a per-request decode rate, so it overstates single-request performance by the concurrency factor.

## Timer overlap (S3)
Timers are not a timeline. [0,6)∪[2,8)∪[7,10) overlaps by 5 s and skips 2 s of the 12 s wall. Their sum (15) ≠ elapsed wall (12) ≠ coverage (union 10), so "summing the timers explains elapsed time" is false on both counts. Uncovered wall does not itself prove overhead.

## Uncertainty
No per-request distributions or sampling uncertainty (S1 samples independent, not paired), no repeatability intervals, no kernel isolation, no cold reverse-order C8 run, no correctness/token-equivalence test. Hence the two S2 causal claims are `unknown`, and throughput/TTFT differences are not read as model strength (A and B share target weights).

## Two competing causal explanations of the S2 gain
1. **Kernel hypothesis** — B's decode kernel is intrinsically more efficient; the 20% wall / 1.25x throughput gain comes from the kernel alone. (Packet's slide claim; untested.)
2. **Cache/warm-state hypothesis** — B reused the source snapshot with 75% prefix cached while A ran cold first; the gain is warm-prefix effect, kernel merely co-varies.

## Cheapest discriminating next experiment
Hold cache constant, swap the kernel (2×2 of kernel × cache-state); cheapest half = two runs:
- **R1:** B's kernel, **cold** (reclaim to 0/4096). **R2:** A's old kernel, **warm** (3072/4096).
- **Controls:** 8-request cohort, 512 outputs each, simultaneous-submit→last-completion wall, same clock and strata; only kernel version and cache state vary. Measure TTFT (was worse for B) and a token-answer correctness/equivalence check.
- **Predicted outcomes:** cache-driven → R1 ≈ 20 s (gain gone) and R2 ≈ 16 s (A inherits gain); kernel-driven → R1 ≈ 16 s (gain persists cold) and R2 ≈ 20 s.
- **Remains unproved:** a single cold-B run shows cache contributed but not that the kernel's marginal effect is zero; a single warm-A run shows cache alone can produce the gain but not that the kernel is inert. Only the full 2×2 + repeatability pins the kernel's independent effect; correctness/token-equivalence still needs an explicit test.

## Claim verdicts
- `true` — B lower within both strata (short 1<2, long 9<10).
- `false` — unmatched C1 mean does not identify a same-workload regression (it is a mix artifact; standardized B is faster).
- `false` — sum of timers (15) ≠ elapsed wall (12).
- `false` — aggregate throughput is per-cohort, not per-request decode rate.
- `false` — B's p95 TTFT rose 25% (1.5 vs 1.2); not improved.
- `unknown` — kernel alone causes C8 gain (no isolation; confounded by cache).
- `unknown` — C8 gain persists with cold balanced order (no cold reverse run exists).
