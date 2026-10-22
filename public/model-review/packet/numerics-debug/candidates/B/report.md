## Diagnosis of CPU Mismatch in repro.py

### First Differing Recorded Stage

The first differing recorded stage is **`activation_bf16`**:
- Reference: `0.73046875`
- Candidate: `0.734375`

### Evidence Summary

| Field | Reference | Candidate | Difference |
|-------|-----------|-----------|------------|
| `projection_raw` | 1.00390625 | 1.00390625 | 0 |
| `gate_snapshot` | 1.0 | 1.0 | 0 |
| `activation_bf16` | 0.73046875 | 0.734375 | 0.00390625 |
| `output_bf16` | 2.1875 | 2.203125 | 0.015625 |

The `projection_raw` is identical in both paths. The `gate_snapshot` (bf16-rounded projection) is also identical. The divergence arises from **which value is consumed** by the `silu()` operator:
- Reference path: consumes `gate_snapshot` = `bf16(1.00390625)` = `1.0`
- Candidate path: consumes `projection_raw` = `1.00390625` (unrounded)

### Why Matching Diagnostic Snapshots Fail to Prove Same Consumed Operands

The `gate_snapshot` is a *recorded diagnostic value* — it captures the bf16-rounded representation of the projection. However, the actual operand passed to `silu()` is chosen conditionally: `snapshot if reference else raw`. Thus, two paths can produce identical `gate_snapshot` values while consuming different underlying operands. The snapshot is a *observation* of the rounded value, not a guarantee that the rounded value was consumed.

### Competing Explanations

**Explanation 1: Rounding-Boundary Removal (Supported)**
The candidate path bypasses the bf16 rounding that the reference path applies before `silu()`. The raw value 1.00390625 is 0.00390625 above the bf16-rounded value 1.0. This difference propagates through `silu()` and the final multiplication by `up=bf16(3.0)`, producing the observed output difference of 0.015625 (0.5 BF16 ulps in the [2,4) binade).

**Explanation 2: Input Corruption or Reduction-Order Difference (Ruled Out)**
If the `project()` function produced different results due to floating-point reduction order or input corruption, we would see a difference in `projection_raw`. But `projection_raw` is identical (1.00390625) in both paths. This rules out reduction-order differences in the dot product as the cause.

**Explanation 3: Nondeterministic Execution (Ruled Out)**
The program is a deterministic CPU reproduction with no threading, GPU, or external input. The `exit_code` is 0 and the output is reproducible. This does not establish nondeterministic execution.

### What This Evidence Rules Out

1. **Different projection results**: `projection_raw` is identical, so the dot product computation is consistent.
2. **Different gate_snapshot values**: Both paths round 1.00390625 to 1.0 in bf16.
3. **Nondeterminism**: The behavior is deterministic and reproducible.

### What Is Still Needed Before Applying to Real GPU/Model Outputs

1. **GPU kernel verification**: We have only CPU evidence. The real GPU kernel may fuse operations differently, use different precision, or have hardware-specific behavior. The CPU reproduction shows the *potential* for this mismatch but does not prove the GPU exhibits it.
2. **Model-level impact assessment**: We need to know if this pattern (consuming unrounded intermediates in some paths and rounded in others) exists in the actual model architecture, and whether the cumulative effect across layers would change the final token output.
3. **Performance characterization**: The claim about fused path speed in real serving requires benchmarking the actual serving infrastructure.

### Cheapest Discriminating Next Check

Add explicit logging of the *consumed operand* to `silu()` in each path:
```python
print(f"reference_operand: {operand_ref}")
print(f"candidate_operand: {operand_candidate}")
```
This would directly confirm that the reference consumes 1.0 and the candidate consumes 1.00390625, ruling out any alternative explanation involving the `project()` function or external factors.
