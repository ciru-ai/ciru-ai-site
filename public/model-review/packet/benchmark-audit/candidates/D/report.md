# S1 / S2 / S3 Audit Report

## Quantities (verified)

**S1 — Sequential C1 ledger** (every request = 512 tokens, sequential wall):
- A observed mean = (90·2 + 10·10)/100 = **2.8 s/request**
- B observed mean = (10·1 + 90·9)/100 = **8.2 s/request**
- B target-mix mean (90% short, 10% long) = 0.9·1 + 0.1·9 = **1.8 s/request**
- Latency reduction vs A's 90/10 mean = (2.8 − 1.8)/2.8 = **35.714%**
- Pooled throughput ratio B/A = (51200/820)/(51200/280) = 280/820 = **0.3415**

A's observed mix (90/10) already equals the target mix, so A's observed and target means coincide. B's observed mix (10/90) is the mirror of the target; comparing unmatched means (8.2 vs 2.8) is confounded.

**S2 — One C8 cohort per package** (8 requests, 512 tokens, wall = simultaneous submission to last completion):
- A aggregate throughput = 4096/20 = **204.8 tokens/s/cohort**
- B aggregate throughput = 4096/16 = **256.0 tokens/s/cohort**
- B/A ratio = **1.25**; wall reduction = **20%**; TTFT increase = **25%**; cached input = **75%**

**S3 — Separate B trace** (wall [0,12); kernel [0,6); transfer [2,8); queue [7,10)):
- Reported duration sum = **15 s**; interval union = **10 s**; uncovered wall = **2 s**; overlap double-count = **5 s** (kernel/transfer [2,6)=4 s, transfer/queue [7,8)=1 s, no triple overlap)

## Observations vs inference

- **Observed (direct from packet):** stratum means per package; wall, TTFT, cache values for S2; timer intervals for S3.
- **Inferred:** standardization to the 90/10 target mix; throughput ratios; union/overlap of S3 intervals. These are arithmetic consequences of the packet, not measurements.
- **Do not infer:** model strength from speed, per-request improvement from stratum means, or that S3's uncovered wall is overhead or a bottleneck.

## Claim classifications

| Claim | Verdict | Basis |
|---|---|---|
| B observed C1 mean lower within both strata | **true** | B short 1 < A short 2; B long 9 < A long 10 |
| Unmatched C1 mean identifies same-workload regression | **false** | Observed mixes differ (A 90/10 vs B 10/90); standardized means show B is *faster* (1.8 < 2.8), so unmatched means mislead rather than identify a regression |
| Kernel alone causes C8 gain | **unknown** | No kernel-isolation experiment; 75% cache reuse is an alternative cause |
| C8 gain persists with cold balanced order | **unknown** | "No cold reverse-order C8 run exists"; no repeatability interval |
| Sum of reported timers is elapsed wall | **false** | 15 s ≠ 12 s elapsed wall; overlap double-counts 5 s |
| C8 aggregate throughput is per-request decode rate | **false** | Aggregate = total tokens / cohort wall; requests run concurrently, so it is a cohort-level rate, not a per-request latency-derived rate |
| B observed C8 TTFT improved | **false** | B p95 TTFT 1.5 s > A 1.2 s |

## Two competing causal explanations of S2

1. **Kernel-dominant:** B's kernel is intrinsically faster, producing the 20% wall reduction; the 25% TTFT increase is a scheduling side effect.
2. **Cache-dominant:** B reuses the source snapshot (75% cached input), so input processing is faster; the kernel contributes little or none, and the TTFT increase reflects cache-related reordering.

The slide claim ("every request 25% faster") is contradicted by the 20% wall reduction and 25% TTFT *increase*, and rests on the false premise that summing timers explains elapsed time.

## Cheapest discriminating next experiment

**Cold reverse-order C8 run for B:** submit the same 8 requests (512 outputs each, simultaneous submission, wall measured identically) from empty state with the input-prefix cache disabled; control = A's empty-state run.

- **Predicted outcomes:** wall remains ~16 s → kernel cause; wall returns to ~20 s → cache cause.
- **Unproved:** the kernel's mechanism, why TTFT increased, cache-kernel interaction, per-request latency distribution, token-answer correctness, and repeatability.
