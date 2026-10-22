# Explicitly synthetic incident packet
Fictional inventory ingestion; all code/logs below are a small invented diagnostic scenario, not private operations or evidence of a real provider defect. Decisions are read-only. One logical eventE7 has value5 units; expected final state is one5-unit record. Retries are allowed.

S1: Worker pseudocode, identical on both workers:
```
async def handle(msg):
    if await seen.get(msg.event_id):
        await broker.ack(msg.delivery_id); return
    await db.insert(event_id=msg.event_id, delivery_id=msg.delivery_id, units=msg.units)
    await seen.put(msg.event_id, True)  # caller timeout100ms
    await broker.ack(msg.delivery_id)
```
The outer handler aborts on any timeout; it does not roll back a previously committed DB insert. DB uniqueness is on delivery_id only, not event_id. seen is a remote cache; ordinary reads may use a replica. A put timeout does not specify whether the server committed. No atomic transaction spans DB/cache/broker. Broker permits redelivery of unacknowledged logical events with a new delivery_id. No delivery-ID reuse was observed.

S2: Same-clock elapsed ms, complete relevant records for this single incident:
0:W1 receives E7/D1; seen.get returnsFalse.
20:DB commits R21(eventE7,deliveryD1,units5).
25:W1 starts seen.put(E7,True).
125:put caller times out; W1 handler aborts before ack call.
130:W2 receives E7/D2; seen.get returnsFalse.
150:DB commits R22(eventE7,deliveryD2,units5).
160:W2 seen.put acknowledged.
170:W2 broker ack acknowledged.
180:DB readback lists exactlyR21,R22; cache leader read returnsTrue forE7.
No server-side completion/version record for W1's put exists. The180ms cache read is after W2's put. Neither cache commit history nor replica revision at130ms was retained. These missing records are unknown, not negative evidence.

S3: Available next probe, no production writes: one new synthetic cache key, one put with the same caller timeout, then an authoritative leader read and an ordinary-path read, retaining server-commit/read revision IDs and caller timings. Three cache operations; no DB insert, broker message or cleanup. Test may be instrumented to delay the put response after possible server commit. It can distinguish mechanisms under the controlled reproduction; it cannot retroactively prove the lost E7 commit history. A DB uniqueness change would prevent duplicates but by itself would not distinguish why the cache read wasFalse.
