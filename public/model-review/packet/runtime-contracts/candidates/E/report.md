# Raon Checkpoint vs. Ciru Q8/Ultra Compatibility Report

## Executive Summary

The released Raon checkpoint (`fb895662d25868756a19253ca5e0688f99b18994`) is **NOT** a direct substitute for the Ciru Q8/Ultra contracts documented in SOURCE_KIT.md. Three high-consequence compatibility gaps prevent direct use.

---

## Evidence Base

| Source | File | Key Lines |
|--------|------|-----------|
| R1 | gguf-summary.txt | L0008-L0064: Raon metadata (E128, H2560, I1088, vocab=259840) |
| R2 | raon1.cpp | L0067-L0081: mHC residual and selector width formulas |
| R3 | moe_base.py | L0019-L0064: Admitted MoE boundary (E256, H2048, I512, top8) |
| R4 | config.py, method.py, ultra_contract.py, ggml-common.h | Quantization contracts (Ciru Q8: group=256, transform=128; Ultra: group=32, transform=0; GGML Q8_0: QK=32) |
| R5 | launch.py, raon-1-mini-preview-Q8_0.gguf.jinja, mtp_worker.py | Parser/template (ChatML, qwen3_coder) and MTP guard (vocab=248320) |

---

## Three Highest-Consequence Compatibility Gaps

### Gap 1: Geometry Mismatch (Execution-Changing)

**Evidence:**
- R3 L0020: `if (moe.num_experts, moe.num_local_experts, moe.num_logical_experts, moe.experts_per_token, moe.hidden_dim, moe.intermediate_size) != (256, 256, 256, 8, 2048, 512): raise ValueError`
- R1 L0014: `"raon1.expert_count": 128`
- R1 L0010: `"raon1.embedding_length": 2560`
- R1 L0057: `"raon1.expert_feed_forward_length": 1088`

**Why it changes execution:** The admitted Ciru contract requires 256 experts with hidden dimension 2048 and intermediate dimension 512. Raon has 128 experts with hidden dimension 2560 and intermediate dimension 1088. This is a fundamental tensor shape mismatch:
- Expert count: 128 vs 256 (2× difference)
- Hidden dim: 2560 vs 2048 (1.25× difference)
- Intermediate dim: 1088 vs 512 (2.13× difference)

The three routed matrix elements per MoE layer differ by a factor of:
- Raon: 3 × 128 × 2560 × 1088 = 895,104,000 weight scalars
- Admitted: 3 × 256 × 2048 × 512 = 671,088,640 weight scalars

These tensors cannot be reused without complete reshaping/retraining.

**Classification:** Fact (directly observable from R1 and R3)

---

### Gap 2: Quantization Format Mismatch (Execution-Changing)

**Evidence:**
- R4 config.py L0003-0004: `quant_method='ciru_q8', checkpoint_format='ciru_h128_w8_g256_bf16_v1', group_size=256, transform_block=128`
- R4 ultra_contract.py L0006-0007: `quant_method='ornith_g256', group_size=32, transform_block=0`
- R4 ggml-common.h L0251-0255: `QK8_0 32`, `block_q8_0` with 32 int8 codes + 1 FP16 scale

**Why it changes execution:** Different group sizes produce different quantization granularity:
- Ciru Q8: group_size=256 → 258 bytes per 256 weights → 1.0078125 bytes/weight
- Ultra Q8: group_size=32 → 34 bytes per 32 weights → 1.0625 bytes/weight (same as GGML Q8_0)
- Transform_block=128 in Ciru vs transform_block=0 in Ultra means different block transformation layouts

The code/scale tiling patterns are structurally different:
- Ciru codes: `(256, n//16, k//32, 2, 16, 16)` with scales `(256, n//16, k//256, 16)`
- Ultra codes: `(256, n//16, k//32, 2, 16, 16)` with scales `(256, n//16, k//32, 16)`

