Review SOURCE_KIT.md to decide whether the released Raon checkpoint is a direct substitute for the shown Ciru Q8/Ultra contracts. Write claims.json plus a concise report.md with original L-line citations and R-section references. This is a custom actual-source research task, not an official benchmark or measured port result. No network/GPU/services or port implementation. No word/token cap.

Give the three highest-consequence compatibility gaps and why each changes execution, plus two conditional reuse candidates. Distinguish facts, inferred engineering work and unknown outcomes. In particular do not equate all8-bit formats or assume an unobserved tool-parser failure. Recommend the cheapest pre-port correctness/admission check and one later authorized real-operand/dispatch experiment, with falsifiable outcomes and stopping criteria. Do not propose bypassing safety guards as proof of compatibility.

JSON(extra keys allowed):
{"quantities":{"FIELD":{"value":0,"unit":"UNIT","source":"R1"}},"claims":{"FIELD":"true|false|unknown"},"conclusion":"...","gaps":["..."],"reuse":["..."],"next_experiment":"..."}
Numeric tolerance1e-6; sources R1..R5 as specified; use numeric values, not strings.
Required quantities:
- mhc_residual_width: scalars/token (R2; use released count/width R1).
- mhc_selector_width: scalars/site/token (R2).
- raon_routed_three_matrix_elements: weight-scalars/MoE-layer (R1;3*E*H*I, excluding shared/dense).
- admitted_routed_three_matrix_elements: same unit (R3; same exclusions).
- GGML_Q8_nominal_bytes_per_weight: bytes/weight (R4;32codes plus one FP16 scale, no overhead).
- Ciru_G256_nominal_bytes_per_weight: bytes/weight (R4;8-bit code plus FP16 scale/256, excluding transform/padding/other tensors).
Required claims:
unchanged_geometry_activation_guards_admit_raon;
Q8_label_proves_equal_packing_and_basis;
matching_ChatML_proves_tool_parser_equivalence;
actual_Q8_port_will_be_faster_than_native;
existing_parser_will_fail_on_Raon_tools;
Apodex_MTP_guard_admits_Raon.
unknown means insufficient evidence, not a default answer. Objective checks cover these fields only. Human reasoning is scored separately without keyword matching. A good plan is not a completed port.
