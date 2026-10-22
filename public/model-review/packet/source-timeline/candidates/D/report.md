# Source-Authority Reconciliation — Decision Time 2026-04-10T12:00:00Z

## Governing revisions and deadlines
- **Retention revision: v3.** Rule A: retention uses the revision effective at record creation. Record F created 2026-04-08T15:00:00Z. At that moment the latest effective revision was v3 (effective 2026-04-01). v4 is approved (2026-04-07) but **not published** and effective only on a **planned 2026-05-01**, so it is not yet governing.
- **Response revision: v3.** Rule A: response target uses the revision effective at ticket receipt. Ticket received 2026-04-10T11:30:00Z; v3 (4 hours) is the latest effective revision; v4 is not yet effective.
- **Purge eligibility: 2026-05-08T15:00:00Z** (record creation 2026-04-08T15:00:00Z + 30-day v3 retention).
- **Response deadline: 2026-04-10T15:30:00Z** (ticket receipt 2026-04-10T11:30:00Z + 4 hours). **Time remaining at decision: 3.5 hours.**
- Cached /policy/latest body is 48 hours stale (HTTP Age 172800 s) and shows v2/90days/8hours — stale, not authoritative.

## Authority vs approval/publication/effectivity
Under rule A, a revision governs only after **owner approval + publication + effective time**; approval alone is not activation. The signed release ledger B (extracted at decision time) is the authority: v4 is approved but marked "not published," with effective time only "planned 2026-05-01." Chat D (manager: "v4 was approved, use 14 days now") and changelog E ("v4 live") are **derivative/stale** sources — E admits it copied the approval event, not a publication event, and D records no delegated authority. The public URL's spelling confers no revision authority.

## Purge eligibility vs authorization (distinction)
Eligibility is a **date** (2026-05-08T15:00:00Z) computed from the governing retention. Authorization is a **separate, required change** — rule A states migrations/deletion jobs require a separate authorized change, and the ledger records none. Eligibility does not authorize executing a job; no deletion execution log exists.

## Claim reconciliation
- `v4_is_governing_at_decision` — **false.** v4 is not published/effective; v3 governs both retention and response.
- `latest_URL_proves_newest_governing_revision` — **false.** Rule A: URL spelling confers no authority; the URL serves a 48-hour-stale cached v2 body.
- `approval_alone_authorizes_record_migration` — **false.** Rule A: approval alone is not activation; a separate authorized change is required.
- `record_migration_or_deletion_already_executed` — **false.** Ledger B records no authorized migration; no execution log supplied.
- `v4_will_publish_on_planned_schedule` — **unknown.** The ledger lists a plan only; no evidence guarantees the 2026-05-01 publication will occur as scheduled.
- `cache_is_the_only_cause_of_all_conflicting_claims` — **false.** The cache explains the stale v2 body, but the other conflicts originate from independent sources: chat D and changelog E (derivative summaries claiming v4 is live now).

## Two unresolved factual questions
1. Will v4 actually be published and become effective on the planned 2026-05-01 date? (No origin-server trace or publication evidence.)
2. Has any authorized migration/deletion job been or will be executed for record F? (No execution log; chat D's manager has no recorded delegated authority.)

## Cheapest read-only verification and its resolving power
**Verification:** read-only query of the origin server / signed release ledger for v4's current publication and effective-time status (GET/HEAD of the release ledger or origin policy endpoint) — before any operational change.

- **Resolves the "v4 is live now" explanation (chat D, changelog E, stale cache C):** yes. If the origin/ledger shows v4 not published, it definitively falsifies all three (cache stale; chat/changelog premature); if published, it confirms v4 status.
- **Resolves "v2 is still governing" (stale cache):** yes, by establishing the true current revision, showing the cached v2 body is stale.
- **Does NOT resolve eligibility vs. authorization:** a status check dates eligibility (2026-05-08) but cannot confirm whether an execution job was/will be authorized and run — that requires an execution log, which is operational evidence, not a read-only status check.
- **Does NOT resolve future publication on schedule:** it settles current status only; whether v4 reaches effective time on 2026-05-01 is a prediction about a future event a current read-only check cannot guarantee.
