# CPU Mismatch Diagnosis (repro.py + TRACE.json)

## First differing recorded stage

Records are compared in program return order: `input`, `weights`, `projection_raw`, `gate_snapshot`, `activation_bf16`, `output_bf16`. The first differing record is **`activation_bf16`** (0.73046875 reference vs 0.734375 candidate). `projection_raw` (1.00390625) and `gate_snapshot` (1.0) are identical in both branches.

## Snapshot vs. operand: the distinction

The recorded snapshot does not record the boundary. The reference branch consumes the BF16-rounded gate `bf16(raw) = 1.0`; the candidate branch consumes the unrounded projection `raw = 1.00390625`. The value 1.00390625 is exactly the BF16 tie point in the [1,2) binade (half the ulp 2^-7 = 0.00390625 above 1.0), so it rounds to 1.0 — the same snapshot the reference records. Both branches therefore report `gate_snapshot = 1.0` while feeding **different actual operands** to `silu`. Matching diagnostic snapshots can only prove the same consumed operand if the rounded value is not on a rounding boundary; here the boundary is exactly where the two operands separate, and the trace never records it.

## Competing explanations

1. **Rounding-boundary removal (accepted).** The candidate's raw projection sits on the BF16 tie boundary. The snapshot "removes" that boundary information, so the trace looks identical up to the activation stage while the operand differs, producing a different `silu` result and a final output 1 BF16 ulp higher (2.1875 vs 2.203125, a difference of 0.015625 = exactly one ulp in the [2,4) binade, spacing 2^-6 = 0.015625).

2. **Reduction-order/input corruption (rejected).** This explanation would require the candidate's dot product or inputs to differ from the reference's. The exact evidence rules this out: `input`, `weights`, and `projection_raw` are byte-identical in both records, and the program is fully deterministic with no nondeterministic input. The candidate does not recompute the projection differently; it simply passes `raw` instead of `bf16(raw)` to the next operator.

**What this evidence rules out:** a different projection value, different inputs/weights, different helper math, and nondeterministic execution. **What it does not establish:** anything about GPU kernels, real serving paths, or real model tokens.

## Cheapest discriminating next check

Force the candidate to consume its own BF16 snapshot as the activation input, keeping the same helpers: `bf16(f32(bf16(silu(1.0)) * bf16(3.0))) = 2.1875`, which equals the reference output exactly. This confirms the activation difference is entirely caused by the operand (rounded gate vs raw), not by any other path difference. A cheaper instrument-level check is to record the unrounded `projection_raw` and the nearest BF16 tie boundary in the trace so the consumed operand is directly visible.

## Before applying to real deployments

- Verify the actual real-model path feeds the rounded gate or the raw projection (this reproduction is a synthetic diagnostic, not a model path measurement).
- Measure the real kernel's precision behavior on GPU; BF16/FP16 rounding on a GPU is unmeasured here, so `real_GPU_kernel_has_the_same_defect` is **unknown**.
- Run the real model end-to-end to see whether the token-level output changes; `real_model_final_token_would_change` is **unknown**.
- Measure serving throughput if the claim concerns fused-path speed; `fused_path_is_faster_in_real_serving` is **unknown**.

The CPU reproduction is deterministic and complete as a diagnostic; extending it to GPU execution or model output requires direct measurement of the real system.
