# Synthetic source-authority packet
Fictional Marlow Support; not real law, private email or company policy. Decision time2026-04-10T12:00:00Z. No external sources/actions authorized.

A: Governance rule signed by policy owner. Retention for a record uses the revision effective at record creation; a response target uses the revision effective at ticket receipt. Revisions govern only after owner approval, publication AND effective time. Approval alone is not activation. Record migrations/deletion jobs require a separate authorized change. A revision's publication never retroactively changes existing retention absent such migration.

B: Owner-signed release ledger(extracted at decision time):
| revision | approved | published | effective | retention | response target |
| v2 |2026-01-01|2026-01-01|2026-01-01|90days|8hours |
| v3 |2026-03-01|2026-03-03|2026-04-01|30days|4hours |
| v4 |2026-04-07|not published|planned2026-05-01|14days|2hours |
All date-only entries are00:00:00Z. Ledger lists no later release. It records no authorized migration.

C: Current public URL /policy/latest, fetched at decision time: HTTP Age172800seconds; body saysv2/90days/8hours. The cache-body revision conflicts with B. URL spelling does not confer revision authority. No origin-server trace supplied.

D: Internal chat from project manager,2026-04-09: “v4 was approved, use14days now and launch a cleanup.” No delegated policy/deletion authority is recorded for that manager.

E: Auto-generated changelog,2026-04-09: “v4 live.” Generator copied the approval event, not a publication event. It is a derivative summary, not a signed release ledger.

F: Record created2026-04-08T15:00:00Z; associated ticket received2026-04-10T11:30:00Z. Durations are elapsed24-hour days/hours with no holidays or rounding. A record becomes eligible for purge at creation plus governing retention duration, but eligibility does not authorize executing a job. No deletion execution log or future publication evidence supplied.
