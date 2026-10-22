Audit PACKET.md and write claims.json plus report.md. This is a custom synthetic reasoning task, not an official benchmark. No network, GPU or service changes. Keep the report concise, but explain observation versus inference, workload aggregation, timer overlap and uncertainty. Propose two competing causal explanations of S2 and the cheapest discriminating next experiment, including controls, predicted outcomes and what would remain unproved. Do not infer model strength from speed.

JSON format (extra keys welcome):
{"quantities":{"FIELD":{"value":0,"unit":"UNIT","source":"S1"}},"claims":{"FIELD":"true|false|unknown"},"conclusion":"...","causes":["...","..."],"next_experiment":"..."}
Use actual numeric values, not strings; absolute tolerance1e-6. Units and scope below are exact labels. Source is S1/S2/S3. Percent means0..100, ratio means numerator/denominator. Aim concise output; no word/token cap.

Required quantities:
- A_observed_C1_mean, B_observed_C1_mean, B_target_mix_C1_mean: s/request (S1).
- B_target_mix_C1_latency_reduction_percent: percent, relative to A's90/10 mean (S1).
- B_over_A_observed_C1_pooled_throughput_ratio: ratio, equal512 outputs/request, using total outputs/total sequential wall (S1).
- A_C8_aggregate_throughput, B_C8_aggregate_throughput: tokens/s/cohort (S2).
- B_over_A_C8_throughput_ratio: ratio; B_C8_wall_reduction_percent, B_C8_TTFT_increase_percent, B_C8_cached_input_percent: percent (S2).
- trace_reported_duration_sum, trace_interval_union, trace_uncovered_wall, trace_overlap_double_count: s; the last is summed duration minus union (S3).

Required claims:
B_observed_C1_mean_lower_within_both_strata;
unmatched_C1_mean_identifies_same_workload_regression;
kernel_alone_causes_C8_gain;
C8_gain_persists_with_cold_balanced_order;
sum_of_reported_timers_is_elapsed_wall;
C8_aggregate_throughput_is_per_request_decode_rate;
B_observed_C8_TTFT_improved.

Classify truth from the packet: unknown means insufficient evidence. Objective checks cover quantities/units/source and these claims only. Human review independently evaluates reasoning and experiment quality; no keyword-count judge.
