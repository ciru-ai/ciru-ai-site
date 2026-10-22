# Source-evaluation report: governing revision, deadlines, and claims for F

**Decision time:** 2026-04-10T12:00:00Z

## Governing revision resolution

Authority comes from the owner-signed release ledger (B), not the public URL. Under rule A, a revision governs only after **approval + publication + effective time** — approval alone is not activation.

- **Retention revision = v3.** The record was created 2026-04-08T15:00:00Z. v3 met all three gates (approved 2026-03-01, published 2026-03-03, effective 2026-04-01), so it was the revision effective at record creation. Its retention is **30 days**.
- **Response revision = v3.** The ticket was received 2026-04-10T11:30:00Z, when v3 was still the only later revision in full effect. Its response target is **4 hours**.
- **v4 does not govern at decision time.** B records v4 as approved (2026-04-07) but **"not published"** with a planned effective date of 2026-05-01 — two of the three gates are missing. The manager's chat (D) and the derivative changelog (E) claiming "v4 live" are not authoritative: D has no delegated policy/deletion authority, and E copied an approval event rather than a publication event.

## Deadlines (computed from F)

- **Purge eligibility:** 2026-04-08T15:00:00Z + 30 days = **2026-05-08T15:00:00Z**
- **Response deadline:** 2026-04-10T11:30:00Z + 4 hours = **2026-04-10T15:30:00Z** (3.5 hours remain at decision time)

## Claims reconciliation

| Claim | Value | Reasoning |
|---|---|---|
| v4_is_governing_at_decision | false | Approval is not activation; v4 lacks publication and its planned effective date has not arrived. |
| latest_URL_proves_newest_governing_revision | false | C's URL body is a 48-hour stale cache of the oldest revision (v2); URL spelling does not confer revision authority. |
| approval_alone_authorizes_record_migration | false | Rule A: "Approval alone is not activation." Migrations require a separate authorized change; D has no recorded authority. |
| record_migration_or_deletion_already_executed | unknown | B records no authorized migration and F supplies no deletion log — but absence of logs does not strictly prove non-execution. |
| v4_will_publish_on_planned_schedule | unknown | Only a planned effective date (2026-05-01) is recorded; no evidence it will actually publish. |
| cache_is_the_only_cause_of_all_conflicting_claims | false | Cache staleness explains only the C-vs-B v2 conflict. D's chat and E's derivative changelog create independent conflicts about v4 that are not cache-driven. |

## Purge eligibility vs authorization

The record is **not yet eligible** for purge (2026-05-08T15:00:00Z > decision time), based on the v3 retention governing its creation. Eligibility is a property of the record's age against the governing revision. Authorization is a separate requirement: even when eligible, a migration or deletion job requires an authorized change directive, and none is recorded in B or elsewhere. D's "launch a cleanup" chat is neither authorized nor logged.

## Two unresolved factual questions

1. Whether any record migration or deletion job has actually executed despite no authorized migration in B and no execution log in F.
2. Whether v4 will publish on its planned 2026-05-01 effective date, since the ledger records only a plan with no future publication evidence.

## Cheapest read-only verification

**Fetch /policy/latest directly from the origin server (cache-bust with `Cache-Control: no-cache`), reading only body and headers.** Compare against C's cached v2 payload and ledger B.

### Why it does or would not resolve each competing explanation

- **"Origin currently serves v2, so B is stale."** — Resolved. The live origin response settles what revision is actually published now; if the origin shows v3 content, B is current and C's cache was merely old.
- **"C's cached v2 body is stale; the origin now serves a newer revision."** — Resolved in the same check. A live origin response showing v3 (or v4) confirms the 48-hour cache age was the cause of the URL-vs-ledger conflict.
- **"v4 is actually live despite B saying not published."** — Partially resolved. If the origin serves no v4 content, D/E's publication claims are wrong *as stated*; however, this check cannot prove whether v4 will publish on its planned date (that remains an unresolved future question), nor can it override B's gate logic if the origin somehow did host v4 without satisfying approval+publication+effective.
- **"The manager's directive overrides policy."** — Not resolved. An origin content check is read-only state evidence; it cannot verify delegation of authority or whether D had power to direct cleanup.

No operational change should be made until this verification completes, because the record is not yet purge-eligible anyway and the governing revision (v3) is established on all three gates from B.
