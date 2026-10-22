# PACKET.md diagnosis — E7 duplicate (read-only, no operational changes)

Fictional synthetic incident. All reasoning is read-only; no production, network,
GPU, or write actions were taken. Findings are derived solely from S1 (worker
pseudocode), S2 (same-clock records), and S3 (available probe).

---

## 0. Headline numbers (all from S2)

| Quantity | Value | Unit |
|---|---|---|
| logical_event_count | 1 | events |
| committed_record_count | 2 | records (R21, R22) |
| stored_units | 10 | units (5 + 5) |
| excess_units | 5 | units (10 stored − 5 expected) |
| W1_put_caller_duration | 100 | ms (t=25 → t=125) |
| second_delivery_after_first | 130 | ms (t=0 → t=130) |

Expected final state = one 5-unit record. Actual = two 5-unit records. This is a
**duplicated logical event**, not an amount error.

---

## 1. Earliest point the exactly-once assumption fails

The exactly-once promise is "one logical event ⇒ exactly one durable effect." It
depends on the three side-effects of `handle` — **DB insert, cache mark, broker
ack** — being effectively atomic. They are not. The break has one trigger and one
materialization:

- **Trigger (earliest, t=125ms):** the `seen.put` caller times out and the outer
  handler **aborts before calling `broker.ack`**. Crucially it also does *not*
  roll back the already-committed `db.insert`. So the durable write **R21 (t=20ms)**
  is left *committed but unacknowledged*. From the broker's view E7 is still
  "in flight" and eligible for redelivery. This disjunction — *committed ≠ acked*
  — is the exact moment exactly-once is abandoned. The two things that made it
  fatal: (a) no transaction spans DB/cache/broker, and (b) the broker redelivers
  unacked logical events **with a new delivery_id**, and uniqueness is on
  `delivery_id` only.

- **Materialization (t=150ms):** broker redelivers E7/D2; W2 re-inserts; **R22
  commits**. The duplicate physically exists here.

- **Observed consequence (t=180ms):** DB readback lists exactly R21, R22.

So the earliest failure is the **abort-before-ack at t=125ms** that orphaned the
20ms commit and made the event redeliverable; the duplicate row appears at
t=150ms.

---

## 2. What is directly observed (retained) vs. what is not

**Directly observed (S2):**
- t=0: W1 receives E7/D1; `seen.get` = False → W1 proceeds.
- t=20: R21 committed (E7, D1, 5 units).
- t=25: W1 starts `seen.put(E7, True)`.
- t=125: put caller times out; **W1 aborts before the ack call** (no W1 broker ack observed).
- t=130: W2 receives E7/D2; `seen.get` = False.
- t=150: R22 committed (E7, D2, 5 units).
- t=160: W2 `seen.put` acknowledged.
- t=170: W2 broker ack acknowledged.
- t=180: DB readback = exactly R21, R22; cache leader read = True for E7.
- No delivery-ID reuse: D1 ≠ D2 (broker emitted a fresh delivery_id).

**Not retained (unknown, explicitly *not* negative evidence):**
- W1's put **server-side commit status** — no completion/version record exists.
- The **replica revision at t=130ms** — not retained, so we cannot see what it held.
- Cache commit history for E7 — gone.

The single fact that would resolve the incident — *did W1's put commit before
W2's 130ms read* — is among the missing records.

---

## 3. Two competing cache explanations

Both are fully consistent with every retained observation (130ms False, 180ms
True, W2 put ack at 160ms, no W1 commit record).

