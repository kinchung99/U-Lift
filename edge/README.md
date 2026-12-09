# edge/: the U-Lift Box on the Raspberry Pi 5

The Pi 5 program for the U-Lift Box, plus the tools to set up the real Pi and to test without it. It sends each ride, P0 alerts and a heartbeat to the U-Lift server in [`prototype/`](../prototype/). The server's side of the contract is in [prototype/server/hardware-notes.md](../prototype/server/hardware-notes.md); how both sides fit is in [docs/hardware-integration.md](../docs/hardware-integration.md).

| File | What it is |
|---|---|
| `ulift_box.py` | **The box.** It reads the sensors, detects rides, raises P0, queues and sends, and serves the screen page |
| `setup_pi.sh` | **One-time Pi setup**: packages, I2C, Python environment, settings, device key, boot service, full-screen page |
| `sensor_check.py` | **First hardware check.** It tests the I2C bus, both sensors, the LED and the button, and says what to fix |
| `screen_kiosk.sh` | Opens `kiosk_url` from `config.toml` full screen when the Pi starts (set up by `setup_pi.sh`): the box's own page, or the website's kiosk |
| `config.example.toml` | Settings. `setup_pi.sh` copies it to `config.toml`, which git ignores |
| `requirements.txt` | Sensor libraries for the Pi |
| `mock_api.py` | A stand-in server for testing the Pi with no laptop (Python only, answers like the real one) |
| `fake_box.py`, `contract_check.py` | Chan's tools for the server: a pretend box, and a check that the server keeps the contract |

## Day 1 with the real Pi

**You need:**

- A Pi 5 with its 27 W (5 V / 5 A) supply and active cooler.
- A microSD card with **Raspberry Pi OS (64-bit)**, flashed with Raspberry Pi Imager. In the Imager settings, set the username, the phone hotspot's Wi-Fi and SSH.
- An MPU-6050, a BMP390 (or BMP280), an LED with a 330 Ω resistor, a push button and jumper wires.
- For a DSI touch screen (ours is a 5-inch, 800×480 screen): a Pi 5 display cable, 22-pin on the Pi side.