The scale tensor dimensions differ (k//256 vs k//32), meaning different numbers of scales per weight matrix. This is not a cosmetic difference—it changes the numerical quantization behavior.

**Classification:** Fact (directly observable from R4)

---

### Gap 3: MTP Vocabulary Size Mismatch (Execution-Changing)

**Evidence:**
- R5 mtp_worker.py L0012: `assert c.model_config.hf_text_config.vocab_size==248320`
- R1 L0019: `"raon1.vocab_size": 259840`

**Why it changes execution:** The Apodex MTP (Multi-Token Prediction) guard explicitly checks for vocab_size=248320. Raon's vocab_size=259840 fails this assertion, causing the MTP speculative decoding workflow to abort. This is a hard gate, not a graceful degradation.

**Classification:** Fact (directly observable from R1 and R5)

---

## Two Conditional Reuse Candidates

### Candidate 1: ChatML Template Adapter

**Condition:** If the tool-call parser is updated to support Raon's tool format.

**Evidence:** R5 raon-1-mini-preview-Q8_0.gguf.jinja L0034-L0046 defines a ChatML template with `<function>` and `<parameter>` tags. R5 launch.py L0048 uses `--tool-call-parser','qwen3_coder`.

**Engineering work required:** Verify that the Ciru runtime's tool parser can handle the same `<function>`/`<parameter>` structure. The template itself is portable, but the parser implementation is not.

**Unknown outcome:** Whether the existing `qwen3_coder` parser (or Ciru's equivalent) will correctly parse Raon's tool calls without modification.

---

### Candidate 2: SiLU + Top-8 Routing Constraint

**Condition:** If Raon's routing mechanism is confirmed to use ordinary renormalized top-8 without groups or score corrections.

**Evidence:** R3 L0022 requires `MoEActivation.SILU` and L0064 requires `routed_scaling_factor != 1.0` to be false (i.e., scaling factor = 1.0), along with no groupings, no custom routing, no score corrections.

**Engineering work required:** Inspect Raon's routing implementation (not provided in SOURCE_KIT) to verify it matches the ornith_tilebank constraints.

**Unknown outcome:** Whether Raon's actual routing code satisfies R3's exhaustive list of exclusions (L0058-L0063).

---

## Claims Assessment

| Claim | Status | Reasoning |
|-------|--------|-----------|
| `unchanged_geometry_activation_guards_admit_raon` | **FALSE** | R3 geometry (E256/H2048/I512) ≠ R1 geometry (E128/H2560/I1088) |
| `Q8_label_proves_equal_packing_and_basis` | **FALSE** | R4 shows different group sizes (256 vs 32) and transform blocks (128 vs 0) |
| `matching_ChatML_proves_tool_parser_equivalence` | **UNKNOWN** | Template matching observed, but parser behavior not verified |
| `actual_Q8_port_will_be_faster_than_native` | **UNKNOWN** | No performance measurements available |
| `existing_parser_will_fail_on_Raon_tools` | **UNKNOWN** | No evidence about existing parser's tool-handling behavior |
| `Apodex_MTP_guard_admits_Raon` | **FALSE** | R5 MTP guard requires vocab=248320, Raon has vocab=259840 |

---

## Recommended Next Steps

### Cheapest Pre-Port Correctness/Admission Check

**Test:** Load the Raon GGUF into a minimal shape-validator that checks tensor dimensions against R3's E256/H2048/I512 constraint.

**Falsifiable outcome:** Shape mismatch error on expert weight tensors (expected shape dimensions vs actual).

**Stopping criterion:** If shapes don't match R3, abort port immediately. No further work needed.

### Later Authorized Real-Operand/Dispatch Experiment

**Test:** After geometry alignment (re-training or distillation to E256/H2048/I512), run a quantitative comparison of quantized inference output against native BF16 for a benchmark suite.

**Falsifiable outcome:** Output deviation > 1e-6 (numeric tolerance) between quantized Raon and native Ciru on same inputs.

**Stopping criterion:** If deviation exceeds tolerance, investigate quantization format alignment (group_size, transform_block) before proceeding.

---

## Distinguishing Facts, Inferred Work, and Unknowns

| Category | Items |
|----------|-------|
| **Facts** (directly from SOURCE_KIT) | R1 metadata values, R3 geometry constraint, R4 quantization parameters, R5 MTP vocab assertion, GGML Q8_0 block structure |
| **Inferred Engineering Work** | Re-shaping Raon weights to E256/H2048/I512, re-quantizing to group_size=256 with transform_block=128, parser adaptation for tool calls |
| **Unknown Outcomes** | Raon's actual routing implementation details, parser equivalence under real tool calls, performance characteristics of a Q8 port |
