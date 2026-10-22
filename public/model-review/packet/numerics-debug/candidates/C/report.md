# CPU mismatch diagnosis (repro.py + TRACE.json)

Scope: this is a fresh CPU reproduction run from the supplied standard library program. The scope line of TRACE.json and repro.py states the artifact is a deliberately small diagnostic, not evidence of any Ciru, Raon or GPU kernel defect, and it contains no nondeterministic input. Nothing here claims a real GPU defect.

## 1. Program behaviour

`run(reference)` computes for x=[0.5, 0.50390625], w=[1.0, 1.0], up=bf16(3.0)=3.0:

- `raw = project(x, w) = 0.5*1 + 0.50390625*1 = 1.00390625` (same in both records).
- `gate_snapshot = bf16(raw)`. 1.00390625 = 1 + 2^-8 is exactly midway between BF16 neighbors 1.0 and 1+1/128 in the [1,2) binade (spacing 2^-7); ties resolve to even -> **1.0** for both records.
- `operand = gate_snapshot if reference else raw`: reference consumes **1.0**, candidate consumes **1.00390625**. The candidate branch skips the `bf16()` round boundary entirely.
- `activation = bf16(silu(operand))`:
  - reference: silu(1.0) = 0.7310585975... -> nearest in [0.5,1) binade (spacing 2^-8 = 0.00390625) is 0.73046875 (M=59).
  - candidate: silu(1.00390625) = 0.7346845865... -> nearest is 0.734375 (M=60), one adjacent step higher.
- `output = bf16(activation * 3.0)`:
  - reference: 0.73046875*3 = 2.19140625, exactly midway between M=12 (2.1875) and M=13 (2.203125) in the [2,4) binade (spacing 2^-6 = 0.015625); tie -> even (M=12) -> **2.1875**.
  - candidate: 0.734375*3 = 2.203125 = M=13 exactly -> **2.203125**.

First differing recorded stage (records compared in program return order: projection_raw, gate_snapshot, activation_bf16, output_bf16): projection_raw and gate_snapshot are equal, so the first record that differs is **activation_bf16**. Earliest different *operand/boundary* implied by the code: the operand fed to silu (snapshot 1.0 vs raw 1.00390625), separated by the removed bf16() round boundary — projection_raw itself is never different, and no earlier recorded field differs.

## 2. Required quantities

All values recomputed by an independent Python reimplementation (matching repro.py/TRACE.json):

| Quantity | Value | Unit | Source |
|---|---|---|---|
| projection_raw | 1.00390625 | scalar | TRACE/CODE (equal in both) |
| reference_gate_snapshot | 1.0 | scalar | TRACE |
| candidate_gate_snapshot | 1.0 | scalar | TRACE |
| reference_activation | 0.73046875 | scalar | TRACE |
| candidate_activation | 0.734375 | scalar | TRACE |
| activation_absolute_difference | 0.00390625 | scalar | CODE |
| reference_output | 2.1875 | scalar | TRACE |
| candidate_output | 2.203125 | scalar | TRACE |
| output_absolute_difference | 0.015625 | scalar | CODE (1 x 3.0 step) |
| BF16_spacing_near_output | 0.015625 | scalar | CODE (adjacent BF16 spacing in the positive [2,4) binade = 2^(1-7) = 2^-6) |
| output_difference_in_BF16_ulps | 1 | ulp | CODE (ULP index 12 -> 13) |
| candidate_output_if_it_consumes_rounded_gate | 2.1875 | scalar | CODE (counterfactual: candidate activation replaced by bf16(silu(gate_snapshot)), same helpers) |

## 3. Matching snapshots do not prove matching consumed operands

The diagnostic `gate_snapshot` is a lossy, rounded quantity: bf16(1.00390625) collapses to exactly 1.0, and both consumed operands' neighborhood (1.0 and 1.00390625) record 1.0. Two different operands (1.0 and 1.00390625) can produce an identical snapshot, and silu then rounds them differently (0.73046875 vs 0.734375). Hence equality of recorded gate snapshots is consistent with — and here does coexist with — different consumed operands (reference operand 1.0 vs candidate operand 1.00390625). A snapshot is a *recorded* value; the operand actually passed to the next operator is selected by the reference/candidate branch before the snapshot is applied on the reference path.

## 4. Competing explanations

**Explanation A — missing BF16 round boundary (accepted).** The candidate path feeds raw projection_raw into silu instead of gate_snapshot. Evidence supporting this: identical projection_raw and identical inputs/weights; exactly one-ulp propagation consistent with a one-step operand difference; and the counterfactual candidate_output_if_it_consumes_rounded_gate = 2.1875 reproduces reference_output exactly when only the candidate activation input is changed to its BF16 snapshot.

**Explanation B — reduction-order / input corruption (rejected).** If the project loop order, the weights, or the inputs were corrupted for one record, projection_raw would differ (it is measured as 1.00390625 for both, and the input/weight arrays are identical in the trace), and the output difference would not be a clean 1-ulp product of a single activation step. Ruled out by this exact evidence.

**Explanation C — output-side rounding artifact (rejected as root cause).** The [2,4) binade tie (2.19140625 -> 2.1875 ties-to-even) does affect which M is selected, but the difference is still fully caused by the upstream activation change (0.00390625 * 3 = 0.01171875... quantized by the tie rule); changing only the candidate activation input to its rounded gate snapshot (Explanation A's counterfactual) makes the output match the reference exactly, which cannot be produced by output-side rounding alone.

This packet rules out: nondeterministic execution (fixed inputs, single deterministic run), any GPU/Ciru/Raon kernel defect (explicitly out of scope), and a model-level effect (no model/token data exists here).

## 5. Remaining evidence needed before real-model/GPU application

- Confirm the operand the real fused path actually consumes (operand tracing in the deployed kernel), not diagnostic snapshots.
- Apply the diagnosis to real BF16/FP16 tensor-core rounding semantics; CPU f32-round-trip helpers (`struct`, `math.exp`) do not model GPU kernels.
- Measure a real final-token output: 1 ulp (0.015625) may or may not cross a decision boundary — real_model_final_token_would_change is unknown from this packet.
- Benchmark throughput/latency on real serving workloads — fused_path_is_faster_in_real_serving is unknown (no timing data in this artifact); CPU reproduction ≠ measured real deployment speed.
- Check determinism/nondeterminism of the deployed pipeline separately; this packet establishes no nondeterministic execution (this_packet_establishes_nondeterministic_execution = false).