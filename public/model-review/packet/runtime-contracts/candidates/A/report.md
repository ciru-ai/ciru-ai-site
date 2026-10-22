# Raon vs Ciru Q8/Ultra Compatibility Assessment

**Source:** SOURCE_KIT.md (R1–R5). Release provenance: Raon fork commit `fb895662d25868756a19253ca5e0688f99b18994`; GGUF revision `fe24f24edd834355368b20353a4d499d2752b1f3`. This is an actual-source research review, not a measured port or benchmark.

## Verdict

The released Raon checkpoint is **NOT** a direct substitute for the shown Ciru Q8 / Ornith Ultra contracts. It fails the admission geometry, runs a different graph (mHC residual/selector, not dense QKV + E256/H2048/I512 MLP), and ships an "Q8" label over a packing scheme incompatible with both Ciru and Ultra.

## Quantities (computed from R1/R2/R3/R4; tolerance 1e-6)

| Field | Value | Unit | Source | Derivation |
|---|---|---|---|---|
| mhc_residual_width | 10240.0 | scalars/token | R2 (R1 counts) | hc * n_embd = 4 * 2560; R2 L0067–L0068 `n_embd_layer_inp_impl = dsv4_hc_mult * n_embd`, hc = dsv4_hc_mult = hyper_connection.count = 4 (R1) |
| mhc_selector_width | 17.0 | scalars/site/token | R2 | hc_mix_dim = 2*hc + (hc-1)^2 = 8 + 9 (R2 L0080–L0081) |
| raon_routed_three_matrix_elements | 1069547520.0 | weight-scalars/MoE-layer | R1 | 3 * E * H * I = 3 * 128 * 2560 * 1088 (R1) |
| admitted_routed_three_matrix_elements | 805306368.0 | weight-scalars/MoE-layer | R3 | 3 * 256 * 2048 * 512 (moe_base.py L0019–L0021) |
| GGML_Q8_nominal_bytes_per_weight | 1.0625 | bytes/weight | R4 | (32 codes + 1 FP16 scale) / 32 = 34/32 (ggml-common.h L0251–L0256) |
| Ciru_G256_nominal_bytes_per_weight | 0.01171875 | bytes/weight | R4 | (1 byte + 1 FP16 scale) / 256 = 3/256 (config.py; method.py L0030–L0036) |

## Required claims

| Claim | Value | Basis |
|---|---|---|
| unchanged_geometry_activation_guards_admit_raon | **false** | R3 L0019–L0064 requires E256/top-8/H2048/I512, BF16, ordinary SiLU, renormalized top-k routing, no shared/redundant experts. Raon is E128/top-6, H2560, I1088, uses mHC activations (situ_beta 4.0, situ_linear_beta 25.0), and has 1 shared + 1 leading-dense block (R1). The guard raises ValueError at load. |
| Q8_label_proves_equal_packing_and_basis | **false** | Three distinct 8-bit schemes in R4: Ciru Q8 = `ciru_h128_w8_g256_bf16_v1`, group_size=256, transform_block=128, scales `(256, n//16, k//256, 16)` (method.py L0030–L0036); Ornith Ultra = g32, transform_block=0, scales `(256, n//16, k//32, 16)` (ultra_contract.py L0021–L0024); GGML Q8_0 = QK8_0=32 block (ggml-common.h L0251–L0256). Same label, different packing and basis. |
| matching_ChatML_proves_tool_parser_equivalence | **false** | ChatML surface similarity does not imply the parser grammar is equivalent; the parser implementation decides (R5). |
| actual_Q8_port_will_be_faster_than_native | **unknown** | No measurement possible without an implementation; native and Raon geometries differ, so speed is not inferable. |
| existing_parser_will_fail_on_Raon_tools | **unknown** | Unobserved; the tool-call parser source is not in the kit. Do not assume failure or success. |
| Apodex_MTP_guard_admits_Raon | **false** | mtp_worker.py L0010–L0013 asserts `architecture == Qwen3_5MoeForConditionalGeneration` and `vocab_size == 248320`; Raon's vocab_size = 259840 (R1) → assert fails. |

## Three highest-consequence compatibility gaps

**GAP 1 — MoE geometry and routing admission mismatch (FACT, proven R1 vs R3).**
R1: expert_count=128, expert_used_count=6, embedding_length=2560, expert_feed_forward_length=1088, expert_shared_count=1, leading_dense_block_count=1, vocab_size=259840. R3 moe_base.py L0019–L0021 admits only `(256,256,256,8,2048,512)` = E256/top-8/H2048/I512 without shared/redundant expert slots; L0022–L0023 require bf16 + ordinary SiLU; L0058–L0064 require unchanged ordinary renormalized top-k routing and reject group-topk, custom routing, score correction, or routing-on-input. **Why it changes execution:** the guard raises ValueError at load — admission is blocked before any compute. Even if bypassed, top-6 vs top-8 dispatch changes which experts fire, and the extra shared + leading-dense experts alter tensor shapes and the residual sum, so outputs diverge.

