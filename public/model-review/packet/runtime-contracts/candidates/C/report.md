# Raon vs Ciru Q8/Ultra contract compatibility review

Source kit: SOURCE_KIT.md (Raon fork commit fb895662d25868756a19253ca5e0688f99b18994; GGUF rev fe24f24edd834355368b20353a4d499d2752b1f3). All citations below refer to original L-line labels inside the R-sections; line hashes are provenance only.

## Verdict

The released Raon checkpoint is **not** a direct substitute for the shown Ciru Q8 (`ciru_h128_w8_g256_bf16_v1`) or Ultra (`ornith_ultra_q8_v1`) contracts. Admission, geometry, quantization and dispatch conditions all mismatch; only the two conditional reuse candidates below are permissible, and both need verification before any load.

## Quantified quantities (numeric, tolerance 1e-6)

- mhc_residual_width = 10240 scalars/token — R1 L0010 (n_embd 2560), R1 L0064 (hyper_connection.count 4 = dsv4_hc_mult); cross-check R2 L0068 `n_embd_layer_inp_impl = dsv4_hc_mult * n_embd`, and dflash.target_hidden_size 10240 R1 L0108 agrees.
- mhc_selector_width = 17 scalars/site/token — R2 L0079-L0081: hc=4, hc_mix_dim = 2*hc + (hc-1)*(hc-1) = 8 + 9 = 17.
- raon_routed_three_matrix_elements = 1069547520 weight-scalars/MoE-layer — R1: 3 * expert_count 128 * embedding_length 2560 * expert_feed_forward_length 1088; shared expert (L0058) and leading dense block (L0059) excluded by contract formula.
- admitted_routed_three_matrix_elements = 805306368 — R3 L0019-L0021: 3 * 256 * 2048 * 512 for Ornith tilebank E256/top8/H2048/I512 without shared/redundant slots. Raon geometry does not match this tuple, so admission fails.
- GGML_Q8_nominal_bytes_per_weight = 1.0625 bytes/weight — R4 ggml-common.h L0251-L0256: QK8_0 = 32 int8 codes + one FP16 delta per block (34 bytes / 32 weights).
- Ciru_G256_nominal_bytes_per_weight = 1.0078125 bytes/weight — R4 config.py L0003-L0004 (group_size 256) and method.py L0035-L0036: 8-bit code per weight plus one FP16 scale per 256 weights ((256+2)/256); transform_block 128 and other tensors excluded.

## The three highest-consequence compatibility gaps

1. Admission/geometry mismatch (changes execution: load refused before any dispatch). R3 L0019-L0021 and L0030-L0064 gate the load on the exact tuple (256,256,256,8,2048,512) with ordinary renormalized softmax top-8 routing and no shared/redundant slots. Raon (R1) is E=128 with expert_used_count 6 (not 8), H=2560 vs 2048, I=1088 vs 512, plus a shared expert and a leading dense block. Element counts differ: 805306368 admitted vs 1069547520 routed. On mismatch R3 raises ValueError("ornith_tilebank requires E256/top8/H2048/I512 without shared/redundant expert slots"), so a direct substitute would abort at admission and never reach MoE execution rather than executing wrongly.
2. Quantization contract mismatch (changes which kernel/transform executes). '8-bit' labels do not imply equal packing or basis: GGML Q8_0 uses 32-code groups with per-block FP16 scale (1.0625 B/w, R4 L0251-L0256); Ciru Q8 uses group 256 with per-group FP16 scale under ciru_h128_w8_g256_bf16_v1 and transform_block 128 (R4 L0003-L0004, L0029-L0036); Ultra uses w8_g128_h128 head format with g32 (R4 L0005-L0008). Codes, scale placement and per-token transform differ, so weights are not interchangeable byte-for-byte; porting requires recomputing grouping, scale placement and the 128-block transform. The all8-bit equivalence is explicitly not established here.
3. mHC/activation graph and auxiliary bindings mismatch (changes dispatch and acceptance). R2 L0067-L0081: Raon keeps the full mHC residual as hc streams of n_embd (4 * 2560 = 10240 scalars/token, matching R1 L0108 dflash.target_hidden_size), selector width 17 per site, RDA/MLA hybrid layers with NoPE (L0404) and situ_beta 4.0 / situ_linear_beta 25.0 (R1 L0062-L0063); the tilebank path expects H2048/I512 BF16 tiles with SiLU gating (R3 L0022-L0023). Independently, the MTP binding asserts architecture 'Qwen3_5MoeForConditionalGeneration' and vocab 248320 (R5 L0010-L0013) while Raon carries vocab 259840 (R1 L0019), and tool-call routing uses --tool-call-parser qwen3_coder (R5 L0048) with equivalence never observed (R5 jinja is explicitly a Text-only ChatML SFT protocol, L0001).

