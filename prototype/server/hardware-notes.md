# Hardware contract — Pi 5 box + ESP32-S3 room light/watch

The box side is built: `edge/ulift_box.py` (Pi 5) and `firmware/esp32s3_status` (ESP32-S3). How the two
sides fit, and the Pi set-up: [docs/hardware-integration.md](../../docs/hardware-integration.md) and
[edge/README.md](../../edge/README.md).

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
- **REAL or SIMULATED:** send `"simulated": true` for made-up rides (the box also sends `"label": "SIMULATED"`,
  which the server accepts too). Real sensor rides are `simulated: false`.
- **Own normal:** real rides are compared only with a normal learned from real rides (the first 20 of them);
  until then they are stored and shown ("Learning this box's own normal: n of 20") but not graded. Simulated
  rides keep using the simulated normal, so a real box never gets graded against made-up numbers.
- `time` may carry any offset (the Pi sends `+08:00`); the server stores it in UTC.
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
{ "box_id": "box-b-l2", "lift_id": "SAMPLE-B-L2", "fw": "0.1.0",
  "temp_c": 41, "queue_count": 0, "state": "idle", "power": null, "battery_pct": null }
```

- `queue_count` = rides buffered on the box waiting to send; `state`: `idle | riding | alert` from the box
  (the server sets `offline_buffer` itself when the box goes silent).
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
- ESP32-S3 mapping (as built in `firmware/esp32s3_status`): `good` → green · `watch` → amber ·
  `act_now` → red · `out_of_service` → dim white · `sensor_offline` → slow blue blink · `p0` → fast red blink.
  It polls every 2 s and sends the device key (this endpoint asks for it). Payload is <300 bytes.

## Kiosk page — `GET /kiosk/`

A read-only lift-performance board for the Pi's 5-inch touch screen (800×480, scales to any screen). Options:
`?lift=` (focus, default `SAMPLE-B-L2`), `?box=` (the lift whose Pi box is shown), `?rotate=20`.
An open P0 takes the focus. The Pi opens it full screen from `kiosk_url` in `edge/config.toml`.

## Demo box identity

The seeded demo lift is `SAMPLE-B-L2` (QR `LB-0212`); its designated box id is **`box-b-l2`**.
Until the real Pi heartbeats, the server fakes that box's heartbeat so dashboards show it online.
Your first real heartbeat "claims" the box automatically.
