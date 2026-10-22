# Explicitly synthetic serving audit
All timings are invented for this closed exercise; none are Ciru/model measurements. A and B share target weights but have different execution/cache adapters. Only supplied evidence is available.

## S1: Sequential C1 ledger
Every request outputs512 tokens. Rows give request counts and arithmetic mean wall seconds/request; each request finishes before the next starts. The input/output length strata are fixed. Samples are independent, not paired; per-request distributions and sampling uncertainties were not retained.

| package | short count | short mean s | long count | long mean s |
| A |90|2|10|10|
| B |10|1|90|9|

The deployment decision's target mix is90% short,10% long. Standardize the two stratum means to that same target mix, not each package's observed mix. Do not infer that every request improved from stratum means.

## S2: One C8 cohort per package
Eight requests each output512 tokens. Wall = simultaneous submission through last completion. A:20s wall,1.2s reported p95 first-visible-token time,0/4096 input prefix tokens cached. B:16s wall,1.5s p95,3072/4096 input prefix tokens cached. A always ran first from empty state; B then reused the source snapshot. No cold reverse-order C8 run exists. No correctness or token-answer equivalence test was run. Do not mix this C8 cohort with the S1 C1 ledger.

Slide claim: “B's kernel made every request25% faster; summing the timers below explains elapsed time.” No kernel-isolation experiment or repeatability interval is supplied.

## S3: Separate B asynchronous trace
Wall interval[0,12)seconds. Kernel activity[0,6); transfer[2,8); queue waiting[7,10). Intervals are measured on one clock, exact, half-open; they may involve different requests in the cohort and overlap. No other activity was instrumented. Compute interval union and uncovered wall; uncovered does not itself identify overhead or a bottleneck. This is a separate diagnostic trace, not S2's timing breakdown.
