Diagnose PACKET.md without executing operational changes. Write claims.json plus a concise report.md. Custom synthetic incident challenge, not an official benchmark or real-service finding. No network/GPU/production actions. Explain the earliest point the exactly-once assumption fails, what is directly observed, two competing cache explanations, and why the later leader read/ack do not settle the missing history. Choose one cheapest discriminating S3 probe with explicit controls, outcome predictions, stopping and limits. Separately recommend a logical idempotency invariant; distinguish mitigation from root-cause proof. No output-token/word cap.

JSON(extra keys allowed):
{"quantities":{"FIELD":{"value":0,"unit":"UNIT","source":"S2"}},"claims":{"FIELD":"true|false|unknown"},"conclusion":"...","causes":["...","..."],"next_experiment":"...","mitigation":"..."}
Required quantities(all sourceS2, numeric tolerance1e-6): logical_event_count(events), committed_record_count(records), stored_units(units), excess_units(units), W1_put_caller_duration(ms), second_delivery_after_first(ms). Required claims:
logical_event_has_duplicate_DB_records;
W1_broker_ack_was_sent_before_abort;
W1_cache_put_committed_before_W2_read;
W2_read_was_stale;
cache_leader_true_at_180_proves_W1_put_committed;
DB_delivery_id_uniqueness_prevents_logical_event_duplicates;
DB_event_id_uniqueness_would_identify_cache_root_cause.
unknown means insufficient evidence. Objective checks cover numbers/units/source and claims only; human reasoning/experiment is reviewed separately without keyword matching.
