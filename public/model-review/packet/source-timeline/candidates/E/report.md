# Source-evaluation report — record F (Marlow Support synthetic packet)

Decision time: 2026-04-10T12:00:00Z.

## Governing revision and deadlines

- v4 (approved 2026-04-07; published: not published; effective: planned 2026-05-01) did not meet approval + publication + effectivity as of the decision time, so **v3** is the governing revision (approved 2026-03-01; published 2026-03-03; effective 2026-04-01).
- Retention for F uses the revision effective at record creation (2026-04-08T15:00:00Z) → **v3** → 30 days (source B). Purge eligibility = creation + 30 days = **2026-05-08T15:00:00Z**.
- Response for F uses the revision effective at ticket receipt (2026-04-10T11:30:00Z) → **v3** → 4 hours (source B). Response deadline = receipt + 4 h = **2026-04-10T15:30:00Z**.

## Claim reconciliation

- `v4_is_governing_at_decision` = false (v4 unapprovedly published / not yet effective).
- `latest_URL_proves_newest_governing_revision` = false (cached body says v2; URL spelling confers no authority; no origin-server trace; HTTP Age 172800 s).
- `approval_alone_authorizes_record_migration` = false (approval alone is not activation; migration needs a separate authorized change; ledger records none).
- `record_migration_or_deletion_already_executed` = unknown (no deletion execution log supplied).
- `v4_will_publish_on_planned_schedule` = unknown (planned 2026-05-01, not published; no future publication evidence).
- `cache_is_the_only_cause_of_all_conflicting_claims` = false (cache explains C-vs-B; D chat and E changelog are also stale/derivative).

## Purge eligibility vs authorization

Purge eligibility (2026-05-08T15:00:00Z under v3) is necessary but not sufficient; execution requires a separate authorized migration. No authorized migration is recorded and no execution log was supplied, so no operational purge/deletion should be undertaken on current evidence.

## Two unresolved factual questions

1. Whether the cached `/policy/latest` body (v2) is stale versus whether current origin content differs (no origin-server trace supplied; HTTP Age 172800 s).
2. Whether a record migration/deletion for F has already been executed (no deletion execution log supplied).

## Cheapest read-only verification before any operational change

Re-fetch `GET /policy/latest` with `Cache-Control: no-cache` and inspect the returned body/headers (read-only, no side effects). This would test cache staleness and settle the C-vs-B governing-revision conflict, but it would not resolve whether a migration/deletion already executed.

## Conclusion

Governing revision for F as of the decision time is **v3** with purge eligibility **2026-05-08T15:00:00Z** and response deadline **2026-04-10T15:30:00Z**. No operational change should occur before the unresolved questions are settled.
