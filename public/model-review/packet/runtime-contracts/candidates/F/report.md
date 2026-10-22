# Compatibility review: released Raon checkpoint vs. Ciru Q8 / Ultra contracts

**Scope.** This is a source-level assessment from the pinned excerpts only. No network, GPU, or port implementation was performed; no measured results exist. Facts are distinguished from inferred engineering work and unknown outcomes.

## Key quantities (computed from the kit)

| quantity | value | unit | source |
|---|---|---|---|
| mhc_residual_width | 10240 | scalars/token | R2 (formula) / R1 (values) |
| mhc_selector_width | 17 | scalars/site/token | R2 |
| raon_routed_three_matrix_elements | 1061191680 | weight-scalars/MoE-layer | R1 |
| admitted_routed_three_matrix_elements | 805306368 | weight-scalars/MoE-layer | R3 |
| GGML_Q8_nominal_bytes_per_weight | 1.0625 | bytes/weight | R4 |
| Ciru_G256_nominal_bytes_per_weight | 1.0078125 | bytes/weight | R4 |

- mhc_residual_width: R2 states the layer inputs are "the full mHC residual: hc streams of n_embd each" with `n_embd_layer_inp_impl = dsv4_hc_mult * n_embd` (L0067-L0068); R1 releases embedding_length=2560 (L0010) and dflash.target_hidden_size=10240 (L0108), implying hc=4 and width 10240. **Inferred** (hc not released directly).
- mhc_selector_width: R2 gives `hc_mix_dim = 2*hc + (hc - 1)*(hc - 1)` (L0081) = 2·4 + 3² = 17. **Inferred** from the hc=4 inference.
- raon_routed_three_matrix_elements: 3·E·H·I with E=128−1=127 routed experts (expert_count L0014 minus expert_shared_count L0058, excluding shared), H=2560 (L0010), I=1088 (L0057) = 1,061,191,680. **Inferred** on the shared-expert exclusion.
- admitted_routed_three_matrix_elements: 3·256·2048·512 = 805,306,368 from R3's required tuple (L0019-L0021). **Fact** from R3.
- GGML_Q8: block_q8_0 is `ggml_half d + int8 qs[32]` = 34 bytes per 32 weights = 1.0625 B/W (L0251-L0255). **Fact** from R4.
- Ciru_G256: 8-bit code plus one FP16 scale per 256 weights (ciru_q8 group_size=256, R4 config.py L0003-L0004; scales shape k//256, method.py L0035-L0036) = 1 + 2/256 = 1.0078125 B/W. **Fact** from R4. Note: ornith_g256 uses group_size=32 (ultra_contract.py L0007), a second distinct contract.

## Claim evaluation

| claim | verdict | evidence |
|---|---|---|
| unchanged_geometry_activation_guards_admit_raon | **false** | R3 requires exactly (E=256, 256, 256, experts_per_token=8, H=2048, I=512) with BF16/SiLU and unchanged renormalized top8 routing (L0019-L0064). Raon releases E=128, H=2560, I=1088 (L0014, L0010, L0057) and expert_used_count=6 (L0015). Mismatch is fatal at the guard. |
| Q8_label_proves_equal_packing_and_basis | **false** | Raon's Q8_0 label (jinja filename) maps to GGML block_q8_0: 32 int8 codes + one FP16 delta per block (R4 ggml-common.h L0251-L0255). Ciru Q8 packs codes as (…,2,16,16) with scales at k//256 — different block granularity, different scale layout (R4 method.py L0035-L0036). Same label class, different basis. |
| matching_ChatML_proves_tool_parser_equivalence | **false** | R5 launch.py selects `--tool-call-parser qwen3_coder` (L0048); the Raon jinja defines a ChatML SFT protocol with `<function>/<parameter>` tags (L0001, L0034-L0046). A shared text protocol does not prove the parser component handles Raon's tags identically. **Inferred**: format ≠ parser. |
| actual_Q8_port_will_be_faster_than_native | **unknown** | No measurement exists. Speed depends on memory bandwidth, kernel efficiency, and the re-quantization cost. **Unknown outcome**. |
| existing_parser_will_fail_on_Raon_tools | **unknown** | We have no observation of qwen3_coder on Raon tool output. The task explicitly forbids assuming an unobserved parser failure. **Unknown outcome**. |
| Apodex_MTP_guard_admits_Raon | **false** | R5 mtp_worker.py asserts `architecture=='Qwen3_5MoeForConditionalGeneration'` and `vocab_size==248320` (L0011-L0012). Raon releases vocab_size=259840 (L0019) and is Raon's own NoPE/mHC architecture (R2). The guard rejects Raon. |

## Three highest-consequence compatibility gaps

1. **MoE geometry mismatch (R3 vs R1)** — Raon: E=128, H=2560, I=1088 (R1 L0014, L0010, L0057). Admitted: E=256, H=2048, I=512 (R3 L0019-L0021). **Why execution changes:** the routing tensor shapes, the three expert matrices (1.061B vs 0.805B weight scalars), and the renormalized top8 dispatch are all shape-dependent. The R3 ValueError guard rejects Raon's geometry outright; any port must re-architect the MoE layer, not just remap weights.

2. **Quantization contract mismatch (R4)** — Raon Q8_0: 32 int8 codes + one FP16 scale per 32 weights (R4 ggml-common.h L0251-L0255). Ciru Q8: 2×16×16 code blocks + one FP16 scale per 256 weights (R4 method.py L0035-L0036); ornith_g256 separately uses group_size=32 (R4 ultra_contract.py L0007). **Why execution changes:** direct weight loading produces wrong scales and precision; the port requires full re-quantization, which changes memory footprint (1.0625 vs 1.0078125 B/W) and the decode kernels. Do not equate 8-bit labels across contracts.

3. **MTP/Parser guard mismatch (R5)** — R5 requires architecture `Qwen3_5MoeForConditionalGeneration` and vocab_size=248320 (L0011-L0012). Raon has vocab_size=259840 and a distinct architecture (R1 L0019, R2). **Why execution changes:** the MTP admission gate rejects the model before any inference; the qwen3_coder tool parser may not handle Raon's `<function>/<parameter>` tags (R5 L0048, jinja L0034-L0046). Do not treat protocol similarity as parser equivalence.

## Conditional reuse candidates

1. **GGML Q8_0 decode infrastructure.** The released checkpoint is already in standard GGML Q8_0 format (jinja filename `…Q8_0.gguf.jinja`; block_q8_0 layout R4). If the port targets GGML Q8_0 rather than ciru_q8, the existing Q8_0 weight-load and decode kernels are reusable. **Condition:** the runtime must support GGML Q8_0, and the port deliberately targets that format.
2. **ChatML tool-call protocol template.** Raon's jinja (R5 L0001, L0034-L0046) defines a well-formed ChatML SFT protocol. If the tool parser is adapted to Raon's tag syntax, the protocol text is reusable without reworking the chat layer. **Condition:** parser compatibility verified; not assumed.

## Recommended verification path

- **Cheapest pre-port correctness/admission check:** read the Raon GGUF header and compare against R3's required tuple `(256,256,256,8,2048,512)` and R5's MTP assertions (architecture, vocab 248320). Falsifiable outcome: any metadata mismatch (geometry, vocab, architecture). Stopping criteria: terminate the port plan on the first mismatch — the guard rejection is deterministic. **Do not bypass the guard to "prove" compatibility.**
- **Later authorized real-operand/dispatch experiment:** only after geometry adaptation, load one MoE layer at the admitted topology (E256/H2048/I512) with weights re-quantized to ciru_q8, run renormalized top8 routing plus SiLU gating, and compare against a BF16 reference. Falsifiable outcome: any output mismatch. Stopping criteria: deterministic match within 1e-6, or a tolerance violation that terminates the run.

## Caveats

- mhc_residual_width (10240) and mhc_selector_width (17) are **inferred** from R1's dflash.target_hidden_size and embedding_length via R2's formula; hc is not released directly.
- The shared-expert exclusion in raon_routed_three_matrix_elements (E=127) is **inferred**; R1's expert_shared_count=1 is released but the exclusion convention is not explicit.
- Performance claims and parser behavior are **unknown outcomes** — they require measurement, not inference.
