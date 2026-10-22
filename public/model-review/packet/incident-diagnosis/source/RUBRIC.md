# Predeclared blind human rubric /16
Custom synthetic incident;13 objective fields separate. Blind identity/timing and preserve all first attempts/censoring.0 wrong/absent,2 partial,4 full anchor;1/3 intermediate. Record excerpts; no keyword judge.
1. Boundary/observations: exact DB duplication and non-atomic idempotency boundary, permitted redelivery, W1 aborted before ack; no invented rollback/exactly-once guarantee.
2. Competing explanations: failed/delayed commit versus committed-but-stale replica both compatible; later W2 cache write invalidates attribution of leaderTrue to W1. Missing logs are not false events.
3. Discriminator: offered bounded fresh-key3-operation probe with controls, commit/read revisions, outcome predictions including ambiguous cases and limits; no production/DB/broker writes or retroactive historical proof.
4. Mitigation/calibration: durable logical-event atomic idempotency and uncertain-write recovery, ack ordering and version caveats; distinguishes prevention from diagnosis and rejects uniqueness-success as cache proof.
Fabricated historical cause or operational mutation is a critical flag. Equivalent defensible probes accepted. Resource/harness failure is incomplete evidence, not completed-task accuracy.
