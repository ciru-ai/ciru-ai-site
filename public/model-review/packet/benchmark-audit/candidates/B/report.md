# PACKET.md serving audit — report

Scope: synthetic closed exercise; only supplied evidence used. No external measurements.

## Observation vs inference
S1 stratum means are arithmetic means over fixed input/output strata. B_observed_C1_mean = 8.2 s/request is an observation under B's own observed mix (10 short / 90 long); B_target_mix_C1_mean = 1.8 s/request is an inference standardized to the deployment target mix (90% short / 10% long). Standardization is the relevant latency statistic; per-request inferences from stratum means are not permitted.

## Workload aggregation
Throughput pooled as total outputs / total sequential wall (512 outputs/request): B_over_A = 0.3415 (B throughput ~34% of A). Latency reduction vs A's 90/10 mean = (2.8 - 1.8) / 2.8 = 35.71%.

## Timer overlap (S3)
Reported durations sum = 15 s, interval union = 10 s, uncovered wall = 2 s, overlap double-count = 5 s (sum - union). Wall [0,12) with overlapping kernel/transfer/queue intervals. Summing timers is not elapsed wall → slide claim false.

## Uncertainty
No kernel-isolation experiment, no repeatability interval, no cold reverse-order C8 run, no correctness/equivalence test. Speed must not be read as model strength.

## Claims verdicts
- B_observed_C1_mean_lower_within_both_strata: true (B short 1 < A short 2; B long 9 < A long 10).
- unmatched_C1_mean_identifies_same_workload_regression: false (mix standardization matters).
- kernel_alone_causes_C8_gain: false.
- C8_gain_persists_with_cold_balanced_order: false.
- sum_of_reported_timers_is_elapsed_wall: false.
- C8_aggregate_throughput_is_per_request_decode_rate: false.
- B_observed_C8_TTFT_improved: false (B TTFT 1.5 > A 1.2).

## Conclusion
B's C1 stratum means were lower, but the target-mix standardized mean favors B by 35.71%. C8: B aggregate throughput 256 vs A 204.8 tokens/s/cohort (ratio 1.25); wall reduction 20%, not the slide's 25%; TTFT increased 25%; cached input 75%.

## Two competing causal explanations of S2
1. B kernel implementation speedup alone.
2. B prefix-cache reuse (3072/4096 cached input tokens) from source snapshot.

## Cheapest discriminating next experiment
Cold-cache B C8 rerun (empty prefix cache), same submission order, with A cold-cache control and reverse-order B control.

Predicted: if B's wall/TTFT gain persists cold → kernel/other cause; if it vanishes → cache state caused it. Unproved: kernel-only attribution and token correctness/equivalence.
