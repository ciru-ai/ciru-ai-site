# CPU Mismatch Diagnosis — repro.py / TRACE.json

## First differing recorded stage
Comparing the program return order (reference run, then candidate run; keys in
insertion order: input, weights, projection_raw, gate_snapshot, activation_bf16,
output_bf16), the first field where the recorded values differ is
**activation_bf16** (reference 0.73046875 vs candidate 0.734375). Downstream,
output_bf16 also differs (2.1875 vs 2.203125).

## Observation vs. earliest different operand/boundary
The observed divergence is in the activation (and then output). The earliest
different operand/boundary implied by the code is the raw→gate_snapshot BF16
rounding boundary: the raw projection is 1.00390625, which BF16-rounds to the
gate snapshot 1.0, and the candidate consumed the unrounded raw while the
reference consumed the rounded snapshot. The stage-level divergence is downstream
of that boundary.

## Why matching snapshots may not prove matching consumed operands
Both runs recorded gate_snapshot = 1.0 (the BF16 of the same raw), yet the
operands consumed differed (raw 1.00390625 vs rounded 1.0). Snapshot equality
therefore does not establish that the same operand reached the next operator;
the rounding boundary masked the raw value.

## Competing explanations
1. Missing round boundary (preferred): the candidate skipped the BF16 round before
   gate consumption, so it consumed the unrounded value. This exactly explains the
   activation and output mismatch; the counterfactual (candidate consuming the
   rounded gate) reproduces the reference output (2.1875).
2. Reduction-order/input corruption: not supported by this packet — inputs, weights,
   projection_raw and gate_snapshot are all identical between runs, and CPU
   execution here is deterministic.

## What this evidence rules out / does not establish
It rules out reduction-order or input corruption, nondeterministic execution, and
projection_raw disagreement as the cause. It does not establish anything about a
real GPU kernel, real model outputs, or the fused serving path.

## Next check
Run the candidate with the rounded gate snapshot as its operand (the existing
counterfactual) and confirm the outputs match the reference; this is the cheapest
discriminating check for the missing-round-boundary hypothesis.

## Scope
This packet establishes behavior of a deterministic standard-library CPU program.
It is not evidence of a Ciru/Raon/GPU kernel defect, nor of real model final-token
changes, nor of fused-path performance.
