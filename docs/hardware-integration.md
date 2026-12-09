# Pi 5 and ESP32-S3: how the hardware plugs into the AI and website

[← Back to README](../README.md) · Parts and wiring: [hardware.md](hardware.md) · Server contract: [hardware-notes.md](../prototype/server/hardware-notes.md) · Pi set-up: [edge/README.md](../edge/README.md) · AI rules: [ai-and-5g.md](ai-and-5g.md)

**Where things stand (Wed 9 Dec)**

| Part | Owner | Status |
|---|---|---|
| Server: API, AI and dashboards in [`prototype/`](../prototype/) | Chan | **Built.** It keeps the box contract: his contract check passes 29 of 29 with all checks on |
| Pi box program in [`edge/`](../edge/README.md) | Khaled | **Built and tested with Chan's server on a laptop.** The real-sensor code was run with stand-in sensor drivers |
| ESP32-S3 sketch in [`firmware/`](../firmware/README.md) | Khaled | **Written and type-checked.** Not yet compiled for the ESP32 |
| Kiosk: the Pi's screen shows the website's lift performance (SIMULATED) | Khaled | **Built and tested on a laptop** ([how](../edge/README.md#kiosk-demo-the-pis-screen-shows-the-website-with-simulated-data)) |
| The real Pi, sensors and lift | Khaled | **Next:** follow the [Day 1 checklist](../edge/README.md#day-1-with-the-real-pi) |

**Read this first**

- **The Pi box is a sensor that speaks JSON.** It sends three messages to the server and reads one. That is the whole connection.
- **Nobody needs the other person's code.** Khaled never opens the website code, and Chan never logs in to the Pi. They meet only at the four messages.
- **A real box is never graded against made-up numbers.** The server learns its normal from its own first 20 real rides ([§4](#4-the-server-side-chans-prototype)).

| Section | For |
|---|---|
| [1. The picture](#1-the-picture) · [2. Who does what](#2-who-does-what) · [3. Plan to Thursday](#3-plan-to-thursday) | Both |
| [4. The server side](#4-the-server-side-chans-prototype) · [5. What the website shows](#5-what-the-website-shows) · [6. The contract](#6-the-contract-in-detail) · [7. Test without hardware](#7-test-without-hardware) | Chan |
| [8. The Pi 5 box](#8-for-khaled-the-pi-5-box) · [9. The ESP32-S3](#9-for-khaled-the-esp32-s3) · [10. Network](#10-network-the-honest-version) · [11. Demo](#11-make-the-demo-real-and-measure-it) · [12. Gotchas](#12-gotchas) | Khaled |

---

## 1. The picture

<img src="../assets/pi-integration.svg" alt="Diagram. Left, Khaled's side in the lift: the Pi 5 U-Lift Box and the ESP32-S3 light or watch. Middle, the contract of four messages: 1 POST /api/rides after every ride, 2 POST /api/alerts/p0 for a possible entrapment, 3 POST /api/heartbeat every 10 s, 4 GET /api/lifts/{id} returning status and grade to the Pi screen and the ESP32. Right, Chan's side in the cloud: API and database, AI, website." width="100%">

## 2. Who does what

| Part | Owner | Its job | Not its job |
|---|---|---|---|
| **Pi 5 box** | Khaled | Feels every ride (motion and air pressure) and turns it into one small summary. Spots "stuck between floors" by itself. Keeps rides when there is no signal. Shows a status screen | Learning, grades, forecasts, history. It never touches the lift's controls |
| **ESP32-S3 light or watch** | Khaled | Shows the lift's status in the room and buzzes on a P0 | Sending data: it only reads |
| **Server: API + database** | Chan | Receives the box's messages, saves them, and answers "what is this lift's status?" | — |
| **AI** | Chan | Learns each lift's normal and turns rides into a ratio, a grade, a likely part and days left | Running on the Pi |
| **Dashboards** | Chan | Show the box's heartbeat, its rides tagged REAL or SIMULATED, the grade, the trend and P0 alerts | — |

**Agree on these values, and nothing else:**

| Value | Demo value | Chan sets it in | Khaled puts it in |
|---|---|---|---|
| Server address | `http://<laptop-ip>:8080`, or the Lighthouse address | where `npm start` runs ([DEPLOY.md](../prototype/DEPLOY.md)) | `api_base` in `edge/config.toml`, and `API_BASE` in the ESP32's `secrets.h` |
| Device key | a long random string, e.g. `openssl rand -hex 24` | `ULIFT_DEVICE_KEY` in `prototype/.env` | `/etc/ulift.env` on the Pi (`setup_pi.sh` asks for it), and `DEVICE_KEY` in `secrets.h` |
| Lift and box | `SAMPLE-B-L2` and `box-b-l2` | already in the seeded demo data | the defaults in `edge/config.toml`, and `LIFT_ID` in `secrets.h` |

Send the key in a direct message, never in the group chat or in git.

**Provenance:** `edge/` (except Chan's `fake_box.py` and `contract_check.py`) and `firmware/` were written with Claude (Anthropic), not CodeBuddy. The 9 Dec changes to `prototype/` listed in [§4](#4-the-server-side-chans-prototype) were made with Claude too. Changes you make later with CodeBuddy can count as CodeBuddy evidence ([app-and-dashboard.md §8](app-and-dashboard.md#8-ai-tool-evidence-required-for-submission)).

## 3. Plan to Thursday

Each checkpoint has a test, so nobody waits on the other. If the hardware is late, the demo still runs: Chan's demo bar has a SIMULATED button for every step.

| When | Khaled: Pi + ESP32 | Chan: server + slides | Checkpoint: done when |
|---|---|---|---|
| **Wed 9 Dec, morning** | Pi Day 1, steps 1–5: wire, `setup_pi.sh`, `sensor_check.py`, bench test | Deploy the server where the demo will run, and send Khaled the address and the key | **C1:** from the Pi, `contract_check.py --url <server> --key <key>` shows **0 failed** |
| **Wed, afternoon** | Steps 6–8: box to the server over the hotspot. Flash the ESP32 | Check the dashboards with the real box online | **C2:** a REAL ride appears under Lift Hardware → B2, and TEST turns the website, the Pi screen and the ESP32 red |
| **Wed, evening** | Ride the real lift. Time the demo steps ([§11](#11-make-the-demo-real-and-measure-it)). Record the backup video | Run the demo bar end to end | **C3:** demo steps 1–6 run end to end, with the timings written down |
| **Thu 10 Dec, by 12:00** | Battery charged; display cable and hotspot checked | Submit | — |

Already done on 9 Dec: the wear replay takes the demo lift from ▲ Watch to ● Act now, with days left and a drafted work order (Chan's tests). The box and the server also work together on a laptop ([edge/README.md](../edge/README.md#what-was-tested-and-what-wasnt)).

## 4. The server side (Chan's prototype)

Chan's server in [`prototype/`](../prototype/) implements everything the box needs. Its own description of the contract is [prototype/server/hardware-notes.md](../prototype/server/hardware-notes.md).

| What the box needs | How the server does it |
|---|---|
| Save rides and P0 alerts | `POST /api/rides`, `POST /api/alerts/p0`. Answer `201` within milliseconds; the AI runs after the reply |
| Safe retries | A repeated `msg_id` gets `200 {"duplicate": true}` and is not saved twice |
| Know the box is alive | `POST /api/heartbeat` every 10 s. After 30 s of silence the box is "sensor offline" |
| Status for the Pi screen and the ESP32 | `GET /api/lifts/{id}`: `status` is `p0`, then `sensor_offline`, then from the grade (`good`, `watch`, `act_now`, `out_of_service`). `grade` is always sent |
| Unknown lifts | A new `lift_id` is created on its first ride or heartbeat |
| Keys | Every box call needs `X-Device-Key`, including the status read. A wrong key gets `401` |
| REAL or SIMULATED | Stored per ride from `simulated` (or the box's `label`), and shown as a tag on every ride |

**Changes made on 9 Dec while connecting the box** (in `prototype/`, with tests):

- **A real box gets its own normal.** The demo lift has 30 days of simulated history. Before this change, real rides were compared with that simulated normal. In a test, 24 healthy real-scale rides moved the lift from grade C to D, which would raise a false "act now" and draft a work order.
  - Now each origin is compared with its own normal: real rides with real rides, simulated with simulated.
  - Until a box has 20 real rides, the dashboard shows its readings and "Learning this box's own normal: n of 20".
- **One clock.** Ride times are stored in UTC. The Pi sends local time (`+08:00`), which used to start a separate "day" in the trend.
- **The label is understood.** `label: "SIMULATED"` is stored as simulated. The fake box and the contract check now tag their rides as simulated too.
- **Status pill under the health gauge.** It said "✓ Good" for a grade C lift; it now follows the grade.
- **Live link.** The pages never opened their WebSocket, so they showed "5G · Offline" and only refreshed by polling. It now connects ("5G · Live").
- **Chart bands.** The trend chart's bands now follow the grades: normal below 1.3×, watch from 1.3× to 2.0×, fix now from 2.0×. Before, "fix now" started at 1.3×.
- **Kiosk page.** `/kiosk/` shows lift performance for the Pi's 5-inch touch screen (800×480).
- **Tests.** Chan's AI tests: 38 passed (30 before, plus 8 for these changes). Smoke tests: 38 passed. Contract check: 29 passed.

## 5. What the website shows

<img src="../assets/screens/dashboard-lift-hardware.png" alt="Chan's dashboard, Lift Hardware view for Block B Lift 2: a health gauge at grade C with 1.38 times drift and a Watch pill, about 13 days to fix-now; a Pi Box Heartbeat card showing Online, last heard 3 s ago, queue 0 rides, firmware Pi 5 0.3.0, temperature 41 °C, power mains; and the latest ride fingerprint, tagged SIMULATED, with bars for start jerk, stop jolt, shake, door jolt (not measured on this box) and top speed against 1.0 times normal." width="100%">

*Chan's dashboard (`prototype/`, JMB Ops → Lift Hardware), running locally on 9 Dec with its seeded demo data. Everything on it is SIMULATED, including the heartbeat, which is the server's stand-in for the box until the real one connects.*

| Card | What the box adds |
|---|---|
| **Health gauge** | The AI's grade and drift for the lift, from rides compared with the lift's own normal |
| **Pi Box Heartbeat** | Online or ✕ Sensor offline, last heard, queue, firmware, Pi temperature. Power and battery show "—" on the MVP box |
| **Latest ride fingerprint** | The newest ride against the lift's normal, tagged REAL or SIMULATED. For a new real box: "Learning this box's own normal: n of 20" |
| **Live Rides (Pi vs QR)** | Box rides next to rider-phone rides |
| **P0 Rescue** (technician page) | The P0 at once, with the floors it stopped between |

**The kiosk page** (`/kiosk/`) puts lift performance on one screen for the Pi's 5-inch touch screen. It shows every lift's grade, the lift in focus with its trend, the Pi box's heartbeat, the latest rides tagged REAL or SIM, and a P0 banner. How to run it: [edge/README.md → Kiosk demo](../edge/README.md#kiosk-demo-the-pis-screen-shows-the-website-with-simulated-data).

**The demo moment:** when Khaled rides the lift, a new ride tagged REAL appears for B2, and the demo bar's step 1 confirms "Ride received · REAL". That is "the ride fingerprint on the dashboard" in demo step 1. A real box shows its readings and its learning count; the grade story is the SIMULATED history.

## 6. The contract in detail

Every request is JSON with the header `X-Device-Key: <key>`. Times are ISO 8601 with an offset; the server stores them in UTC.

| Method and path | Sent by | Body | Server answers |
|---|---|---|---|
| `POST /api/rides` | Pi box (and later the rider app) | One ride, as below | `201 {"id", "grade", "status"}`; `200 {"duplicate": true}` for a repeated `msg_id`; `400`/`422` for bad data |
| `POST /api/alerts/p0` | Pi box | `lift_id`, `source`, `msg_id`, `reason` (`test` or `stopped_between_floors`), `between_floors` | `201 {"id"}`, or `200` for a repeat. Pushed to the dashboards at once |
| `POST /api/heartbeat` | Pi box, every 10 s | `box_id`, `lift_id`, `fw`, `temp_c`, `queue_count`, `state` (`idle`, `riding` or `alert`) | `200 {"online": true, "server_time"}`. **No heartbeat for 30 s = "sensor offline"** |
| `GET /api/lifts/{id}` | Pi screen, ESP32 | — | `status`, `grade`, `open_p0`, `sensor_online`, `drift_ratio`, `days_left`; `404` for an unknown lift |

**Real examples.** These are exactly what the box sent in a replay run on 9 Dec, so they are SIMULATED and go to the test lift.

One ride (463 bytes):

```json
{
  "lift_id": "TEST-REPLAY-L1", "source": "box", "time": "2026-12-09T04:40:35+08:00",
  "from_floor": 0, "to_floor": 3, "trip_s": 10.0, "top_speed_mps": 1.05,
  "start_jerk": 1.89, "stop_jolt": 0.87, "shake_rms": 0.095,
  "door_open_s": null, "door_close_s": null, "door_jolt": 0.09, "door_sound_db": null, "busy": false,
  "msg_id": "063d86aa-0f5b-4f6a-b0e2-292c37f16bab", "box_id": "replay-box", "label": "SIMULATED", "simulated": true,
  "box": {"power": "unknown", "battery_pct": null, "temp_c": null, "fw": "0.1.0"}
}
```

A P0 from the stuck scenario (358 bytes):

```json
{
  "lift_id": "TEST-REPLAY-L1", "source": "box", "time": "2026-12-09T04:40:40+08:00",
  "reason": "stopped_between_floors", "between_floors": [4, 5], "detail": {"height_m": 13.58, "between": [4, 5]},
  "msg_id": "ae4382c7-ecdd-4c9a-802a-b6e06d5aad62", "box_id": "replay-box", "label": "SIMULATED", "simulated": true,
  "box": {"power": "unknown", "battery_pct": null, "temp_c": null, "fw": "0.1.0"}
}
```

A heartbeat:

```json
{"lift_id": "TEST-REPLAY-L1", "box_id": "replay-box", "time": "2026-12-09T04:40:41+08:00", "queue_count": 0,
 "state": "alert", "fw": "0.1.0", "temp_c": null, "power": null, "battery_pct": null, "label": "SIMULATED"}
```

Chan's server answering `GET /api/lifts/SAMPLE-B-L2` (seeded demo data):

```json
{"id": "SAMPLE-B-L2", "name": "Lift 2", "block": "B", "status": "watch", "grade": "C", "open_p0": false,
 "sensor_online": true, "drift_ratio": 1.4355633322710137, "days_left": 11.7, "server_time": "2026-12-08T20:40:45.473Z"}
```

**Rules:**

- **Units:** speed in m/s, `start_jerk` in m/s³, and `stop_jolt`, `shake_rms` and `door_jolt` in m/s². Each lift is compared with *its own* normal, so only consistency matters.
- **Missing values:** `null` means "not measured in this MVP" (door times, door sound, battery). Never turn `null` into 0.
- **Duplicates:** after a dropped connection the Pi may send the same ride twice. The server ignores a repeated `msg_id`.

## 7. Test without hardware

```bash
cd prototype && npm ci && npm start                  # the real server, port 8080 (Node 22); or: python3 edge/mock_api.py
python3 edge/ulift_box.py --source replay --speed 10 # a made-up lift → TEST-REPLAY-L1; screen: http://127.0.0.1:8081/

python3 edge/fake_box.py --url http://localhost:8080 --key <key> --mode wear
python3 edge/contract_check.py --url http://localhost:8080 --key <key> --mode wear --p0-test
```

- With a key on the server, start the box with `ULIFT_DEVICE_KEY=<key>` in front.
- `--offline-check` (contract check) takes over the demo box's heartbeat. Restart the server afterwards, or keep the real box running.
- More options: [edge/README.md](../edge/README.md#run-it-without-the-pi-any-laptop).

## 8. For Khaled: the Pi 5 box

The step-by-step set-up, the checks and the fixes are in **[edge/README.md → Day 1 with the real Pi](../edge/README.md#day-1-with-the-real-pi)**. In short:

1. Wire the sensors.
2. `bash edge/setup_pi.sh`, then reboot.
3. `~/ulift/bin/python edge/sensor_check.py`.
4. Test the bench on its own.
5. Connect to the server.
6. Let it start at boot, with the screen full screen.

<img src="../assets/screens/pi-box-screen.png" alt="Box screen: SIMULATED tag, lift status Good with grade A, box online with queue 0 at floor 5, last ride floor 1 to 5 in 12.9 s, and buttons TEST entrapment alert, Fake door fault (simulated) and Clear local alert" width="49%"> <img src="../assets/screens/pi-box-screen-test-alert.png" alt="The same screen after pressing TEST: a red banner reads P0 TEST alert, 13:10:16, sent, and the status pill shows P0 alert" width="49%">

*The box screen at 800×480, captured from a replay run against the mock API on 8 Dec, so everything on it is SIMULATED. It now runs on port 8081; the server uses 8080.*

**What the box does**

| Situation | What happens |
|---|---|
| Pressure changes steadily | A ride has started |
| Pressure steady again | The ride ended. After `door_window_s` (6 s) of door jolts, the summary is saved and sent |
| No signal | Rides and P0 alerts wait in `edge/ulift_queue.db`. They go out in order when the link returns, P0 first |
| Stopped more than 0.8 m from a floor level for 60 s | P0 `stopped_between_floors`, with the two floors |
| TEST: button held 3 s, or the screen button | P0 `test` |
| TEST: short press, or the screen button | One door-fault ride, always labelled SIMULATED |

**Known limits of this MVP:**

- **Doors and sound:** it does not measure door open or close time or door sound (`null`). The motion sensor alone can't tell whether the doors are shut, so the entrapment rule uses "stopped between floors for 60 s" plus TEST.
- **Power cuts:** "mains power lost during a ride" needs the UPS HAT from the pilot list, so it is not in the MVP.
- **Floor drift:** floor numbers come from air pressure, which drifts with the weather. The box re-anchors when it is close to a floor level; restart it at a known floor before a demo.
- **Thresholds are first guesses.** Tune them on the real box in `config.toml`. A lift moves at about 1 m/s; climbing stairs is slower, so for a stairs test try `ride_start_hpa_s = 0.02`.

## 9. For Khaled: the ESP32-S3

See [firmware/README.md](../firmware/README.md):

1. Copy `secrets.example.h` to `secrets.h` and fill in the hotspot, `API_BASE`, `LIFT_ID` and `DEVICE_KEY`.
2. Flash it with the Arduino IDE. **Back up the board's current firmware first** if it has anything you want to keep.

On a watch, the first version shows the status in Serial Monitor only. Its screen and vibration need code for that exact watch model. A plain ESP32-S3 dev board shows the colour on its RGB LED with no extra code.

## 10. Network: the honest version
- **The 5G link is the phone's.** Every device joins the **U Mobile 5G phone's hotspot over Wi-Fi**. Only the phone's own connection is cellular.
- **Record the radio type** the phone shows (5G or 4G) at the moment you test, or write "unknown".
- **ESP32-S3 Wi-Fi is 2.4 GHz only.** Turn on the hotspot's 2.4 GHz or "maximise compatibility" setting. The Pi 5 can use 2.4 or 5 GHz.
- **Separate network for the ESP32.** If the hotspot phone rides up in the lift with the box, give the ESP32 in the room its own network: venue Wi-Fi or a second phone.
- **Laptop as the server:** the laptop must be on the same hotspot, and its firewall must allow port 8080.
- **Slices are a design only.** A phone hotspot has no network slice or priority. The demo shows the slice as a design, labelled SIMULATED ([ai-and-5g.md](ai-and-5g.md#4-honest-limits)).

## 11. Make the demo real, and measure it

| Demo step | Real with | Measure, then quote |
|---|---|---|
| 1. Ride the lift | Pi box + phone hotspot | Seconds from the car stopping to the ride on the dashboard. The box first waits `door_window_s` (6 s) to catch door jolts, so the script's "about 2 s" can't happen with the default. Lower it for the demo, or change the script line |
| 3. Unplug the box | Missing heartbeats | Seconds until "sensor offline" (server rule: 30 s, checked every 10 s). "Lift OK per N rider rides" is SIMULATED unless the rider app is built |
| 6. TEST | Pi button or screen + ESP32 light | Seconds from the press to the technician's phone and to the ESP32 light. "Hold the box still between floors" takes `entrapment_s` (60 s); if you shorten it on stage, say so |

Write the timings, the date and the radio type in a log, and quote only those numbers on slides. Until then, the "under 2 s" in the demo script is a target, not a result.

## 12. Gotchas
- **Ports:** the server uses 8080; the box screen uses 8081.
- **Test rides:** use `lift_id = "TEST-BENCH-L1"` and `box_id = "bench-box"` for desk and stairs tests. A replay always goes to `TEST-REPLAY-L1`. Otherwise test rides become the demo lift's real normal.
- **Before the demo:** press reset in the demo bar. It clears test data and re-seeds the demo lifts.
- **Power:** the Pi 5 wants a 5 V / 5 A supply. If the supply can't give 5 A (most power banks can't), the Pi limits its USB ports to 600 mA in total. Run the whole box, screen included, on battery for 30 minutes before the demo. Keep its active cooler on.
- **Sensor voltage:** sensors run on **3.3 V**, never 5 V.
- **Official 7-inch display on a Pi 5:** the Pi 5 has the smaller 22-pin display connector, and the original 7-inch display ships with a 15-pin cable. Get the Pi 5 display cable (22-pin to 15-pin). Power the display from the Pi's 5 V and GND pins, as its guide shows.
- **Safety:**
  - The box only listens. It never connects to the lift's controller, safety circuit or alarm.
  - Only the licensed lift contractor goes on a car roof. For the demo, hold the box in the car.
- **Never commit:** the key, `prototype/.env`, `edge/config.toml`, `firmware/esp32s3_status/secrets.h` or any `.db` file (all git-ignored).

## 13. Later (pilot)
- **ESP32-S3 as the per-lift sensor:** with its own motion sensor and barometer, the ESP32-S3 could become the cheap sensor in each car, with the Pi as the building's gateway that collects from several lifts. It would send the same JSON, so the server does not change.
- **Microphone:** the USB microphone in hardware.md can fill `door_sound_db` once the loudness code is added.
