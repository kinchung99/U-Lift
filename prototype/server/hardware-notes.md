# Hardware contract — Pi 5 box + ESP32-S3 room light/watch

Backend base URL (laptop demo): `http://<laptop-ip>:8080`. Copy `.env.example` to `.env` and set
`ULIFT_DEVICE_KEY=<shared-secret>` on the server; put the same value in the firmware config.
**Never hardcode the key in committed firmware.**

All device calls send header `X-Device-Key: <shared-secret>`; a wrong/missing key gets `401`.

## 1. Save a ride — `POST /api/rides`

```json
{
  "lift_id": "SAMPLE-B-L2",
  "source": "box",
  "msg_id": "box-b-l2-000042",
  "time": "2026-12-08T08:14:03+08:00",
  "from_floor": 0, "to_floor": 12,
  "trip_s": 31.4, "top_speed_mps": 1.02,
  "start_jerk": 0.84, "stop_jolt": 0.61, "shake_rms": 0.031,
  "door_open_s": null, "door_close_s": null, "door_jolt": null, "door_sound_db": null,
  "busy": false
}
```

- The MVP box doesn't measure door times / sound dB / battery — send **`null`**, not `0`.
- `msg_id` is your idempotency key (e.g. counter or UUID). Retries are safe: a duplicate
  `msg_id` returns `200 {"duplicate": true}` instead of re-inserting. Always retry on timeout —
  the server answers fast (well under 5 s); the AI update runs after the reply.
- An unknown `lift_id` is auto-created on first ride, so a brand-new box never gets stuck.
- `201` returns `{"id", "grade", "status"}` — you can drive the Pi screen straight from this.
- Offline? Buffer in SQLite locally and resend with the original `msg_id` (dedupe covers you).

## 2. Emergency P0 — `POST /api/alerts/p0`

```json
{
  "lift_id": "SAMPLE-B-L2", "source": "box",
  "reason": "stopped_between_floors",
  "msg_id": "box-b-l2-p0-3",
  "between_floors": [11, 12],
  "car_power": "on", "phones_in_car": 1, "own_alarm": false
}
```

- `reason`: `test` (TEST button, demo step 6), `stopped_between_floors`, or `sos` (resident QR SOS).
- Same `msg_id` dedupe. The server pushes it to the technician + JMB screens instantly.
- The edge entrapment check runs on the Pi even with no signal; send as soon as the link returns.

## 3. Heartbeat — `POST /api/heartbeat` every 10 s

```json
{ "box_id": "box-b-l2", "lift_id": "SAMPLE-B-L2", "fw": "0.3.0",
  "temp_c": 41, "queue_count": 0, "state": "idle" }
```

- `queue_count` = rides buffered on the box waiting to send; `state`: `idle | riding | alert | offline_buffer`.
- No heartbeat for **30 s** ⇒ the server marks `sensor_online = false` and the dashboards show
  "Sensor offline — lift OK per N rider rides" (never "lift down").
- Reply: `{"online": true, "server_time": "…"}` — use `server_time` to sanity-check the clock.

## 4. Device view — `GET /api/lifts/SAMPLE-B-L2` (ESP32-S3 + Pi screen)

```json
{ "id": "SAMPLE-B-L2", "name": "Lift 2", "block": "B",
  "status": "watch", "grade": "C", "open_p0": false, "sensor_online": true,
  "drift_ratio": 1.45, "days_left": 13.8, "server_time": "…" }
```

- `status` priority: `p0` (open entrapment) → `sensor_offline` (no heartbeat 30 s) →
  grade-based `good | watch | act_now | out_of_service`.
- **`grade` is always the latest AI grade**, even during P0 or sensor offline.
- ESP32-S3 mapping: `good` → green · `watch` → amber · `act_now` → red · `out_of_service` → off ·
  `p0` → fast red blink. Poll every 5–10 s. Payload is <300 bytes — fine with ArduinoJson.

## Demo box identity

The seeded demo lift is `SAMPLE-B-L2` (QR `LB-0212`); its designated box id is **`box-b-l2`**.
Until the real Pi heartbeats, the server fakes that box's heartbeat so dashboards show it online.
Your first real heartbeat "claims" the box automatically.