| Step | Do this on the Pi | You should see |
|---|---|---|
| 1. Wire | Follow [docs/hardware.md §3](../docs/hardware.md#3-wiring-demo). Sensors on **3.3 V** (pin 1), never 5 V | — |
| 2. Get the code | `git clone https://github.com/kinchung99/U-Lift.git ~/U-Lift`<br>Until the pull request is merged, add `-b hardware/pi5-esp32-integration` | A `~/U-Lift` folder |
| 3. Set up | `cd ~/U-Lift && bash edge/setup_pi.sh`, then `sudo reboot` | "Done. Reboot now" |
| 4. Check the hardware | `~/ulift/bin/python edge/sensor_check.py` | Every line `PASS`: \|a\| about 9.8 m/s², pressure about 1000 hPa, noise under 50 cm. Each `FAIL` says what to fix |
| 5. Test on your own | Terminal 1: `python3 edge/mock_api.py`<br>Terminal 2: `~/ulift/bin/python edge/ulift_box.py --source i2c --api http://127.0.0.1:8080 --lift TEST-BENCH-L1 --box bench-box`<br>Carry the box up a flight of stairs | The screen page `http://127.0.0.1:8081/` shows the ride. For stairs, set `ride_start_hpa_s = 0.02` |
| 6. Connect to Chan's server | On the laptop: `cd prototype && npm ci && cp .env.example .env`, put the key in `.env`, then `npm run start:local` (port 8080; needs Node 22). Plain `npm start` ignores `.env`, and then the server checks no key<br>On the Pi: put the laptop's address in `api_base` in `edge/config.toml`, then `python3 edge/contract_check.py --url http://<laptop-ip>:8080 --key <key>` | `0 failed`: the Pi reaches the server over the hotspot |
| 7. Run the box | `sudo systemctl start ulift-box` (it reads the key from `/etc/ulift.env`). Logs: `journalctl -u ulift-box -f`<br>By hand instead: `ULIFT_DEVICE_KEY=<key> ~/ulift/bin/python edge/ulift_box.py --source i2c` | On `http://<laptop-ip>:8080/manager/` → Lift Hardware → B2: the box is **Online**, and each ride appears tagged **REAL** |
| 8. Start by itself | `bash edge/setup_pi.sh` again: say yes to "start at every boot" and to the full-screen screen | After a reboot, the box runs and its page opens full screen |

**A real box learns its own normal.** The server compares a real box only with its own first 20 real rides. Until then, the dashboard shows the readings and "Learning this box's own normal: n of 20" instead of a grade. So for tests use `TEST-BENCH-L1`, as in step 5, and keep the demo lift `SAMPLE-B-L2` for the real lift.

## Kiosk demo: the Pi's screen shows the website, with SIMULATED data

The Pi runs a made-up lift that sends SIMULATED rides to the website, and its screen shows the website's lift-performance board in full screen.

<img src="../assets/screens/kiosk-800x480.png" alt="The kiosk page at 800×480: header with SIMULATED DATA and Live; a grid of 13 lifts with grades (B2 grade C, D1 grade D, F1 stopped, the Pi lift grade A); Block B Lift 2 in focus with a Watch pill, grade C, 1.49 times drift, about 12 days to fix-now and its drift trend; the Pi box card showing Online, heard 2 s ago; the latest ride from the Pi lift tagged SIM; and a strip of the last rides, all tagged SIM." width="100%">

*The kiosk page (`/kiosk/` on the server) at 800×480, captured on 9 Dec with the server's seeded demo data and a replay box. Everything on it is SIMULATED.*

1. **Laptop:** start the server with its key (`cd prototype && npm run start:local`, after putting the key in `.env`). Check that `http://localhost:8080/kiosk/` opens in a browser.
2. **Pi:** in `edge/config.toml`, set:
   ```toml
   api_base  = "http://<laptop-ip>:8080"
   source    = "replay"
   kiosk_url = "http://<laptop-ip>:8080/kiosk/?lift=SAMPLE-B-L2&box=TEST-REPLAY-L1"
   ```
3. **Make it start by itself:** run `bash edge/setup_pi.sh` and say yes to "start at every boot" and "open a page full screen", then `sudo reboot`. Over ssh or from an AI agent, with no keyboard: put the key in `/etc/ulift.env` first, then run `ULIFT_ASSUME_YES=1 bash edge/setup_pi.sh`.

**What you'll see:**

- **The building:** every lift with its grade, the AI's drift and its status. An open P0 is shown first.
- **B2 in focus:** its drift trend and the days until fix-now.
- **The Pi box:** Online, last heard, queue.
- **Rides:** a new ride from the Pi lift every 30 to 40 s or so, tagged SIM.
- **P0:** a red banner, with the focus moved to that lift. To test it, run `curl -X POST http://127.0.0.1:8081/test-p0` on the Pi, or hold the TEST button (GPIO27, if wired) for 3 s. Clear it from the technician page.

**Page options:** `?lift=` (the lift in focus), `?box=` (the lift whose Pi box is shown) and `?rotate=20` (move the focus to the next lift every 20 s).

**Later, with real sensors:** set `source = "i2c"` and `kiosk_url = "http://<laptop-ip>:8080/kiosk/?lift=SAMPLE-B-L2"`, then `sudo systemctl restart ulift-box`.

## Standalone kiosk: the Pi runs its own U-Lift server (no laptop needed)

The Pi can run the U-Lift server itself, so the kiosk works with the laptop off. `setup_pi.sh` asks whether to set this up.

1. **Run `setup_pi.sh`** and answer yes to "Run the U-Lift server on this Pi?":
   ```bash
   cd ~/U-Lift && bash edge/setup_pi.sh
   # or over ssh, no keyboard:
   ULIFT_ASSUME_YES=1 bash edge/setup_pi.sh
   ```
   This installs Node.js 22 (official arm64 binary), runs `npm ci --omit=dev` in `prototype/`, creates the `ulift-server` systemd service (port 8080, `ULIFT_LIVE_SIM=1`, starts before `ulift-box`), and points `config.toml` at `http://127.0.0.1:8080`.

2. **Reboot.** The Pi starts `ulift-server` (the API + AI + kiosk page), then `ulift-box` (the replay box that sends rides), then the kiosk screen — all by itself.

3. **Check it:**
   ```bash
   systemctl is-active ulift-server ulift-box    # both should say "active"
   curl -s http://127.0.0.1:8080/api/kiosk/summary | head -c 200
   ```
   From the laptop: open `http://<pi-ip>:8080/tech/` or `http://<pi-ip>:8080/kiosk/`.

4. **Logs:** `journalctl -u ulift-server -f` (the server) and `journalctl -u ulift-box -f` (the box).

The `ulift-server` service uses the same `/etc/ulift.env` as `ulift-box`, so both share the device key. The server's SQLite database lives in `prototype/data/ulift.db` (git-ignored).

### Updating the Pi from GitHub

`edge/config.toml` is **git-ignored** — it holds this Pi's own settings (the device address, the kiosk URL, the lift and box ids). Never delete it when you update the code.

There is a script for this: **`edge/deploy_pi.sh`**. It pulls the branch into `~/U-Lift-git`, copies the code into `~/U-Lift-new` (keeping `config.toml`), runs `npm ci`, restarts `ulift-server` and checks that the running files match the clone.

```bash
bash ~/U-Lift-new/edge/deploy_pi.sh
```

Or by hand:

```bash
cd ~/U-Lift-git && git pull --ff-only origin hardware/pi5-esp32-integration
# copy the code over, but keep the device's own config.toml
rsync -a --delete \
  --exclude='node_modules' --exclude='.git' --exclude='*.db' \
  --exclude='config.toml' \
  ~/U-Lift-git/ ~/U-Lift-new/
cd ~/U-Lift-new/prototype && npm ci --omit=dev
sudo systemctl restart ulift-server
```

If `config.toml` is ever lost, copy `edge/config.example.toml` and set `server_url` and `kiosk_url` to `http://127.0.0.1:8080` (the box's own page on `http://127.0.0.1:8081/` is the fallback, and it is not the website kiosk).

## Run it without the Pi (any laptop)

```bash
# The server: Chan's real one (Node 22) ...
cd prototype && npm ci && npm start                # http://localhost:8080, dashboards at /manager/ and /tech/
# ... or the Python stand-in
python3 edge/mock_api.py                           # http://localhost:8080

# The box with a made-up lift (SIMULATED). It goes to lift TEST-REPLAY-L1, never the demo lift.
python3 edge/ulift_box.py --source replay --speed 10        # screen: http://127.0.0.1:8081/
```

- `--scenario stuck`: the made-up lift stops between floors, so P0 fires after 60 s of replay time.
- `--test-p0-at 20`: sends a TEST P0 after 20 s. `--duration 60`: stops after 60 s.
- With a device key on the server, start the box with `ULIFT_DEVICE_KEY=<key>` in front.
- Chan's tools:
  - `python3 edge/fake_box.py --url http://localhost:8080 --key <key> --mode wear`
  - `python3 edge/contract_check.py --url http://localhost:8080 --key <key> --offline-check --mode wear --p0-test`

## What the box sends
| Message | When | Notes |
|---|---|---|
| `POST /api/rides` | After each ride and its 6 s door window | Floors, trip time, top speed, start jerk, stop jolt, shake, door jolt. `null` for what the MVP doesn't measure |
| `POST /api/alerts/p0` | At once: car stopped between floors for 60 s, or TEST held for 3 s | `between_floors` for a stuck car |
| `POST /api/heartbeat` | Every 10 s | `queue_count` and `state` (`idle`, `riding` or `alert`) |
| `GET /api/lifts/{id}` | Every 10 s | Status for the screen page |

- **Labels:** every message carries `label` and `simulated`. It is REAL from the sensors, and SIMULATED from a replay or the fake door fault.
- **Box and lift:** the demo identity is lift `SAMPLE-B-L2` with box `box-b-l2`. The box's first heartbeat takes over from the server's stand-in heartbeat.
- **Lost connection:** messages wait in `edge/ulift_queue.db` and go out in order when the link returns, P0 first.
- **Refused messages:**
  - A refusal as bad data (`400`, `422`) is dropped.
  - Any other refusal (`401`, `404`, `5xx`) is kept and sent again. The screen then shows "API says 401".

## If something is wrong
| You see | Try |
|---|---|
| `sensor_check`: I2C bus not found | Run `bash edge/setup_pi.sh`, then reboot |
| MPU-6050 or barometer not found | Check SDA (pin 3), SCL (pin 5), 3.3 V (pin 1) and GND. If it says "answers at 0x76", set `barometer_address = 0x76` |
| Screen: "✕ API says 401" | The key on the Pi (`/etc/ulift.env`) and on the server (`prototype/.env`) differ. Fix it, then `sudo systemctl restart ulift-box` |
| Screen: "✕ Offline, saving rides" | The Pi can't reach the server. Is it on the same hotspot? Is the laptop's firewall open on port 8080? Test with `curl http://<laptop-ip>:8080/api/lifts` |
| No ride when the box moves | Check the barometer noise in `sensor_check`. For stairs, set `ride_start_hpa_s = 0.02` and don't stop on the landings |
| Floor numbers drift | Air pressure changes with the weather: restart the box at a known floor |
| Nothing at boot | `systemctl status ulift-box` and `journalctl -u ulift-box -f` |
| Kiosk doesn't open (the desktop stays) | The Pi waits until `kiosk_url` answers. Open that address in a browser: is the server running on the laptop, and is the address right? With labwc (the default compositor on Pi OS Bookworm+), `screen_kiosk.sh` runs from `~/.config/labwc/autostart`, not `~/.config/autostart/*.desktop`. Re-run `bash edge/setup_pi.sh` to create it. Chromium needs `--ozone-platform=wayland` under labwc (already in `screen_kiosk.sh`) |

## What was tested, and what wasn't
These tests ran on 8–9 Dec 2026 on a laptop:

- **Against Chan's server** (`prototype/`, run locally with its seeded demo data):
  - Replay rides were stored as SIMULATED on `TEST-REPLAY-L1`, and the stuck lift's P0 kept `between_floors` [4, 5].
  - A replay run labelled REAL stood in for the Pi on `SAMPLE-B-L2`. Its rides were stored as REAL, the TEST P0 opened, the lift's grade stayed C, no work order was drafted, and the dashboard showed "Learning this box's own normal: 4 of 20".
- **Real-sensor code path, with stand-in sensor drivers:** a 9 m climb at 1 m/s gave ride 0 → 3 (9.7 s, 1.04 m/s), labelled REAL.
- **Failures:** with a wrong key, rides stayed queued and arrived once the key was right. Rides refused as bad data were dropped. While offline, rides were kept and P0 went first.
- **`sensor_check.py`:** run with no I2C bus and with stand-in sensors, including a barometer answering at 0x76. `setup_pi.sh` passes `shellcheck`.
- **Kiosk (9 Dec):** the `/kiosk/` page in headless Chromium at 800×480, with a replay box sending SIMULATED rides: the page updated live, a TEST P0 moved the focus to the Pi lift and showed the red banner, and clearing it brought B2 back. `screen_kiosk.sh` read `kiosk_url` from the config, waited for the page and opened it (with a stand-in for Chromium). Both scripts pass `shellcheck`.

**Not tested yet:** real sensors, the LED and button, a real lift, the boot service, Chromium and the kiosk on the Pi's own screen, and the ESP32-S3 sketch.

**Provenance:** `ulift_box.py`, `setup_pi.sh`, `sensor_check.py`, `screen_kiosk.sh`, `mock_api.py` and the config were written with Claude (Anthropic), not CodeBuddy. `fake_box.py` and `contract_check.py` are Chan's.
