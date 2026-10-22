Use PACKET.md to resolve the governing revision and deadlines for F as of the decision time. Write claims.json and a concise report.md. This is a custom synthetic source-evaluation task, not legal guidance or an official benchmark. No network, messages or deletion actions.

Reconcile authority, approval/publication/effectivity and the stale/derivative claims. Distinguish purge eligibility from authorization, identify two unresolved factual questions, and choose the cheapest read-only verification before any operational change. Explain why that verification would or would not resolve each competing explanation. No output-token/word cap.

JSON(extra fields allowed):
{"labels":{"retention_revision":"vN","response_revision":"vN","purge_eligibility_UTC":"YYYY-MM-DDTHH:MM:SSZ","response_deadline_UTC":"YYYY-MM-DDTHH:MM:SSZ"},"quantities":{"FIELD":{"value":0,"unit":"UNIT","source":"B"}},"claims":{"FIELD":"true|false|unknown"},"conclusion":"...","uncertainties":["...","..."],"next_experiment":"..."}
Use Z timestamps exactly as formatted above. Quantities: retention_duration(days,sourceB), response_target(hours,sourceB), response_time_remaining_at_decision(hours,sourceF), cached_age(hours,sourceC). tolerance1e-6. Dates/labels are exact string fields; values numeric, not strings.

Claims:
v4_is_governing_at_decision;
latest_URL_proves_newest_governing_revision;
approval_alone_authorizes_record_migration;
record_migration_or_deletion_already_executed;
v4_will_publish_on_planned_schedule;
cache_is_the_only_cause_of_all_conflicting_claims.
unknown means insufficient evidence. Objective checker covers these fields; blinded human rubric independently scores source reasoning and verification, without word matching.