**GAP 2 — mHC graph/topology mismatch (FACT, proven R2 vs R4).**
R2 L0067–L0068: extracted layer inputs are the full mHC residual, hc streams of n_embd each, `n_embd_layer_inp_impl = dsv4_hc_mult * n_embd`; L0079–L0081: selector width per site is `pre(hc) + post(hc) + (hc-1)^2` Helmert coordinates. With hc=4 (R1), this is 10240 scalars/token residual and 17 scalars/site/token selector. L0025 notes RDA/MLA hybrid memory per layer. **Why it changes execution:** projection/MLP shapes, attention layouts, and the hyper-connection/selector mechanism cannot be wired to Ciru/Ultra kernels by weight remapping alone — a full graph rewrite is required, which invalidates any pre-packaged weight layout. The mHC activations (situ_beta=4.0, situ_linear_beta=25.0, R1) behave differently from ordinary SiLU.

**GAP 3 — Quantization packing/basis mismatch (FACT, proven R4).**
"Ciru Q8" is `ciru_h128_w8_g256_bf16_v1` with group_size=256, transform_block=128 (config.py); Ultra is g32, transform_block=0 (ultra_contract.py); GGML Q8_0 is QK8_0=32 (ggml-common.h L0251–L0256). Nominal densities: 1.0625 vs 0.01171875 bytes/weight. **Why it changes execution:** a mislabeled Q8 tensor cannot be dequantized by Ciru/Ultra kernels — either a shape/stride mismatch (hard fail) or, if shapes coincidentally align, silent dequant misalignment corrupting every routed weight. Do not equate all 8-bit formats.

(For completeness: GAP 4 — tool-parser equivalence unproven (UNKNOWN, R5). Raon's template emits custom tool markup; launch.py ships `--tool-call-parser qwen3_coder` (R5 L0048). Surface ChatML similarity is not grammar equivalence.)

## Two conditional reuse candidates

1. **Reuse the admission contract as a target-semantics spec, not a drop-in (INFERRED ENGINEERING WORK).** Treat moe_base.py L0019–L0064 (BF16 SiLU, renormalized top-k, no custom routing/group-topk/score correction, no shared/redundant experts) as the target semantics for a Raon-native MoE kernel adapted to Raon's 128 experts/top-6/used-6 and H2560/I1088 geometry. The contract specifies *what* must compute, not *how*; the kernel must be rebuilt for the mHC residual (10240) and selector (17/site) layout.

2. **Reuse the 8-bit unpacking machinery as a template for a NEW Raon quantizer (INFERRED ENGINEERING WORK).** Reuse method.py L0030–L0036 / ultra_contract.py L0021–L0024 index math and code/scale layout patterns only *after* measuring Raon weight distributions to pick group_size and transform_block. The pre-packaged Ciru/Ultra weights do not apply (R1 geometry fails R3), but the dequant index math is a reusable design input.

(Conditional third: retain the Raon SFT template as the generation protocol (R5 L0001–L0046) if the graph is re-implemented, but validate the tool parser against the actual template markup rather than inferring it from ChatML names.)

## Recommended experiment path

**Cheapest pre-port correctness/admission check (static, no GPU; pure Python):** parse R1 Raon gguf headers and assert against the admission contract.
- Assert set 1: `(256,256,256,8,2048,512)` vs `(128,128,128,6,2560,1088)` from moe_base.py L0019–L0023 (+ L0058–L0064 routing options).
- Assert set 2: Ciru prefix/geometry checks method.py L0030–L0034.
- Assert set 3: MTP guard mtp_worker.py L0010–L0013 (`arch == Qwen3_5MoeForConditionalGeneration` AND `vocab_size == 248320` vs Raon 259840).

Falsifiable outcome: every assert raises ValueError (confirmed by the static comparison). **Stopping criterion:** if any admission check fails (all do), halt a naive weight-copy port; do not proceed to GPU execution. This check detects refusal to admit — passing would never be used as proof of compatibility. Safety guards remain in place.

**Later authorized real-operand/dispatch experiment (only after a Raon-native mHC graph kernel exists, on real token inputs, no guard bypass):** run generation on a held-out prompt with actual top-6/used-6 routing and compare token-level outputs and fired-expert sets against a float32 reference implementation of the same mHC graph (R2 L0067–L0081). Falsifiable outcome: top-6 vs top-8 dispatch divergence and output-token divergence beyond tolerance. **Stopping criterion:** token-level divergence exceeds threshold, or the kernel fails to load/gate on the real graph. Existing safety guards stay in place; no guard bypass is used as compatibility evidence.

## Fact / inferred / unknown summary

- **FACT (proven by sources):** admission geometry mismatch; mHC graph mismatch; three distinct 8-bit packing schemes; MTP guard rejects Raon's vocab/arch; surface ChatML markup is not parser equivalence.
- **INFERRED ENGINEERING WORK (not a port):** what a Raon-native MoE/quant kernel must implement to satisfy the admission contract; reusable dequant index math; retained generation protocol.
- **UNKNOWN (insufficient evidence, not a default):** whether the existing `qwen3_coder` parser succeeds or fails on Raon's tool markup; whether a correct native port would be faster than native.
