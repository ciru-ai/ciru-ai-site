# Incident Diagnosis: E7 Duplicate Record (Synthetic Packet)

No operational changes were made; analysis is read-only.

## Earliest point the exactly-once assumption fails

At **t = 125ms**: W1's `seen.put` caller times out and the outer handler aborts **before** the `broker.ack(D1)` call. This leaves D1 unacked, so the broker treats E7 as undelivered and permits redelivery with a new delivery_id (D2). The DB insert R21 was already committed at t=20ms and is not rolled back. From this point the system no longer guarantees one side effect per logical event: any subsequent processing of D2 persists a second record.

## What is directly observed

- t=130: W2 receives E7/D2; `seen.get` returns **False** (cache has no visible record for E7).
- t=150: DB commits R22(E7, D2, 5 units).
- t=180: DB readback lists **exactly** R21 and R22 — two records for one logical event; cache leader read returns **True** for E7.

These four facts are the complete observable record for this incident.

## Two competing cache explanations for the False at t=130

- **A (no commit):** W1's put never committed to the server (the timeout indicates the server discarded it). The t=130 read of False was correct; the duplicate is purely a DB/broker redelivery issue.
- **B (stale replica read):** W1's put did commit to the cache leader before t=130, but W2's ordinary read used a replica that had not yet replicated, returning stale False. W2 then processed D2 anyway and committed R22 (its own acknowledged put at t=160 reconciles the leader state).

The packet explicitly states: "Neither cache commit history nor replica revision at 130ms was retained. These missing records are unknown, not negative evidence." Either explanation is consistent with every observed datum; they are not distinguished by the incident log.

## Why the later leader read ack do not settle the missing history

The **t=180 cache leader True** does not prove W1's put committed, because W2's own `seen.put` was acknowledged at t=160 and sets the same key to True — the 180ms read is consistent with W2's write alone. The **t=170 broker ack** only confirms D2 was acknowledged by W2; it carries no information about whether D1 would have been acked (the handler aborted before that call). No observation after t=130 identifies which write produced the leader value, and no leader read-ack pair settles the missing history.

## Cheapest discriminating S3 probe

The packet's S3 option is already the minimal read-only reproduction: one new synthetic cache key, one put with the same caller timeout, then a leader read and an ordinary-path read, retaining commit/read revision IDs and caller timings.

- **Controls:** fresh key (no pre-existing data); identical 100ms caller timeout; only cache operations (no DB insert, no broker message, no cleanup); instrument the put response to delay after a possible server commit so the boundary between "committed then timed out" and "not committed" is reproducible.
- **Outcome prediction:** if the leader read's revision ID differs from (is newer than) the ordinary-path read's revision ID, replica lag exists — supporting explanation B (stale read at t=130 caused W2 to re-process D2). If both reads return identical revisions and no commit evidence appears before the timeout, explanation A holds (W1's put never committed).
- **Stopping:** a single probe iteration is sufficient to discriminate; stop when revision IDs agree or disagree unambiguously. No further iterations are needed unless the timing boundary is indeterminate.
- **Limits:** this probe cannot retroactively prove the lost E7 commit history (the t=25–130 window is gone), and it only reproduces mechanisms under controlled conditions — it cannot reproduce the exact clock drift or replica state of the incident.

## Logical idempotency invariant (recommended)

**Invariant:** "Every logical event_id must be recorded in the DB exactly once; a second insert for the same event_id is rejected (event_id uniqueness)." This makes processing idempotent: no retry can ever create a duplicate record regardless of cache state or redelivery.

- **Mitigation vs. root-cause proof:** enforcing event_id uniqueness prevents future duplicates (mitigation), but by itself it would not distinguish why W2's read was False at t=130 — the packet states explicitly that "a DB uniqueness change... by itself would not distinguish why the cache read was False." Root-cause proof requires the cache revision IDs from a controlled reproduction, not the DB schema.

## Summary of claimed facts

| Claim | Verdict | Basis |
|---|---|---|
| E7 has duplicate DB records (R21 + R22) | **true** | t=180 readback lists exactly both |
| W1 broker ack was sent before abort | **false** | abort at 125ms precedes any ack call |
| W1 cache put committed before W2 read | **unknown** | no commit history or replica revision retained |
| W2 read was stale | **unknown** | depends on whether W1's put committed |
| Leader True at 180 proves W1 put committed | **false** | W2's acknowledged put at 160 suffices |
| DB delivery_id uniqueness prevents duplicates | **false** | uniqueness is on delivery_id only; both exist |
| DB event_id uniqueness would identify cache root cause | **false** | prevention only, not causal identification |
