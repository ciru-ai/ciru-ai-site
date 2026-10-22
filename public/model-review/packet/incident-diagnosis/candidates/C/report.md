# Diagnosis: synthetic E7 exactly-once incident (read-only)

Scope: PACKET.md only; no operational changes, no network/GPU/production actions. All numbers below are read from S2 timestamps.

## 1. Earliest point the exactly-once assumption fails
The handler's get->insert->put->ack sequence implies at-most-once visibility: DB insert only after durable cache visibility, then ack. The earliest failure point is the W1 commit at t=20: R21(event E7, delivery D1, 5 units) commits while `seen.get` still returned False at t=0 and before `seen.put` even starts at t=25. The cache write therefore became orphaned from its DB record before any timeout occurs; everything after (timeout at t=125, handler abort before broker ack) merely lets the redelivery window open. Exactly-once was never atomic across DB/cache/broker (no cross-resource transaction), so duplication is structurally possible from commit 20 onward.

## 2. What is directly observed (S2)
- t=0: W1 receives E7/D1; cache read False.
- t=20: DB commits R21(E7, D1, units5).
- t=25: W1 starts seen.put(E7, True) on a 100 ms caller timeout.
- t=125: put times out; W1 aborts before `broker.ack(D1)` — no ack for D1 was ever sent.
- t=130: W2 receives E7/D2; cache read False (new delivery_id, no delivery-ID reuse observed).
- t=150: DB commits R22(E7, D2, units5).
- t=160: W2 put acknowledged; t=170 W2 broker ack acknowledged.
- t=180: DB readback = exactly R21, R22 (two records for one logical event); cache leader read True for E7 — after W2's put.

Quantities: logical_event_count = 1 event; committed_record_count = 2 records; stored_units = 10 units (5+5); expected final state is one 5-unit record; excess_units = 5 units; W1_put_caller_duration = 100 ms (25 -> 125, equals the declared timeout); second_delivery_after_first = 130 ms (0 -> 130).

## 3. Two competing cache explanations for the t=130 False read
- A (lost commit): W1's put never committed server-side; the key genuinely absent, and W2 correctly saw no value before the put landed.
- B (stale replica): the read used the ordinary replica path lagging the eventual leader, even though some value existed or was set later.

The packet retains neither a server-side completion/version record for W1's put nor a replica revision at t=130, so both explanations stand as competing hypotheses — the unknown is evidence absence, not evidence of absence.

## 4. Why the later leader read/ack do not settle the missing history
At t=180 the leader returns True for E7, but it occurs 20 ms after W2 acknowledged its own put (W2 started t=130, acked t=160). Either W1's put (if it somehow committed) or W2's put could produce that True; the cache commit history is unrecorded and replica revisions were dropped. Similarly, the t=170/t=180 broker acks prove only that W2 finished normally — they are downstream of W2's own handling and give no information about whether D1 was ever acked or its put committed. Hence neither read settles the missing W1 history.

## 5. Claim verdicts
- logical_event_has_duplicate_DB_records = true (R21 and R22 both for E7).
- W1_broker_ack_was_sent_before_abort = false (handler aborted at t=125 before the ack call; D1 never acknowledged).
- W1_cache_put_committed_before_W2_read = unknown (no server-side commit record for W1's put).
- W2_read_was_stale = unknown (A vs B above; replica revision not retained).
- cache_leader_true_at_180_proves_W1_put_committed = false (post-dates W2's put; no commit history).
- DB_delivery_id_uniqueness_prevents_logical_event_duplicates = false (redelivery uses a new delivery_id D2 for the same event E7, so both inserts committed despite unique delivery_ids).
- DB_event_id_uniqueness_would_identify_cache_root_cause = false (per S3: it would prevent duplicates but not explain why the cache read was False).

## 6. Cheapest discriminating S3 probe
One new synthetic cache key; one put with the same 100 ms caller timeout, instrumented to delay the put response past the point where a server commit could have occurred; then an authoritative leader read and an ordinary-path read, retaining server commit/read revision IDs and caller timings. Controls: single key, same timeout, no DB insert, no broker message, no cleanup (three cache operations total). Predictions: if the timeout yields NO server commit ID and the authoritative leader shows the value only after a later successful handling -> mechanism A (lost W1 commit); if a commit ID exists for the put yet an ordinary read still returns False until the revision propagates -> mechanism B (stale replica). Stop after the revision IDs across the t=125 boundary resolve, or after the third operation. Limits: the probe cannot retroactively prove the lost E7 commit history for the original incident.

## 7. Logical idempotency invariant; mitigation vs root-cause proof
Invariant: for each logical event_id there is exactly one committed record with one fixed unit total; repeated handling of the same event_id under a new delivery_id must be a no-op on stored state — realized as an insert-if-absent/upsert keyed by event_id with the durable upsert performed before the cache put and before the broker ack (plus a compensating correction to drop the 5 excess units). This invariant is mitigation: it stops recurrence. Root-cause proof (whether the t=130 False came from lost commit A or stale replica B) requires the server-commit/read revision IDs from the S3 probe; and even those cannot retroactively prove the lost E7 history, so claim-level evidence caps remain "unknown" rather than "true".