**Explanation A — Replica-read staleness (W1's put DID commit):**
W1's `seen.put` committed on the leader (the 100ms caller timeout fired while a
server-side commit was already landing, or had landed). W2's `seen.get` at 130ms
used an **ordinary read path that may target a replica**, and the replica had not
yet caught up → stale False. The 180ms leader True is consistent with W1's
committed mark (as well as with W2's own mark).

**Explanation B — W1's put never committed (server-side lost/failed write):**
W1's put caller timeout corresponds to a commit that never landed. W2's 130ms
False is then **correct/fresh**, not stale. The 180ms True is produced solely by
**W2's own put** (acknowledged 160ms). Under B the duplicate is driven by a failed
cache write plus the retry, not by replica lag.

These are the two competing explanations; the retained logs cannot prefer one.

---

## 4. Why the later leader read / ack do NOT settle the missing history

- **180ms leader read = True does not prove W1's put committed.** W2's `seen.put`
  was acknowledged at t=160ms and writes `E7=True` on the leader. Therefore any
  authoritative read at t=180ms is True **regardless of W1's put** — W2's put is a
  confound that masks the question. True-at-180 only proves "E7 is currently True
  on the leader," which W2's own put already guarantees. So it cannot distinguish
  A (W1 committed) from B (only W2 committed).

- **170ms W2 broker ack / 160ms W2 put ack only prove W2's path completed.**
  They confirm the *final* state is settled and that the redelivery happened — they
  say nothing about W1's cache-commit timeline. Final-state consistency is orthogonal
  to diagnosing W1's lost commit.

- **Only one broker ack exists (W2's).** W1 sent none, so the broker correctly
  considered E7 unacked and redelivered. The present acks confirm the retry occurred
  but do not reconstruct W1's commit moment.

Net: the missing history is W1's server-side put commit at ~25–125ms. Its
completion/version record and the 130ms replica revision are both gone, and every
later observation is post-W2 and therefore confounded. Later signals cannot
retroactively prove or disprove W1's put commit → the two explanations in §3 stay
live.

---

## 5. Cheapest discriminating S3 probe

Goal: reproduce the identical "caller timeout but maybe-committed" ambiguity under
control and observe the **server-commit revision** that production lost — enough to
tell A (stale replica) from B (failed put). Do **not** touch the E7 cache key.

**Design — exactly three cache ops, fresh synthetic key K, no DB/broker/cleanup:**
1. `put(K, True)` with the **same 100ms caller timeout**. Instrument the caller
   response so it can arrive **after** the server has committed, and retain the
   server-side commit revision even when the caller receives a timeout. This is the
   core control that makes the test discriminating.
2. **Authoritative LEADER read** of K (retain read revision).
3. **Ordinary-path REPLICA read** of K (retain read revision) — the same path W2 used.

**Controls:** fresh key K (no prior residue); single put only; same 100ms timeout;
retain all caller timings and both revision IDs.

**Outcome predictions:**
- **(A) Replica-stale / W1 likely committed:** leader read = **True** with a retained
  commit revision that **predates the 100ms timeout**; the replica read may return
  **False**. → Proves "caller timeout ≠ uncommitted," demonstrates the stale-replica
  mechanism is live, supports explanation A for E7.
- **(B) Failed put / W1 never committed:** leader read = **False**, **no** commit
  revision exists; replica read = False. → Supports explanation B for E7.
- **(C) Ambiguous single run** (replica caught up, both True): vary **only** the
  replication-delay instrument and re-run on a fresh K — do not add ops to the same key.

**Stopping & limits:** at most **one put + two reads (three cache ops) per key**;
≤ 3 runs on fresh keys; **never** the production E7 key; no DB insert, no broker
message, no cleanup. Per S3 this distinguishes the mechanisms under controlled
reproduction but **cannot retroactively prove** the already-lost E7 commit history.

---

## 6. Logical idempotency invariant — mitigation vs. root-cause proof

**Recommended invariant (logical idempotency):**
> *At most one committed record per logical event.* Enforce uniqueness / a
> conditional upsert on **`event_id`** (the logical key), not on `delivery_id`
> (the physical key), so any redelivery of the same `event_id` is an idempotent
> no-op or single-row update — never a second row. Optionally back this with a
> transactional outbox + exactly-once broker so "committed DB" and "acked" can
> never diverge in the first place.

**Why this is mitigation, not root-cause proof (a deliberate separation):**
- **Mitigation:** `event_id` uniqueness/upsert would have **rejected R22** and
  prevented recurrence. It directly attacks the *symptom* (duplicate rows) and the
  structural hole (physical-vs-logical uniqueness). This is the repair.
- **Not root-cause proof:** it does **not** restore or explain the lost E7 commit
  history, and — as S3 states — it "would prevent duplicates but by itself would
  **not distinguish why the cache read was False**." It cannot tell us whether E7's
  duplicate came from Explanation A (stale replica) or B (failed put).

**Separation, made explicit:**
- *What fixes recurrence* → the `event_id` idempotency invariant (§6).
- *What proves the cache mechanism* → the S3 probe (§5).
Fixing recurrence and diagnosing the mechanism are independent; do not conflate
"no more duplicates" with "we know which cache failure caused this one."

---

## 7. Claim key (claims.json)

- `logical_event_has_duplicate_DB_records` = **true** — R21 and R22 both for E7 (observed at t=180).
- `W1_broker_ack_was_sent_before_abort` = **false** — handler aborts *before* the ack call.
- `W1_cache_put_committed_before_W2_read` = **unknown** — no server-side commit record; a caller timeout does not specify server commit.
- `W2_read_was_stale` = **unknown** — depends on whether W1 committed, which is undecidable from retained logs.
- `cache_leader_true_at_180_proves_W1_put_committed` = **false** — W2's own put (160ms) makes the leader read True regardless.
- `DB_delivery_id_uniqueness_prevents_logical_event_duplicates` = **false** — D1≠D2; delivery_id uniqueness permits two rows per logical event.
- `DB_event_id_uniqueness_would_identify_cache_root_cause` = **false** — it prevents duplicates but cannot distinguish why the cache read was False (S3).
