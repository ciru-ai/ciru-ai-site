# Audit report: PACKET.md (explicitly synthetic serving data)

## Observation vs inference
- S1 observations are per-request sequential walls by stratum (A: 90 short x 2 s, 10 long x 10 s; B: 10 short x 1 s, 90 long x 9 s). Observed package means (A 2.8, B 8.2 s/request) are observed aggregates over the packages' own unmatched mixes, not per-request truths; the stratum means actually show B better in both strata. Inference (target-mix standardization): at 90/10 short/long, B = 1.8 vs A = 2.8 s/request, a 35.7% latency reduction for B. Pooling outputs over total sequential wall gives B/A pooled throughput 0.341 (B slower under its own mix). Observation vs inference is separated by the mix-standardization step; no inference is made that every request improved.
- S2 observation: one cohort of 8 per package, 512 tokens each; A wall 20 s, p95 TTFT 1.2 s, 0 cached tokens; B wall 16 s, p95 1.5 s, 3072/4096 cached; A ran first from empty state. Inference (caution): B's 20% wall reduction cannot be attributed to kernel alone because cache state differs (75% of B's input prefix cached) and run order differs (B reuses the snapshot A produced).
- S3 observation (separate diagnostic trace): durations 6+6+3 = 15 s over interval [0,12) s with kernel [0,6), transfer [2,8), queue [7,10). Union = [0,8) U [7,10) = 10 s; uncovered wall = 2 s; overlap double-count = 15 - 10 = 5 s. Inference: uncovered wall is not itself overhead or a bottleneck; trace is a B-only async diagnostic and is not S2's timing breakdown.

## Workload aggregation
S1 aggregation must standardize stratum means to the shared 90/10 target mix (B_target_mix_C1_mean = 0.9*1 + 0.1*9 = 1.8 s/request; A's 90/10 mean is 2.8). Pooled throughput uses total outputs (100*512 = 51200) over total sequential wall (A 280 s, B 820 s), giving per-request counts equal (512 outputs each); B's apparent pooled disadvantage (0.341 ratio) is a mix artifact, not a same-workload regression. S2 is a cohort-level wall measure (8 requests, 204.8 and 256 tokens/s/cohort) and must not be mixed with S1 or reinterpreted as per-request decode rate.

## Timer overlap and uncertainty
S3 shows summed reported durations (15 s) exceed the interval wall (12 s) by 5 s of double-counted overlap ([2,6) between kernel and transfer = 4 s; [7,8) between transfer and queue = 1 s); union of 10 s leaves 2 s uncovered. Intervals may concern different requests, so uncovered wall does not identify overhead. Uncertainty: per-request distributions and sampling uncertainties were not retained (S1), no kernel-isolation experiment or repeatability interval was supplied for S2, and no cold reverse-order C8 run exists. Hence several causal claims can only be rated unknown rather than true.

## Competing causal explanations of S2
1. Kernel-alone: B's kernel made every request ~25% faster (20% wall drop), with caching incidental.
2. Cache/warmth reuse plus order effect: B reused the source snapshot after A, caching 3072/4096 prefix tokens (75%); B's wall advantage partly comes from cold-start avoidance and the fixed order (A first, empty state).

## Cheapest discriminating next experiment
Cold balanced-order C8 run of both packages over the identical 8-request sequence with an empty/flushed prefix cache, plus a control where the cache adapter is disabled (kernel identical) and a preload control. If kernel-alone explains the gain, B still beats A cold with equal/lower TTFT; if cache/warmth explains it, B's wall advantage disappears and TTFT returns toward A's 1.2 s (cache-disabled control matches B). What remains unproved: the kernel-specific throughput component without per-request isolation, token-answer equivalence (never tested), and any repeatability interval (none supplied).

## Claim statuses
true: B_observed_C1_mean_lower_within_both_strata. false: unmatched_C1_mean_identifies_same_workload_regression (mix shift confounds the 8.2 vs 2.8 comparison); kernel_alone_causes_C8_gain (cache 75% + order confound); sum_of_reported_timers_is_elapsed_wall (15 vs 12 s); C8_aggregate_throughput_is_per_request_decode_rate (cohort-level tokens/s/cohort); B_observed_C8_TTFT_improved (p95 rose 25%, 1.2 to 1.5 s). unknown: C8_gain_persists_with_cold_balanced_order (no cold run exists).

## Do not infer model strength from speed
Faster wall/TTFT figures here reflect cache state and submission order; they are not evidence of stronger models or outputs.
