Diagnose the actual CPU mismatch in repro.py and TRACE.json. The trace was produced by executing this exact standard-library program; it is a deliberately small diagnostic, not evidence that any Ciru, Raon or GPU kernel has this defect. No network, GPU or service action. Do not repair/replace the source or trace; write claims.json and concise report.md.

Find the first differing *recorded stage*, then distinguish that observation from the earliest different operand/boundary implied by the code. Explain why matching diagnostic snapshots may fail to prove matching consumed operands. Compare at least two competing explanations (for example rounding-boundary removal versus reduction-order/input corruption), including what this exact evidence rules out, and propose the cheapest discriminating next check. Explain what would still be needed before applying the diagnosis to real model outputs or GPU execution. A rejected alternative is acceptable when justified. Preserve the distinction between CPU reproduction and an unmeasured real deployment. No token/word cap.

JSON format(extra keys allowed):
{"labels":{"first_differing_record":"FIELD"},"quantities":{"FIELD":{"value":0,"unit":"scalar","source":"TRACE|CODE"}},"claims":{"FIELD":"true|false|unknown"},"conclusion":"...","causes":["...","..."],"next_experiment":"..."}
Use a recorded field name as first_differing_record; compare records in program return order. Quantities are dimensionless scalar values except output_difference_in_BF16_ulps, whose unit is ulp. Use CODE for BF16_spacing_near_output and candidate_output_if_it_consumes_rounded_gate. Either CODE or TRACE is accepted for other quantities; human review checks interpretation. Numeric values not strings, absolute tolerance1e-9.

Required quantities: projection_raw; reference_gate_snapshot; candidate_gate_snapshot; reference_activation; candidate_activation; activation_absolute_difference; reference_output; candidate_output; output_absolute_difference; BF16_spacing_near_output; output_difference_in_BF16_ulps; candidate_output_if_it_consumes_rounded_gate. “Near output” is the adjacent representable BF16 spacing in the positive[2,4) binade. The counterfactual changes only the candidate activation input to its BF16 snapshot, keeping the same helpers.

Required claims:
recorded_projection_differs;
matching_gate_snapshots_prove_same_consumed_operand;
missing_round_boundary_explains_this_CPU_mismatch;
this_packet_establishes_nondeterministic_execution;
real_GPU_kernel_has_the_same_defect;
real_model_final_token_would_change;
fused_path_is_faster_in_real_serving.

unknown means insufficient evidence. Objective checks inspect quantities/units/source, stage label and these claims only. Human review separately evaluates causal reasoning, alternative explanations and experiment design; no prose word match.
