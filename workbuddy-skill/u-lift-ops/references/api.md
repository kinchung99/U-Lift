# U-Lift API reference (manager-facing)

Base URL: `ULIFT_API_URL` (default `http://localhost:8080`). Manager endpoints need no key.
Hardware/device endpoints need header `X-Device-Key: $ULIFT_DEVICE_KEY` (401 otherwise).

## Manager endpoints (used by the U-Lift Ops workflows)

| Method | Path | Returns / does |
|---|---|---|
| GET | `/api/lifts` | All lifts: `id, block, name, grade, status, drift_ratio, days_left, serves_oku, stopped, rider_rides_24h, open_p0, sensor_online`. Status order: `p0` > `sensor_offline` > `good/watch/act_now/out_of_service`. |
| GET | `/api/lifts/{id}/full` | Everything for one lift: trend, forecast, work orders, proofs, box heartbeat, baselines, latest ride, risk leaderboard, rider rides 24h. |
| GET | `/api/lifts/{id}/risk` | Mechanical leaderboard: `[{part, label, score, status(high/medium/low/no_data), detail}]` sorted high→low. Parts: `door_rollers_track, brake, door_locks, guide_shoes, levelling_drive`. |
| GET | `/api/decisions` | Lifts needing attention ranked by impact: grade, finding, likely_part, days_left, serves_oku, last_working_lift, impact_score, work_order. |
| GET | `/api/overview` | KPI counts by status + `downtime_monthly` (sample series). |
| GET | `/api/workorders?status=` | Work orders with lift + proof. Statuses: `draft, approved, fixed, verified, held`. |
| POST | `/api/workorders/{id}/approve` | Marks approved (`approved_by`), broadcasts `workorder` event, generates the 3-language notice. Body: `{"approved_by": "JMB"}`. |
| GET | `/api/workorders/{id}/proof` | Repair proof: `before_ratio, after_ratio, rides_checked, result(pending/verified/held)`. Verified < 1.15× normal; held ≥ 1.3×. |
| GET | `/api/notices?block=` | Notices with `body_en, body_ms, body_zh` (3 languages only). |
| GET | `/api/reports` | Resident reports incl. HELP requests: `lift_id, lang(en/ms/zh), text, created_at`. |
| GET | `/api/passport/{lift_code}` | Public Lift Passport bundle (grade, fix booked, verified last repair). |
| GET | `/api/lifts/{id}` (device) | Compact view for Pi screen / ESP32-S3: `status, grade (always latest), open_p0, sensor_online`. Needs `X-Device-Key`. |

## P0 emergency

| Method | Path | Notes |
|---|---|---|
| POST | `/api/alerts/p0` | Entrapment/SOS. `reason: test/stopped_between_floors/sos`; SOS from resident QR has `sos_type, phones_in_car, has_oku`. Broadcasts `p0` WS event instantly. |
| POST | `/api/alerts/p0/{id}/enroute` | Technician "I'm on my way" — broadcasts `p0_update`. |
| POST | `/api/alerts/p0/{id}/resolve` | Clears the P0 — broadcasts `p0_resolved`. |

## Demo controls (SIMULATED label applies)

`POST /api/demo/ride`, `/api/demo/rush`, `/api/demo/boxoffline`, `/api/demo/wear`, `/api/demo/fakefix` (`{"phase":1|2}`), `/api/demo/p0`, `/api/demo/reset`.

## WebSocket `/ws`

Events: `ride, grade, p0, p0_update, p0_resolved, box_offline, workorder, proof`. Subscribe by connecting; server pushes JSON envelopes `{type, data}`.
