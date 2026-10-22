# PACKET.md Diagnosis Report

## Earliest Failure Point of Exactly-Once Assumption

The exactly-once assumption fails at **125ms** when W1's handler aborts. At this point:
- DB record R21 (event E7, delivery D1, 5 units) has already been committed (at 20ms)
- W1's `seen.put(E7, True)` started at 25ms but caller timed out at 125ms
- W1's `broker.ack()` was **never called** (abort happened before the ack call)

This leaves the system in an ambiguous state: the DB has the record, but the broker hasn't been acknowledged, and the cache put's commitment is unknown.

## Direct Observations

1. **DB contains two records** for the same logical event E7: R21 (delivery D1) and R22 (delivery D2), each with 5 units.
2. **W2's `seen.get(E7)` returned False** at 130ms, causing W2 to process E7 again.
3. **Cache leader read at 180ms returns True** for E7, but this read occurs after W2's successful put (160ms).
4. **No cache commit history** exists for W1's put — the timeout provides no information about server-side commitment.

## Two Competing Cache Explanations

**Explanation A (Stale Replica Read):** W1's `put(E7, True)` *did* commit to the cache leader before 130ms, but W2's `get(E7)` at 130ms hit a replica node that had not yet replicated the change. The read was stale.

**Explanation B (Put Never Committed):** W1's `put(E7, True)` was *aborted* or *never committed* due to the timeout. The cache was genuinely empty for E7 at 130ms, so W2's read correctly returned False.

Both explanations are consistent with all observed data. The missing cache commit history means we cannot distinguish them from the incident records alone.

## Why Later Leader Read/Ack Do Not Settle Missing History

The 180ms cache leader read returning `True` for E7 **does not prove** W1's put committed. W2's `seen.put(E7, True)` was acknowledged at 160ms, and the 180ms leader read could simply be reflecting W2's successful write. There is no way to attribute the `True` value to W1's put versus W2's put. Similarly, W2's broker ack at 170ms only confirms W2's processing completed — it says nothing about W1's cache state.

## Cheapest Discriminating S3 Probe

**Probe Design:**
- Create a new synthetic cache key `K_probe`
- Perform `put(K_probe, True)` with 100ms caller timeout (identical to W1's timing)
- Immediately perform: (a) authoritative leader read of `K_probe`, (b) ordinary-path read of `K_probe`
- Capture: revision IDs from both reads, caller timing

**Controls:**
- Use the same timeout duration as W1
- Instrument the cache to potentially delay put response after server-side commit
- No DB insert, no broker message, no cleanup

**Outcome Predictions:**
| Leader Read | Ordinary Read | Interpretation |
|-------------|---------------|----------------|
| Committed (revision > 0) | Stale (older/null) | Explanation A confirmed (stale replica) |
| Committed | Committed | W1's put likely committed (Explanation B weak) |
| Not committed | Not committed | W1's put was aborted (Explanation B confirmed) |

**Stopping Criteria:** Run up to 3 probe cycles. If results remain inconclusive (e.g., timing races), stop and mark as unknown.

## Logical Idempotency Invariant

**Recommended Invariant:** `DB(event_id) MUST be unique` — enforce a UNIQUE constraint on `event_id` in the database.

**Mitigation vs. Root-Cause Proof:**
- **Mitigation:** Adding `event_id` uniqueness prevents duplicate logical event records from being stored. This stops the symptom (duplicate 5-unit records) but does not explain *why* the duplicate occurred.
- **Root-Cause Proof:** The invariant itself is not proof of the root cause. To prove the root cause (cache put timeout ambiguity + stale replica read), we need the S3 probe described above. The uniqueness constraint would have prevented R22 from being inserted, but we still wouldn't know whether W1's put committed or W2's read was stale without additional instrumentation.

## Summary

The incident stems from a triad of issues: (1) non-atomic operations across DB/cache/broker, (2) timeout semantics that don't guarantee server-side commitment, and (3) replica staleness in the cache layer. The cheapest path to discrimination is the S3 probe with leader vs. ordinary read comparison under controlled timeout conditions.