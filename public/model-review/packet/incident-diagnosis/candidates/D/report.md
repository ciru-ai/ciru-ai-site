# Incident Diagnosis — Synthetic E7/D1–D2 Duplicate Record

## Quantities (all from S2)
| Field | Value | Unit |
|---|---|---|
| logical_event_count | 1 | events |
| committed_record_count | 2 | records |
| stored_units | 10 | units |
| excess_units | 5 | units |
| W1_put_caller_duration | 100 | ms |
| second_delivery_after_first | 130 | ms |

## Earliest point the exactly-once assumption fails
The assumption "one logical event → exactly one DB record" breaks at the **W1 put timeout and handler abort at 125 ms**. At 25 ms W1 started `seen.put(E7,True)` with a 100 ms caller timeout; it timed out at 125 ms with no server-side completion/version record, and the handler aborted before `broker.ack`. The DB insert R21 (committed at 20 ms) was never rolled back, and D1 was never acked — so the event was left in an inconsistent state: committed DB record, unconfirmed cache put, unacked delivery. The duplicate itself materialized at 130 ms when W2 received the redelivery D2, but the protocol could no longer guarantee exactly-once from the 125 ms abort.

## Directly observed
- R21 (E7, D1, 5 units) and R22 (E7, D2, 5 units) both committed → 2 records, 10 units stored; expected 5 units → 5 excess.
- W1's put caller timed out at 125 ms (started 25 ms, 100 ms timeout); W1 never sent a broker ack.
- W2 received E7/D2 at 130 ms, `seen.get` returned False, committed R22 at 150 ms, put acknowledged at 160 ms, broker ack at 170 ms.
- At 180 ms: DB readback lists exactly R21, R22; cache leader read returns True for E7.
- No server-side completion/version record for W1's put; neither cache commit history nor the replica revision at 130 ms was retained.

## Two competing cache explanations for W2's False read at 130 ms
1. **W1's put had not committed by 130 ms.** The put was still in flight (or dropped) when the caller timed out, so the read genuinely found no entry. W2's False was correct, not stale.
2. **W1's put had already committed, but W2 hit a stale replica.** Ordinary reads may use a replica; if W1's put committed before 130 ms, the replica had not yet applied it, so the read returned a stale False.

Both are consistent with every observation because the commit history and the 130 ms replica revision were not retained.

## Why the later leader read / ack do not settle the missing history
The 180 ms leader read returning True is fully explained by **W2's acknowledged put at 160 ms** — it cannot distinguish whether W1's put also committed. The 170 ms broker ack is W2's ack for D2 and touches neither the cache nor W1's state. There is no retained server-side completion record for W1's put and no replica revision at 130 ms, so the 180 ms read cannot retroactively prove or disprove W1's put commit.

## Cheapest discriminating S3 probe
**Probe:** one new synthetic cache key, one put with the same 100 ms caller timeout, then an authoritative leader read and an ordinary-path (replica) read; retain server-commit and read revision IDs and caller timings. Three cache operations only; no DB insert, broker message, or cleanup. Instrument the put to delay its response after the possible server commit.

**Controls:** fresh synthetic key (no collision with E7), identical 100 ms caller timeout, capture leader revision ID and replica read revision ID, log exact put start/end and read timestamps.

**Outcome predictions:**
- Leader read returns **False** after the timeout → W1's put never committed; W2's 130 ms read was correct (explanation 1).
- Leader read returns **True** after the timeout → W1's put committed despite the caller timeout (explanation 2a).
- Ordinary-path read returns a revision older than the leader read → replica staleness confirmed (explanation 2b).

**Stopping:** terminate after the three operations once revision IDs and timings are captured; no production writes.

**Limits:** distinguishes the mechanisms under controlled reproduction but **cannot retroactively prove the lost E7 commit history**; it does not settle what actually happened at 130 ms for E7.

## Recommended logical idempotency invariant
"For each logical event_id, at most one DB record is committed, and the broker ack is delivered only after both the DB insert and the cache put are durably confirmed; the handler must never abort leaving a committed record with an unacked delivery." Concretely: unique constraint on `event_id` plus durable `seen.put` before `broker.ack` (and leader reads for the idempotency check).

## Mitigation vs root-cause proof
- **Mitigation (prevents recurrence):** add `event_id` uniqueness, make the cache put durable before ack, use leader reads for the guard. This stops E7-style duplicates but does not identify why the 130 ms read was False.
- **Root-cause proof (unattainable from retained evidence):** requires the server-side commit/version record for W1's put and the replica revision at 130 ms — both missing. The S3 probe can separate the two cache explanations going forward but cannot prove what happened to E7's put history. Mitigation is therefore justified without a proven root cause.
