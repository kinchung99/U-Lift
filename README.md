<p align="center">
  <img src="assets/banner.svg" alt="U-Lift: every ride checks the lift, every repair proves itself" width="100%">
</p>

# U-Lift

**A small Raspberry Pi box on the lift car, plus riders' phones, sends every ride over U Mobile 5G to an AI that spots a failing lift days early. It books the fix and then proves the repair worked.**

> AI NXT 2026 · Challenge 04 · Predictive maintenance with AI + 5G<br>
> **Live interactive demo (GitHub Pages):** **[https://kinchung99.github.io/U-Lift/](https://kinchung99.github.io/U-Lift/)** *(in-browser simulated backend — no login needed; for live Raspberry Pi 5 + ESP32-S3 hardware telemetry, run the Node.js server in [`prototype/`](prototype/))*<br>
> Hackathon prototype. Not an official U Mobile product. [Disclaimer](#disclaimer)

---

## Contents

1. [The problem](#1-the-problem)
2. [The solution](#2-the-solution)
3. [The hardware: U-Lift Box](#3-the-hardware-u-lift-box)
4. [The live web apps & screens](#4-the-live-web-apps--screens)
5. [How the AI decides](#5-how-the-ai-decides)
6. [Why 5G](#6-why-5g)
7. [Before and after](#7-before-and-after)
8. [Demo plan](#8-demo-plan)
9. [How we measure success](#9-how-we-measure-success)
10. [Run locally, test & repo map](#10-run-locally-test--repo-map)
11. [Tech stack](#11-tech-stack)
12. [Gallery and evidence](#12-gallery-and-evidence)

---

## 1. The problem

In PPR flats and older condos, people find out a lift is failing only when they are stuck: stranded at home, or trapped inside the car.

| Fact | Source |
|---|---|
| **8 breakdowns in one month** at PPR Pekan Kepong (brake switch, door contacts, vandalism) | [The Star, 6 Jan 2025](https://www.thestar.com.my/metro/metro-news/2025/01/06/ppr-lifts-broke-down-eight-times-in-a-month) |
| **Most residents are senior citizens** at PPR Pekan Kepong, where the lifts fail often | [The Star, 3 Jan 2025](https://www.thestar.com.my/metro/metro-news/2025/01/03/irked-by-frequent-lift-failure-at-pekan-kepong-flats) |
| **RM4.7 million** from DBKL to replace all 9 lifts there; some new lifts broke down within weeks | [The Star, 5 Feb 2024](https://www.thestar.com.my/metro/metro-news/2024/02/05/government-urged-to-appoint-dedicated-company-to-oversee-lifts-in-pprs), [6 Jan 2025](https://www.thestar.com.my/metro/metro-news/2025/01/06/ppr-lifts-broke-down-eight-times-in-a-month) |
| **16 lift accidents in 2025**, across **83,174** registered lifts (DOSH) | [The Star, 11 Sep 2026](https://www.thestar.com.my/news/nation/2026/09/11/keep-lifts-in-working-order) |

**Why today's approach fails**

- Servicing is once a month, so wear between visits is missed.
- Old lifts have no sensors. Factory monitoring kits cost a lot and lock the building to one vendor.
- Complaints arrive late and are hard to check.
- No Wi-Fi follows a moving steel car up a shaft.
- The JMB pays for a "repair" with no proof that it fixed anything.

## 2. The solution

<p align="center"><img src="prototype/public/assets/visuals/system-ecosystem.jpg" alt="U-Lift ecosystem: residential lift shafts, 5G connectivity, cloud AI compute and mobile/web dashboards (product concept)" width="100%"></p>

U-Lift works in four steps (detailed architecture diagram: [assets/system-architecture.svg](assets/system-architecture.svg)).

| Step | What happens | Where |
|---|---|---|
| **1. Sense** | The **U-Lift Box** (a Raspberry Pi 5 with motion, pressure and optional sound sensors) records every ride. Residents can switch on **rider mode** in the app to add comfort readings. A **Lift Passport** QR sticker in the car lets anyone see lift health, send a 1-tap SOS, or report a problem by voice/text. | In the lift |
| **2. Send** | Each ride becomes a ~0.5–1 KB JSON summary sent over cellular/5G. Emergency P0 alerts are designed to use a priority path so they arrive first. | Phone hotspot (demo) · U Mobile ULTRA5G (pilot) |
| **3. Think** | The AI learns each lift's own normal (separating busy vs quiet hours and real vs simulated data), spots drift, ranks the top wearing mechanical part, and forecasts **days left** before fix-now. | Pi (edge) + Cloud server |
| **4. Act** | The **technician** approves a work order for the quietest hour and clears P0 rescues. The **JMB** sees every lift, downtime, and repair proof before releasing payment. **Residents** get notices in **English, BM and 中文** (Tamil planned for pilot) via a **WorkBuddy** ops skill. | Web dashboards, mobile apps, Pi kiosk |

**Edge AI vs cloud AI**

- **On the Pi (edge):** ride segmentation, ride fingerprint extraction, offline SQLite queuing, and the entrapment check (`stopped_between_floors`). These keep working with no signal.
- **In the cloud:** 30-day drift trends, days-left linear forecast, sibling-lift cross-checks, mechanical risk ranking, repair proof verification, and WorkBuddy work-order drafting.

## 3. The hardware: U-Lift Box

<p align="center"><img src="prototype/public/assets/visuals/ulift-box-studio.jpg" alt="U-Lift Raspberry Pi 5 edge sensor enclosure concept render showing board, heatsink, I2C sensor modules, orange leads, 5G stub antenna, LED and TEST button" width="90%"></p>

| | Demo build (built now) | Pilot build (next step) |
|---|---|---|
| Brain | Raspberry Pi 5 + 5-inch DSI touch screen (kiosk) | Raspberry Pi Zero 2 W (smaller, cheaper) |
| Sensors | MPU-6050 motion · BMP390 barometer (BMP280 works) · optional USB mic | Same |
| Status light | ESP32-S3 room/wrist indicator ([firmware/](firmware/README.md)) | Same |
| 5G | Phone hotspot for demo; standalone Pi server supported | 5G HAT or RedCap USB modem with U Mobile SIM |
| Power | USB-C supply / power bank | Plus UPS HAT with 18650 cells (power cuts) |
| Mounting | Held in the car / bench for the demo | IP54 box, magnets and steel tether on car roof |

**Safety rules:** the box only listens. It never connects to the lift controller or safety circuit, and only the licensed lift contractor goes on the car roof. Full parts list, wiring schematic ([prototype/public/assets/wiring.svg](prototype/public/assets/wiring.svg)) and code outline: **[docs/hardware.md](docs/hardware.md)**

### How the box plugs into the AI and website

<p align="center"><img src="assets/pi-integration.svg" alt="Diagram: Pi 5 U-Lift Box and ESP32-S3 meet the server at four JSON endpoints: POST /api/rides, POST /api/alerts/p0, POST /api/heartbeat, GET /api/lifts/{id}" width="100%"></p>

**The Pi box is a sensor that speaks JSON.** It sends three messages (`POST /api/rides`, `POST /api/alerts/p0`, `POST /api/heartbeat` every 10 s) and reads one (`GET /api/lifts/{id}`), guarded by `X-Device-Key`. Learning, grading, forecasting and work orders run on the server.

| | Pi 5 + ESP32-S3 (`edge/`, `firmware/`) | Server, AI & dashboards (`prototype/`) |
|---|---|---|
| **Built** | `edge/ulift_box.py`, `setup_pi.sh`, `sensor_check.py`, `screen_kiosk.sh`, standalone Pi server mode, and ESP32-S3 status sketch in [`firmware/`](firmware/README.md) | Full Node.js 22 + SQLite + WebSocket server, AI engine, 7 live web views (incl. Digital Twin, Hardware Studio `/simulator/`, Pi Kiosk `/kiosk/`, and Guided 6-Step Demo) |
| **Verified** | Standalone Pi 5 + 5-inch kiosk running live on battery (photos `R01–R09`); replay & offline queue verified against server | Smoke **43/43**, AI **40/40**, Live sim & kiosk **34/34**, All-hours UTC clock check **10/10**, Hardware contract check **26/26** (`0 failed`) |
| **How to integrate** | Follow [edge/README.md](edge/README.md) and [docs/hardware-integration.md](docs/hardware-integration.md) | Run locally (`npm run start:local`), standalone on the Pi, or deploy per [prototype/DEPLOY.md](prototype/DEPLOY.md) |

**Real-vs-simulated honesty:** a new real Pi box is never graded against seeded simulated history — it compares real rides only against its own baseline learned from its first 20 real rides (`Learning this box's own normal: n of 20`). Every ride and chart is tagged **Real** or **Simulated**.

<p align="center"><img src="prototype/public/assets/visuals/elevator-roof-install.jpg" alt="Architectural cutaway showing the standalone magnetic U-Lift Box on the elevator car roof next to the door operator, with zero controller wiring (concept render)" width="85%"></p>

**Backup:** if the box goes silent for 30 s, riders' phones still report, so U-Lift shows **"Sensor offline — lift OK per N rider rides"** instead of a false breakdown.

## 4. The live web apps & screens

All screenshots below were captured directly from the working web prototype in [`prototype/`](prototype/) running with seeded demo data (**SIMULATED DATA**). Try them live at **[https://kinchung99.github.io/U-Lift/](https://kinchung99.github.io/U-Lift/)**.

### Live Dashboard (`/`)
Architectural estate digital twin (6 blocks, 12 live animated lift cars with roof Pi nodes and 5G mast), AI copilot with one-click work-order approval, interactive mechanical lift cutaway ranked by wear risk, live sensor sparklines, edge-node topology, wear forecast, and live event feed.
<p align="center"><img src="assets/screens/live-dashboard.png" alt="U-Lift Live Dashboard showing the nocturnal digital twin, AI copilot, mechanical elevator cutaway, live sensor sparklines, and edge node topology (simulated data)" width="100%"></p>

### Hardware Studio (`/simulator/`)
Interactive hardware-to-apps workbench: adjust virtual Pi 5 sensor multipliers, toggle Pi power or 8 AM rush hour, watch the ESP32-S3 room beacon glow shift in real time, inspect every JSON packet on the live 5G pipe, and watch the JMB, Technician, and Resident previews react instantaneously over WebSocket.
<p align="center"><img src="assets/screens/hardware-studio.png" alt="U-Lift Hardware Studio with virtual lift cutaway, ESP32-S3 room beacon, Pi sensor sliders, live 5G message pipe, pitch scenarios, and three synchronized app previews (simulated data)" width="100%"></p>

### Building Manager / JMB Ops (`/manager/`)
Estate KPIs, interactive digital twin, monthly downtime chart, pending repair approvals, detailed per-lift view (health gauge, Pi node hardware card, latest ride fingerprint, mechanical risk cutaway, forecast, 3-way Pi/rider/sibling check, ride log), Repairs & Proof, Residents, Safety & 5G, and the WorkBuddy AI chat drawer.
<p align="center"><img src="assets/screens/jmb-ops.png" alt="U-Lift JMB Ops dashboard with Building digital twin, waiting work orders, and monthly downtime chart (simulated data)" width="100%"></p>

### Technician Field App (`/tech/`)
Open jobs with lift switcher, ranked mechanical inspection cutaway, Pi node telemetry, sensor breakdowns (MPU-6050 / BMP390 / USB mic), AI repair plan & spare-parts checklist, before/after repair proof, and a full-screen red **P0 rescue overlay** that restores and clears open P0 alerts across any lift.
<p align="center"><img src="assets/screens/tech-app.png" alt="U-Lift Technician field app showing open job card, mechanical cutaway ranked by AI wear risk, and Pi node card (simulated data)" width="100%"></p>

### Resident App & Public QR Lift Passport (`/resident/`, `/p/LB-0212`)
Phone-framed resident interface with instant **EN / BM / 中文** switching, 1-tap **Emergency SOS** (with live "technician on the way" sync), opt-in Rider Mode, block chat with HELP assistance requests, and a printable in-car **Lift Passport** QR sticker (public, no login).
<p align="center"><img src="assets/screens/resident-app.png" alt="U-Lift Resident app in a phone frame with EN/BM/中文 switcher, Emergency SOS bar, Rider Mode, block lifts, and printable QR Lift Passport sticker (simulated data)" width="85%"></p>

### Pi 5 Touch Kiosk (`/kiosk/`)
Compact 800×480 display built for the Raspberry Pi 5's 5-inch touch screen (supports light & dark themes, `?lift=`, `?box=`, `?rotate=`): shows all 12 lifts sorted by urgency, auto-rotating focus lift with drift forecast, Pi box heartbeat, and live event feed.
<p align="center"><img src="assets/screens/kiosk-800x480.png" alt="U-Lift Kiosk view at 800x480 showing 12 lifts, Block B Lift 2 in focus with Watch status and 12-day forecast, Pi box status, and live event feed (simulated data)" width="75%"></p>

Screen-by-screen spec, data model and API: **[docs/app-and-dashboard.md](docs/app-and-dashboard.md)**. Full product explainer page inside the app: `/about/`.

## 5. How the AI decides

<p align="center"><img src="assets/door-jolt-trend.svg" alt="Door jolt rising over days, forecast to reach fix-now in about 10 days (simulated)" width="80%"></p>

1. **Learn normal.** Learns each lift's own baseline per metric separately for busy vs quiet hours (and separately for real vs simulated data).
2. **Spot drift.** Compares each day's median against that normal (`1.0×` = normal).
3. **Check agreement.** Cross-checks the Pi box, opt-in rider phones, and the sibling lift in the same block.
4. **Name the part.** Ranks five mechanical subsystems (`Door rollers / track`, `Brake / brake switch`, `Door locks / contacts`, `Guide shoes / rail joints`, `Levelling / drive`) by linked sensor drift.
5. **Forecast days left.** Least-squares trend estimates days until crossing the `2.0×` fix-now threshold.
6. **Rank by impact.** Prioritizes lifts serving more elderly/OKU homes or the last working lift in a block.
7. **Prove the repair.** After a job is marked fixed, watches the next **40 rides**: readings `< 1.15×` → **Verified** (payment released); `≥ 1.3×` → **Held** (payment withheld).

**Three things that look bad but aren't (no false alarms)**

| Signal | Why it is fine | How U-Lift handles it |
|---|---|---|
| 8 AM rush: more shake | The car is full | Compares with the busy-time normal, so it stays ✓ Good (`load-adjusted`) |
| First ride of the day: a jerk | A known start-up spike | Ignored unless the multi-day trend rises |
| The box goes silent | The sensor failed, not the lift | Rider phones confirm the lift is fine → reads `Sensor offline` |

**Emergency (P0):** if the car stops between floors for 60 s (or TEST is held for 3 s, or a resident taps SOS), a P0 alert fires immediately and turns the Technician screen red. More detail: **[docs/ai-and-5g.md](docs/ai-and-5g.md)**.

## 6. Why 5G

U Mobile's challenge briefing lists six things 5G does best. U-Lift uses five of them:

| U Mobile's 5G strength | In U-Lift |
|---|---|
| **Mobility** | The sensor rides a steel car up 20+ floors. Wi-Fi handover fails, and PPRs have no Wi-Fi. |
| **Device density** | Hundreds of riders' phones upload during the 7–9 AM peak. |
| **Guaranteed speed (QoS)** | Entrapment alerts and two-way voice need to arrive within seconds. Our target is under 2 s; it is not measured yet, and we have no QoS plan. |
| **Deployment speed** | A SIM in a box: a 10-minute install with no cabling and no building IT. |
| **Traffic segregation** | Planned: a private APN keeps lift data separate. Slicing or priority for alerts only if U Mobile offers it; not tested. |

The sixth, AI CCTV, isn't needed: U-Lift senses motion and sound, not video.

> **Our honest limit:** a once-a-day health summary could travel over cheaper low-power networks. Live voice, sound and vibration bursts, riders' phones and priority alerts can't. Those are the parts that need 5G.
>
> **Today:** the prototype runs over a phone hotspot (or standalone on the Pi). A test on U Mobile's 5G network is the next step.

## 7. Before and after

<p align="center"><img src="prototype/public/assets/today-vs-ulift.svg" alt="Same roller wear, two outcomes: ~16 days down today vs 0 days down and verified repair with U-Lift" width="100%"></p>

## 8. Demo plan

Click **Demo** in the top navigation bar on any page to launch the built-in **Guided 6-Step Demo** — it navigates to each step's page, triggers the action (or listens for real hardware), and highlights what changed with numbered callouts. Every on-screen item is labelled **Real** or **Simulated**.

| # | | We do | Judges see |
|---|---|---|---|
| 1 | REAL | Ride the venue's lift holding the U-Lift Box | Ride summary flies to the 5G mast; sensor readings & live feed update |
| 2 | SIM | Replay 50 crowded 8 AM rides | Grade stays ✓ Good (`load-adjusted`), no false alarm |
| 3 | REAL | Unplug the box | Node turns offline; rider checks confirm lift is fine (`sensor_offline`) |
| 4 | SIM | Play 10 days of door-roller wear | ▲ Watch → ● Act now, door rollers ranked #1, work order & 3-language notice drafted |
| 5 | SIM | Fake fix, then real fix | Readings stay high → payment **Held**; real fix → readings back near `1.0×` → **Verified**, payment **Released** |
| 6 | REAL | Press TEST, stop between floors, or tap resident SOS | Full-screen P0 entrapment alert on Technician view with live timer & enroute sync |

Full script, the 8-slide outline and Q&A: **[docs/demo-and-pitch.md](docs/demo-and-pitch.md)**.

## 9. How we measure success

| Measure | Target for the pilot |
|---|---|
| Warning before failure | 3+ days ahead |
| Unplanned downtime | Hours per lift per month, falling against the last 6 months |
| Entrapment alert time | Under 2 seconds to the technician |
| False alarms at rush hour | Fewer than 1 a week |
| Repairs verified | 100% of paid repairs have proof |

**How to check:** run a 4-week pilot on 2 lifts in 1 PPR block and compare with the previous 6 months of breakdown logs.

**Who pays:** the JMB or DBKL, as a monthly plan bundled with a U Mobile 5G SIM — ready for U Mobile's 290+ in-building 5G sites.

## 10. Run locally, test & repo map

### Quick start (Node.js 22+ required)

```bash
# 1. Start the full backend + web app on http://localhost:8080
cd prototype
npm ci
npm start
# Optional: add continuous simulated rides across the building:
# ULIFT_LIVE_SIM=1 npm start
# Optional: enforce X-Device-Key auth from prototype/.env:
# cp .env.example .env && npm run start:local

# 2. Run all automated test suites (from prototype/)
npm test                  # 43 smoke + hardware-contract tests
npm run test:ai           # 40 AI + real-box baseline + WebSocket tests
npm run test:live_sim     # 34 live simulator + kiosk endpoint tests
npm run test:times        # 10/10 all-hours UTC wear verification

# 3. Test hardware contract & fake Pi box against a running server (from repo root)
python3 edge/contract_check.py --url http://localhost:8080 --mode wear --p0-test
python3 edge/fake_box.py --url http://localhost:8080 --mode wear
```

### Repo map

| Area | Folder | What's inside |
|---|---|---|
| Full-stack web prototype | [`prototype/`](prototype/) | Node.js 22 API + WebSocket + SQLite + AI engine + all 7 web views + 4 test suites + [DEPLOY.md](prototype/DEPLOY.md) |
| Raspberry Pi 5 edge box | [`edge/`](edge/README.md) | `ulift_box.py`, `setup_pi.sh` (incl. standalone Pi kiosk), `sensor_check.py`, `screen_kiosk.sh`, `fake_box.py`, `contract_check.py` |
| ESP32-S3 status light | [`firmware/`](firmware/README.md) | Arduino sketch `esp32s3_status.ino` + `secrets.example.h` |
| WorkBuddy AI skill | [`workbuddy-skill/`](workbuddy-skill/u-lift-ops/SKILL.md) | Custom `u-lift-ops` skill + CLI + Monday 8 AM JMB report automation |
| GitHub Pages deploy | [`.github/workflows/pages.yml`](.github/workflows/pages.yml) | Auto-builds and deploys the interactive browser demo to `https://kinchung99.github.io/U-Lift/` on every push to `main` |
| Docs & evidence | [`docs/`](docs/), [`assets/`](assets/), [`CODEBUDDY_LOG.md`](CODEBUDDY_LOG.md) | Specs, hardware integration guide, pitch gallery, real Pi photos, and full CodeBuddy prompt log |

**Look and feel:** follow **[DESIGN.md](DESIGN.md)**. Light theme for everyday apps and dashboards; dark "ULTRA" theme for digital twin, hero, posters, and thumbnails.

## 11. Tech stack

| Layer | Tools |
|---|---|
| Edge (in the lift) | Raspberry Pi OS · Python 3.11 · Adafruit sensor libraries · SQLite offline queue · HTTPS + JSON |
| Status light | ESP32-S3 · Arduino · ArduinoJson · polls `GET /api/lifts/{id}` every 2 s |
| Network | Phone hotspot for demo (standalone Pi kiosk also supported); 5G HAT / RedCap modem with U Mobile SIM for pilot |
| Backend & AI | Node.js 22+ · Express 4 · `ws` WebSocket · built-in `node:sqlite` (zero native deps) · deployable on Tencent Cloud Lighthouse, laptop, or Pi 5 |
| Web Apps & Demo | Vanilla HTML/CSS/JS (zero build step) · SVG digital twin & CAD cutaway · GitHub Pages static interactive preview (`github.io`) |
| AI agent | WorkBuddy: custom `u-lift-ops` Skill + Monday 8 AM report automation |
| Built with | CodeBuddy (plan, build, tests, Pi kiosk) — logged in [CODEBUDDY_LOG.md](CODEBUDDY_LOG.md) |

---

## 12. Gallery and evidence

Every picture we use in the pitch, with its tag. **REAL** = photographed by the team. **STAGED** = real objects arranged for the camera; the box is not connected to any lift. **SIMULATED DATA / SAMPLE DATA** = app screens with made-up data. **CONCEPT** = AI-generated illustrations of the idea, not photos. What each file shows and where it goes: [assets/pitch/README.md](assets/pitch/README.md).

<table><tr>
<td align="center" width="260"><a href="https://github.com/kinchung99/U-Lift"><img src="assets/pitch/qr/Q02_qr_github_repo.png" width="180" alt="QR code to this repository"></a><br><sub><b>This repository</b></sub></td>
<td align="center" width="260"><a href="https://drive.google.com/drive/folders/1oLoLzD6Ss3m2FPTH3t6rUna_cj6WjaGr?usp=sharing"><img src="assets/pitch/qr/Q01_qr_google_drive_codebuddy_evidence.png" width="180" alt="QR code to the CodeBuddy evidence folder"></a><br><sub><b>CodeBuddy evidence</b> (Google Drive)</sub></td>
<td valign="middle">Every CodeBuddy prompt, result and credit is logged in <a href="CODEBUDDY_LOG.md">CODEBUDDY_LOG.md</a>, with screenshots and videos in the <a href="https://drive.google.com/drive/folders/1oLoLzD6Ss3m2FPTH3t6rUna_cj6WjaGr?usp=sharing">Google Drive evidence folder</a>.</td>
</tr></table>

### Our prototype, on site

<table>
<tr><td valign="top" width="280"><a href="assets/pitch/photos/R01_kiosk_on_power_bank_front.jpg"><img src="assets/pitch/photos/R01_kiosk_on_power_bank_front.jpg" width="270" alt="The kiosk (Raspberry Pi 5 and a 5-inch touch screen) in hand, on a power bank; the screen shows simulated data with a test P0"></a><br><sub><b>R01</b> · REAL<br>The kiosk (Raspberry Pi 5 and a 5-inch touch screen) in hand, on a power bank; the screen shows simulated data with a test P0</sub></td><td valign="top" width="280"><a href="assets/pitch/photos/R02_pi5_and_screen_back_with_power_bank.jpg"><img src="assets/pitch/photos/R02_pi5_and_screen_back_with_power_bank.jpg" width="270" alt="The back: a Raspberry Pi 5 with its cooler on the 5-inch DSI screen, and the power bank"></a><br><sub><b>R02</b> · REAL<br>The back: a Raspberry Pi 5 with its cooler on the 5-inch DSI screen, and the power bank</sub></td><td valign="top" width="280"><a href="assets/pitch/photos/R03_kiosk_inside_lift_car.jpg"><img src="assets/pitch/photos/R03_kiosk_inside_lift_car.jpg" width="270" alt="The kiosk held inside a lift car, beside the car's button panel"></a><br><sub><b>R03</b> · STAGED<br>The kiosk held inside a lift car, beside the car's button panel</sub></td></tr>
<tr><td valign="top" width="280"><a href="assets/pitch/photos/R04_kiosk_on_tripod_lift_lobby.jpg"><img src="assets/pitch/photos/R04_kiosk_on_tripod_lift_lobby.jpg" width="270" alt="The kiosk on a tripod in a level-42 lift lobby"></a><br><sub><b>R04</b> · STAGED<br>The kiosk on a tripod in a level-42 lift lobby</sub></td><td valign="top" width="280"><a href="assets/pitch/photos/R05_lift_car_panel_with_covers.jpg"><img src="assets/pitch/photos/R05_lift_car_panel_with_covers.jpg" width="270" alt="A lift car's button panel with protective move-in covers"></a><br><sub><b>R05</b> · REAL<br>A lift car's button panel with protective move-in covers</sub></td><td valign="top" width="280"><a href="assets/pitch/photos/R06_kiosk_beside_call_panel.jpg"><img src="assets/pitch/photos/R06_kiosk_beside_call_panel.jpg" width="270" alt="The kiosk on a tripod beside a lift's call panel and floor display, at night"></a><br><sub><b>R06</b> · STAGED<br>The kiosk on a tripod beside a lift's call panel and floor display, at night</sub></td></tr>
<tr><td valign="top" width="280"><a href="assets/pitch/photos/R07_lift_door_and_call_panel.jpg"><img src="assets/pitch/photos/R07_lift_door_and_call_panel.jpg" width="270" alt="A lift door with its call buttons and floor display"></a><br><sub><b>R07</b> · REAL<br>A lift door with its call buttons and floor display</sub></td><td valign="top" width="280"><a href="assets/pitch/photos/R08_pi_in_enclosure_build.jpg"><img src="assets/pitch/photos/R08_pi_in_enclosure_build.jpg" width="270" alt="The Pi and screen in their enclosure, mid-build, on a desk"></a><br><sub><b>R08</b> · REAL<br>The Pi and screen in their enclosure, mid-build, on a desk</sub></td><td valign="top" width="280"><a href="assets/pitch/photos/R09_laptop_codebuddy_and_pi.jpg"><img src="assets/pitch/photos/R09_laptop_codebuddy_and_pi.jpg" width="270" alt="CodeBuddy on the laptop next to the Pi and its screen"></a><br><sub><b>R09</b> · REAL<br>CodeBuddy on the laptop next to the Pi and its screen</sub></td></tr>
</table>

### The kiosk on the Pi

<table>
<tr><td valign="top" width="280"><a href="assets/pitch/screens/U01_kiosk_overview_1920.png"><img src="assets/pitch/screens/U01_kiosk_overview_1920.png" width="270" alt="Kiosk overview at 1920x1080, 12 lifts, B1 in focus"></a><br><sub><b>U01</b> · SIMULATED DATA<br>Kiosk overview at 1920x1080, 12 lifts, B1 in focus</sub></td><td valign="top" width="280"><a href="assets/pitch/screens/U02_kiosk_D1_fix_within_13_days.png"><img src="assets/pitch/screens/U02_kiosk_D1_fix_within_13_days.png" width="270" alt="Kiosk: lift D1 at grade D, schedule brake service within ~13 days"></a><br><sub><b>U02</b> · SIMULATED DATA<br>Kiosk: lift D1 at grade D, "schedule brake service within ~13 days"</sub></td><td valign="top" width="280"><a href="assets/pitch/screens/U03_kiosk_dark_D1.png"><img src="assets/pitch/screens/U03_kiosk_dark_D1.png" width="270" alt="Kiosk in the dark theme, D1 in focus"></a><br><sub><b>U03</b> · SIMULATED DATA<br>Kiosk in the dark theme, D1 in focus</sub></td></tr>
<tr><td valign="top" width="280"><a href="assets/pitch/screens/U04_kiosk_light_D1.png"><img src="assets/pitch/screens/U04_kiosk_light_D1.png" width="270" alt="Kiosk at the Pi's 800x480, D1 in focus"></a><br><sub><b>U04</b> · SIMULATED DATA<br>Kiosk at the Pi's 800x480, D1 in focus</sub></td><td valign="top" width="280"><a href="assets/pitch/screens/U05_kiosk_P0_alert_B2.png"><img src="assets/pitch/screens/U05_kiosk_P0_alert_B2.png" width="270" alt="Kiosk with a TEST P0 alert on lift B2"></a><br><sub><b>U05</b> · SIMULATED DATA<br>Kiosk with a TEST P0 alert on lift B2</sub></td><td valign="top" width="280"><a href="assets/pitch/screens/U06_kiosk_touch_F2.png"><img src="assets/pitch/screens/U06_kiosk_touch_F2.png" width="270" alt="Kiosk after a touch: lift F2 in focus"></a><br><sub><b>U06</b> · SIMULATED DATA<br>Kiosk after a touch: lift F2 in focus</sub></td></tr>
<tr><td valign="top" width="280"><a href="assets/pitch/screens/U07_kiosk_P0_test_pi_box.png"><img src="assets/pitch/screens/U07_kiosk_P0_test_pi_box.png" width="270" alt="Kiosk with a TEST P0 raised from the Pi box"></a><br><sub><b>U07</b> · SIMULATED DATA<br>Kiosk with a TEST P0 raised from the Pi box</sub></td></tr>
</table>

The live web apps (Dashboard, Hardware Studio, JMB Ops, Technician, Resident, and Lift Passport) are shown in [section 4](#4-the-live-web-apps--screens).

### Built with CodeBuddy

<table>
<tr><td valign="top" width="280"><a href="assets/pitch/codebuddy/C01_codebuddy_prompt.jpg"><img src="assets/pitch/codebuddy/C01_codebuddy_prompt.jpg" width="270" alt="A prompt typed into CodeBuddy (Session 6)"></a><br><sub><b>C01</b> · REAL SCREENSHOT<br>A prompt typed into CodeBuddy (Session 6)</sub></td><td valign="top" width="280"><a href="assets/pitch/codebuddy/C02_codebuddy_kiosk_preview.jpg"><img src="assets/pitch/codebuddy/C02_codebuddy_kiosk_preview.jpg" width="270" alt="CodeBuddy building kiosk v2, with the live preview"></a><br><sub><b>C02</b> · REAL SCREENSHOT<br>CodeBuddy building kiosk v2, with the live preview</sub></td><td valign="top" width="280"><a href="assets/pitch/codebuddy/C03_codebuddy_plan_and_credits.jpg"><img src="assets/pitch/codebuddy/C03_codebuddy_plan_and_credits.jpg" width="270" alt="CodeBuddy's plan summary, with the credits used"></a><br><sub><b>C03</b> · REAL SCREENSHOT<br>CodeBuddy's plan summary, with the credits used</sub></td></tr>
</table>

### Concept illustrations

AI-generated for the pitch and the video. They show the idea, not real installations.

<table>
<tr><td valign="top" width="280"><a href="assets/pitch/ai/P01_residents_waiting_broken_lift.jpg"><img src="assets/pitch/ai/P01_residents_waiting_broken_lift.jpg" width="270" alt="Residents wait at a lift with a LIF ROSAK / OUT OF ORDER sign"></a><br><sub><b>P01</b> · CONCEPT<br>Residents wait at a lift with a "LIF ROSAK / OUT OF ORDER" sign: an elderly woman with a cane, a man with shopping, a mother with a pram, a wheelchair user</sub></td><td valign="top" width="280"><a href="assets/pitch/ai/P02_climb_floor_7_of_14.jpg"><img src="assets/pitch/ai/P02_climb_floor_7_of_14.jpg" width="270" alt="An elderly woman pauses at floor 7 of a PPR stairwell"></a><br><sub><b>P02</b> · CONCEPT<br>An elderly woman pauses at floor 7 of a PPR stairwell</sub></td><td valign="top" width="280"><a href="assets/pitch/ai/P03_stuck_between_floors.jpg"><img src="assets/pitch/ai/P03_stuck_between_floors.jpg" width="270" alt="A man presses the alarm in a stalled lift car, under the emergency light"></a><br><sub><b>P03</b> · CONCEPT<br>A man presses the alarm in a stalled lift car, under the emergency light</sub></td></tr>
<tr><td valign="top" width="280"><a href="assets/pitch/ai/P04_who_suffers_numbers.jpg"><img src="assets/pitch/ai/P04_who_suffers_numbers.jpg" width="270" alt="Infographic When the lift stops, they stop"></a><br><sub><b>P04</b> · CONCEPT<br>Infographic "When the lift stops, they stop.": five groups and the verified numbers 8, 16 and 83,174</sub></td><td valign="top" width="280"><a href="assets/pitch/ai/P05_monthly_blind_spot.jpg"><img src="assets/pitch/ai/P05_monthly_blind_spot.jpg" width="270" alt="One month between services: wear rises in a blind spot, then a breakdown"></a><br><sub><b>P05</b> · CONCEPT<br>One month between services: wear rises in a blind spot, then a breakdown, then "Fixed?"</sub></td><td valign="top" width="280"><a href="assets/pitch/ai/P06_ulift_box_hero.jpg"><img src="assets/pitch/ai/P06_ulift_box_hero.jpg" width="270" alt="Hero render of the U-Lift Box on a dark background with an orange glow"></a><br><sub><b>P06</b> · PRODUCT CONCEPT<br>Hero render of the U-Lift Box on a dark background with an orange glow</sub></td></tr>
<tr><td valign="top" width="280"><a href="assets/pitch/ai/P07_ulift_box_exploded.jpg"><img src="assets/pitch/ai/P07_ulift_box_exploded.jpg" width="270" alt="Exploded view of the U-Lift Box"></a><br><sub><b>P07</b> · PRODUCT CONCEPT<br>Exploded view: status light and TEST button, Raspberry Pi 5, motion sensor, barometer, microphone, 5G modem, battery, magnets and tether</sub></td><td valign="top" width="280"><a href="assets/pitch/ai/P08_box_on_lift_car_roof.jpg"><img src="assets/pitch/ai/P08_box_on_lift_car_roof.jpg" width="270" alt="The box on a lift car roof, tethered to the safety railing"></a><br><sub><b>P08</b> · PRODUCT CONCEPT<br>The box on a lift car roof, tethered to the safety railing</sub></td><td valign="top" width="280"><a href="assets/pitch/ai/P09_box_isolated.png"><img src="assets/pitch/ai/P09_box_isolated.png" width="270" alt="The box alone on white, for cut-outs and overlays"></a><br><sub><b>P09</b> · PRODUCT CONCEPT<br>The box alone on white, for cut-outs and overlays</sub></td></tr>
<tr><td valign="top" width="280"><a href="assets/pitch/ai/P10_sensor_icons.png"><img src="assets/pitch/ai/P10_sensor_icons.png" width="270" alt="Five icons on white: brain, motion, height, sound, link"></a><br><sub><b>P10</b> · CONCEPT<br>Five icons on white: brain, motion, height, sound, link</sub></td><td valign="top" width="280"><a href="assets/pitch/ai/P11_system_sense_send_think_act.jpg"><img src="assets/pitch/ai/P11_system_sense_send_think_act.jpg" width="270" alt="Diagram: Sense, Send (5G), Think (cloud AI), Act"></a><br><sub><b>P11</b> · CONCEPT<br>Diagram: Sense, Send (5G), Think (cloud AI), Act (technician, lobby kiosk, building manager)</sub></td><td valign="top" width="280"><a href="assets/pitch/ai/P12_ai_flow.jpg"><img src="assets/pitch/ai/P12_ai_flow.jpg" width="270" alt="AI decision flow diagram"></a><br><sub><b>P12</b> · CONCEPT<br>Diagram: every ride, fingerprint, compare with its normal, drifting?, part and days left, fix, next rides checked, verified; with the P0 branch</sub></td></tr>
<tr><td valign="top" width="280"><a href="assets/pitch/ai/P13_ride_fingerprint.jpg"><img src="assets/pitch/ai/P13_ride_fingerprint.jpg" width="270" alt="One ride, its fingerprint, and a fingerprint that drifts from its normal"></a><br><sub><b>P13</b> · CONCEPT<br>One ride, its fingerprint, and a fingerprint that drifts from its normal</sub></td><td valign="top" width="280"><a href="assets/pitch/ai/P14_ppr_block_cutaway.jpg"><img src="assets/pitch/ai/P14_ppr_block_cutaway.jpg" width="270" alt="Cutaway of a PPR block: two lifts, the U-Lift Box, the lobby kiosk, the machine room"></a><br><sub><b>P14</b> · CONCEPT<br>Cutaway of a PPR block: two lifts, the U-Lift Box, the lobby kiosk, the machine room</sub></td><td valign="top" width="280"><a href="assets/pitch/ai/P14b_ppr_block_cutaway_plain_cloud.jpg"><img src="assets/pitch/ai/P14b_ppr_block_cutaway_plain_cloud.jpg" width="270" alt="P14 with a plain cloud"></a><br><sub><b>P14b</b> · CONCEPT<br>P14 with a plain cloud (Wi-Fi mark removed, because the box needs no building Wi-Fi)</sub></td></tr>
<tr><td valign="top" width="280"><a href="assets/pitch/ai/P15_estate_12_lifts.jpg"><img src="assets/pitch/ai/P15_estate_12_lifts.jpg" width="270" alt="Six blocks and 12 lifts with health pins that match the demo kiosk"></a><br><sub><b>P15</b> · CONCEPT<br>Six blocks and 12 lifts with health pins that match the demo kiosk</sub></td><td valign="top" width="280"><a href="assets/pitch/ai/P16_why_5g.jpg"><img src="assets/pitch/ai/P16_why_5g.jpg" width="270" alt="Diagram: moves with the car, its own 5G SIM, no building Wi-Fi needed"></a><br><sub><b>P16</b> · CONCEPT<br>Diagram: moves with the car, its own 5G SIM, no building Wi-Fi needed</sub></td><td valign="top" width="280"><a href="assets/pitch/ai/P17_technician_phone_greenscreen.jpg"><img src="assets/pitch/ai/P17_technician_phone_greenscreen.jpg" width="270" alt="A technician's hand holding a phone with a green screen, for compositing"></a><br><sub><b>P17</b> · CONCEPT<br>A technician's hand holding a phone with a green screen, for compositing</sub></td></tr>
<tr><td valign="top" width="280"><a href="assets/pitch/ai/P17b_technician_phone_with_P0_alert.jpg"><img src="assets/pitch/ai/P17b_technician_phone_with_P0_alert.jpg" width="270" alt="P17 with the technician app's P0 alert screen placed in"></a><br><sub><b>P17b</b> · CONCEPT + SAMPLE DATA<br>P17 with the technician app's P0 alert screen placed in</sub></td><td valign="top" width="280"><a href="assets/pitch/ai/P18_lobby_screen_greenscreen.jpg"><img src="assets/pitch/ai/P18_lobby_screen_greenscreen.jpg" width="270" alt="A lobby wall screen with a green screen and an elderly man watching, for compositing"></a><br><sub><b>P18</b> · CONCEPT<br>A lobby wall screen with a green screen and an elderly man watching, for compositing</sub></td><td valign="top" width="280"><a href="assets/pitch/ai/P18b_lobby_screen_with_real_kiosk.jpg"><img src="assets/pitch/ai/P18b_lobby_screen_with_real_kiosk.jpg" width="270" alt="P18 with our real kiosk screen (U01) placed in"></a><br><sub><b>P18b</b> · CONCEPT + SIMULATED DATA<br>P18 with our real kiosk screen (U01) placed in</sub></td></tr>
<tr><td valign="top" width="280"><a href="assets/pitch/ai/P19_built_with_codebuddy.jpg"><img src="assets/pitch/ai/P19_built_with_codebuddy.jpg" width="270" alt="Diagram: our prompt, plan, code, test, deploy to the Pi"></a><br><sub><b>P19</b> · CONCEPT<br>Diagram: our prompt, plan, code, test, deploy to the Pi, with "we review and approve each step"</sub></td><td valign="top" width="280"><a href="assets/pitch/ai/P20_malaysia_map_scale.jpg"><img src="assets/pitch/ai/P20_malaysia_map_scale.jpg" width="270" alt="Malaysia map: pilot, then PPR flats and older condos, then 83,174 registered lifts"></a><br><sub><b>P20</b> · CONCEPT<br>Malaysia map: pilot, then PPR flats and older condos, then 83,174 registered lifts</sub></td></tr>
</table>

## Disclaimer

U-Lift is a hackathon prototype for AI NXT 2026. It is **not a U Mobile product** and is not endorsed by U Mobile. "U Mobile" and "ULTRA5G" are named only to describe the network U-Lift is designed for. The U Mobile logo is not used. The colours are inspired by u.com.my (see [DESIGN.md](DESIGN.md)).

U-Lift is a **monitoring and decision-support aid, not a certified lift safety device**. It never connects to the lift's controller or safety circuit. Chart data and screen contents marked "simulated" or "sample" are made up for the demo.