## Conditional reuse candidates

1. Borrow the GGML Q8_0 block layout (QK8_0=32 codes + one ggml_half scale, 34 B per 32 weights, R4 L0251-L0256) only for a quantization-target/byte-rate study, after recomputing grouping (32 vs 256), scale placement and the Ciru transform_block=128 transform (R4 L0003-L0004); never load it as Ciru weights.
2. Borrow the ChatML-style wire template (function=<name>/parameter=<name> markup, R5 jinja L0034-L0046) and the qwen3_coder/qwen3 parser args (R5 L0048) only as a candidate text protocol, verified by a tool-call round-trip harness; published snippets come from a healthy MiniCPM portable1.0.1 payload (R5) and template similarity alone does not establish parser equivalence.

## Facts, inferred work and unknown outcomes

- Facts (directly from R-line citations above): geometry/byte rates/tuples; guard predicates.
- Inferred engineering work: element counts derived from 3*E*H*I per the quantity definitions; residual/selector widths from hc math; byte rates per block amortization.
- Unknown outcomes (insufficient evidence, NOT assumed either way): actual_Q8_port_will_be_faster_than_native — no runtime/benchmark measurement exists; Ciru G256 is nominally smaller (1.0078125 vs 1.0625 B/w) but that excludes transform_block 128 and other tensors and does not prove wall-clock speed. existing_parser_will_fail_on_Raon_tools — no parser failure is observed or evidenced; the jinja is a text protocol and published snippets are from another model's healthy payload; do not assume a tool-parser failure as proof of incompatibility. unchanged_geometry_activation_guards_admit_raon and Apodex_MTP_guard_admits_Raon are false on direct evidence (R3/R5 assertions vs R1 geometry).

## Cheapest pre-port correctness/admission check (offline, stdlib Python only)

Dry-run comparing the R1-derived geometry against the R3 admission boundary without loading any operands: assert (num_experts, num_local_experts, num_logical_experts, experts_per_token, hidden_dim, intermediate_size) == (256,256,256,8,2048,512); recompute mhc_residual_width = 4 * 2560 = 10240 and selector width = 2*4 + 3*3 = 17; recompute both nominal byte rates (34/32 = 1.0625; (256+2)/256 = 1.0078125); cross-check vocab 259840 vs the MTP guard's asserted 248320. Falsifiable outcome: if any tuple field, width or vocab value mismatches, the corresponding R3 ValueError / R5 assert is reproduced, proving the checkpoint is a non-substitute and blocking all later steps. Stopping criterion: stop and report non-substitutability as soon as the mismatch is reproduced; a clean pass would instead be the falsifiable signal that a sanctioned geometry variant (E256/top8/H2048/I512, no shared/dense slots) exists and must then be adopted before any operand load.

## Later authorized real-operand/dispatch experiment

With only the changed contract admitted, run the quantized gate/up/down codes and scales of one expert layer through both the Ciru G256 dequant path and the borrowed GGML Q8_0 path and compare against the native BF16 reference on a tiny matrix (e.g., 1 expert, shapes (512,2048)/(2048,512), a few tokens). Admission criterion: outputs agree within tolerance 1e-6 (no NaN, same top token). Stopping criteria: any disagreement, NaN or top-1 mismatch aborts the experiment and forbids any compatibility claim; no R3/R5 guard (e.g., the architecture/vocab asserts or tilebank tuple check) may be bypassed to obtain a passing result. Speed claims remain unauthorized until a real benchmark exists.
