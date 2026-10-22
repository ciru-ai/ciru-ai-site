# PACKET.md Synthetic Incident — Diagnostic Report (read-only analysis)

## Scope
Analysis of the fictional inventory-ingestion packet only. No operational changes were performed.

## Directly observed (S2 timeline)
- One logical event E7, units=5; expected final state: one 5-unit record.
- t=0: W1 receives E7/D1; `seen.get` -> False.
- t=20: DB commits R21(eventE7, deliveryD1, units5).
- t=25: W1 starts `seen.put(E7, True)`; caller timeout 100 ms.
- t=125: put caller times out; W1 handler aborts before the ack call.
- t=130: W2 receives E7/D2; `seen.get` -> False.
- t=150: DB commits R22(eventE7, deliveryD2, units5).
- t=160: W2 `seen.put` acked; t=170: W2 broker ack acked; t=180: leader cache read returns True for E7.
- t=180: DB readback lists exactly R21 and R22 -> duplicate logical-event records.

## Earliest point the exactly-once assumption fails
The assumption that a put timeout means "not committed / safe to redeliver" fails at W1's `seen.put` (t=25 start, timeout at t=125). The handler aborts before the ack, and no atomic transaction spans DB/cache/broker, so the logical event is redelivered.

## Two competing cache explanations
1. W1's put committed server-side before the caller timed out; W2's read at t=130 returned False via a stale/lagging read path; W2 then committed R22 -> duplicate.
2. W1's put did not commit server-side; W2's read at t=130 was fresh and correctly False; W2 legitimately committed R22 as a new delivery -> duplicate.

## Why the later leader read/ack do not settle the missing history
The leader read True at t=180 is after W2's put committed (~t=160) and the broker ack at t=170 was for W2's delivery D2. Neither provides evidence about W1's put server-side commit; the missing commit history is unknown, not negative evidence.

## Cheapest discriminating S3 probe
- Probe: one new synthetic cache key, one put with the same 100 ms caller timeout, optionally delaying the put response after a possible server commit; then authoritative leader read + ordinary-path read, retaining server-commit/read revision IDs and caller timings; no DB insert/broker/cleanup.
- Controls: same 100 ms caller timeout and put semantics; response delayed after possible commit to separate caller timeout from commit outcome.
- Outcome predictions: if the put committed before caller timeout -> server commit record appears despite timeout; a later False read would implicate the read path. If it did not commit -> no commit record, abort is clean, False read was fresh.
- Stopping: stop after the single put + leader read + ordinary read.
- Limits: mechanism-level discrimination only; cannot retroactively prove the lost E7 commit history.

## Idempotency invariant vs root cause
Recommend logical idempotency keyed on event_id (DB unique on event_id; idempotent cache get/put keyed by event_id / read-after-write). This is a mitigation that prevents duplicate logical commits and enforces one-record final state; it is not proof of the cache root cause.
