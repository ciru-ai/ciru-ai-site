# PACKET.md audit: observation, inference, aggregation, timer overlap, uncertainty

## S1 — Sequential C1 ledger (raw observations, source S1)
- A: 90 short @ 2s + 10 long @ 10s (observed mix 90/10). B: 10 short @ 1s + 90 long @ 9s (observed mix 10/90). Each request outputs 512 tokens; requests are sequential and independent.

**Observations vs inference.** Within each stratum, B's mean is lower than A's (short 1<2, long 9<10) — a direct stratum-level observation. A_observed_C1_mean = 0.9*2+0.1*10 = 2.8 s/request; B_observed_C1_mean = 0.1*1+0.9*9 = 8.2 s/request. B_observed_C1_mean_lower_within_both_strata = true. Inference: because the *observed* mixes differ, the naive 8.2 vs 2.8 comparison conflates workload mix with rate; the packet explicitly forbids per-request inference from stratum means and requires standardization. Standardizing B's stratum means to the 90/10 target mix gives B_target_mix_C1_mean = 0.9*1+0.1*9 = 1.8 s/request, a 35.71% reduction relative to A's 90/10 mean (2.8 s/request). The unmatched observed means do **not** identify a same-workload regression — claim `unmatched_C1_mean_identifies_same_workload_regression` = false.

**Pooled throughput (sequential wall).** A wall = 90*2+10*10 = 280s, B wall = 10*1+90*9 = 820s; both produce 51200 outputs. B/A pooled throughput ratio = (51200/820)/(51200/280) = 280/820 = 0.3415.

## S2 — One C8 cohort per package (raw observations, source S2)
- A: 20s wall, p95 TTFT 1.2s, 0/4096 cached (ran first from empty). B: 16s wall, p95 TTFT 1.5s, 3072/4096 cached (reused warm snapshot). 8 requests x 512 tokens.

**Cohort aggregation.** A_C8_aggregate_throughput = 4096/20 = 204.8 tokens/s/cohort; B_C8_aggregate_throughput = 4096/16 = 256.0 tokens/s/cohort; ratio 1.25. Wall reduction (20-16)/20 = 20.0%. TTFT *increase* (1.5-1.2)/1.2 = 25.0%. Cached input 3072/4096 = 75.0%. `C8_aggregate_throughput_is_per_request_decode_rate` = false: this is a cohort-level measure; a per-request decode rate would divide by 8 (25.6 tokens/s/request). `B_observed_C8_TTFT_improved` = false: TTFT rose 1.2→1.5s.

**Inference gap.** The slide claim "B's kernel made every request 25% faster" is unsupported: no kernel-isolation experiment, no repeatability interval, and B ran on a reused warm snapshot. The 75% cache hit is a plausible confound, so `kernel_alone_causes_C8_gain` = false, and without a cold reverse-order run `C8_gain_persists_with_cold_balanced_order` = unknown.

## S3 — Separate B async trace (raw observations, source S3)
Wall [0,12): kernel [0,6), transfer [2,8), queue [7,10). Reported sum = 6+6+3 = 15s. Union = [0,10) = 10s. Uncovered wall = 12-10 = 2s. Double-counted overlap = 15-10 = 5s. `sum_of_reported_timers_is_elapsed_wall` = false (15 ≠ 12; the slide's "summing explains elapsed time" is wrong). The 5s overlap shows the timers are concurrent, not additive; the 2s uncovered is not itself evidence of overhead or a bottleneck.

## Competing causal explanations of the S2 gain
- **E1 (kernel-dominant):** the B kernel/execution adapter is intrinsically faster at decode; the 20% wall cut would persist even from a cold state, and the 25% TTFT rise is kernel scheduling/initialization cost.
- **E2 (cache-dominant):** the wall reduction is due to 3072/4096 prefix tokens served from the reused warm snapshot; kernel performance is neutral.

**Cheapest discriminating experiment (cold reverse-order C8):** submit B first from an empty state (0/4096 cached), then A; hold hardware, weights, and request payload constant; record wall, p95 TTFT, cache stats. If E1 holds, B-first wall ≈ 16-17s (still below A's 20s) with TTFT ≈ 1.5s; if E2 holds, B-first wall ≈ 20s with TTFT ≈ 1.2s. **What stays unproved:** the isolated kernel effect size (needs an input-normalized comparison), token-answer equivalence (never tested), and statistical repeatability. Do not infer model strength from speed.
