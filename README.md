<p align="center">
  <img src="assets/banner.svg" alt="U-Lift: every ride checks the lift, every repair proves itself" width="100%">
</p>

# U-Lift

**A small Raspberry Pi box on the lift car, plus riders' phones, sends every ride over U Mobile 5G to an AI that spots a failing lift days early. It books the fix and then proves the repair worked**

> AI NXT 2026 · Challenge 04 · Predictive maintenance with AI + 5G<br>
> Hackathon prototype. Not an official U Mobile product. [Disclaimer](#disclaimer)

---

## Contents

1. [The problem](#1-the-problem)
2. [The solution](#2-the-solution)
3. [The hardware: U-Lift Box](#3-the-hardware-u-lift-box)
4. [The screens](#4-the-screens)
5. [How the AI decides](#5-how-the-ai-decides)
6. [Why 5G](#6-why-5g)
7. [Before and after](#7-before-and-after)
8. [Demo plan](#8-demo-plan)
9. [How we measure success](#9-how-we-measure-success)
10. [Team and repo map](#10-team-and-repo-map)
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

<p align="center"><img src="assets/system-architecture.svg" alt="U-Lift system: lift, 5G, U Mobile network, cloud AI, people" width="100%"></p>

U-Lift works in four steps.

| Step | What happens | Where |
|---|---|---|
| **1. Sense** | The **U-Lift Box** (a Raspberry Pi with motion, pressure and sound sensors) records every ride. Residents can switch on **rider mode** in the app to add more readings. A **Lift Passport** QR sticker in the car lets anyone see the lift's health and report a problem by voice. | In the lift |
| **2. Send** | Each ride becomes a ~1 KB summary sent over **U Mobile 5G**. Emergency alerts use a priority slice, so they arrive first. | U Mobile ULTRA5G |
| **3. Think** | The AI learns each lift's own normal, spots drift, names the likely part and forecasts **days left** before it needs fixing. | Pi (edge) + Tencent Cloud |
| **4. Act** | The **technician** approves a work order for the quietest hour. The **JMB** sees grades and repair proof. **Residents** get notices in BM, English, 中文 and தமிழ் through a **WorkBuddy** agent. | Phones, dashboard, Telegram |

**Edge AI vs cloud AI**

- **On the Pi (edge):** the ride fingerprint and the entrapment check. These keep working with no signal.
- **In the cloud:** trends, the days-left forecast, comparing sibling lifts and drafting work orders.

## 3. The hardware: U-Lift Box

<p align="center"><img src="assets/ulift-box.svg" alt="Inside the U-Lift Box: Raspberry Pi, sensors, 5G modem, battery" width="100%"></p>

| | Demo build (this week) | Pilot build (next step) |
|---|---|---|
| Brain | Raspberry Pi 4 or 5 | Raspberry Pi Zero 2 W (cheaper, smaller) |
| Sensors | MPU-6050 motion · BMP390 barometer (BMP280 is fine) · USB microphone | Same |
| 5G | A U Mobile 5G phone as a hotspot | A 5G HAT or RedCap USB modem with a U Mobile SIM |
| Power | Official USB-C supply | Plus a UPS HAT with 18650 cells (keeps running in a power cut) |
| Mounting | Held in the car for the demo | IP54 box, magnets and a steel tether on the car roof |

**Safety rules:** the box only listens. It never connects to the lift controller or safety circuit, and only the licensed lift contractor goes on the car roof.

Full parts list, wiring, setup steps and code outline: **[docs/hardware.md](docs/hardware.md)**

### How the box plugs into the AI and website

<p align="center"><img src="assets/pi-integration.svg" alt="Diagram. Left, Khaled's side in the lift: the Pi 5 U-Lift Box and the ESP32-S3 light or watch. Middle, the contract of four messages: 1 POST /api/rides after every ride, 2 POST /api/alerts/p0 for a possible entrapment, 3 POST /api/heartbeat every 10 s, 4 GET /api/lifts/{id} returning status and grade to the Pi screen and the ESP32. Right, Chan's side in the cloud: API and database, AI, website." width="100%"></p>

**The Pi box is a sensor that speaks JSON.** It sends three messages to the U-Lift server: a summary after every ride, a P0 alert, and a heartbeat every 10 s. It reads one: the lift's status. Learning, grades, forecasts and work orders all happen in the cloud.

| | Khaled: Pi 5 + ESP32-S3 | Chan: server, AI and dashboards |
|---|---|---|
| **Built** | The box program and its Pi set-up in [`edge/`](edge/README.md); the status light in [`firmware/`](firmware/README.md) | The prototype in [`prototype/`](prototype/): API, AI, dashboards and demo bar |
| **Tested** | With Chan's server on a laptop, 9 Dec. Not yet on the real Pi and sensors | Contract check 29 of 29, AI tests 38 of 38, smoke tests 38 of 38 |
| **Next** | The real Pi: [Day 1 checklist](edge/README.md#day-1-with-the-real-pi) | Deploy where the demo runs, and share the address and the device key |

**What the dashboard shows from the box:** whether the box is online, its queue and temperature, every ride tagged REAL or SIMULATED, the latest ride against the lift's own normal, the AI's grade and forecast, and P0 alerts at once. A new real box first learns its own normal from 20 real rides; until then the dashboard shows its readings and "Learning this box's own normal: n of 20".

<p align="center"><img src="assets/screens/dashboard-lift-hardware.png" alt="Chan's dashboard, Lift Hardware view for Block B Lift 2: health gauge at grade C with a Watch pill, the Pi Box Heartbeat card showing Online and the box's queue, firmware, temperature and power, and the latest ride fingerprint tagged SIMULATED." width="100%"></p>

*Chan's dashboard running locally on 9 Dec with its seeded demo data: everything on it is SIMULATED, including the box heartbeat, until the real box connects.*

**Kiosk:** the Pi's own 5-inch touch screen can show the website's lift performance (`/kiosk/`), here with SIMULATED data from a replay box. How: [edge/README.md → Kiosk demo](edge/README.md#kiosk-demo-the-pis-screen-shows-the-website-with-simulated-data).

<p align="center"><img src="assets/screens/kiosk-800x480.png" alt="Kiosk page at 800×480 with SIMULATED data: grades for 13 lifts, Block B Lift 2 in focus with its drift trend, the Pi box online, and the latest rides tagged SIM." width="70%"></p>

**Step by step for both of us:** roles, the plan to Thursday, the server side, the JSON and the Pi set-up are in **[docs/hardware-integration.md](docs/hardware-integration.md)**.

<p align="center"><img src="assets/placement.svg" alt="Where the box goes: car roof near the door motor" width="80%"></p>

**Backup:** if the box is offline, riders' phones still report, so U-Lift can tell "box broken" from "lift broken".

## 4. The screens

**Residents:** rider mode, the Lift Passport page and building notices in 4 languages.
<img src="assets/screens/residents.png" alt="Resident screens" width="100%">

**Technician:** the job card with an Approve button, an entrapment (P0) alert and the repair proof.
<img src="assets/screens/technician.png" alt="Technician screens" width="100%">

**Building manager (JMB):** every lift on one page, plus a WorkBuddy chat that answers "why?".
<img src="assets/screens/manager.png" alt="JMB dashboard and WorkBuddy chat" width="100%">

Screen-by-screen spec, data model and API: **[docs/app-and-dashboard.md](docs/app-and-dashboard.md)**. What the lift page shows from the Pi box: [section 3](#how-the-box-plugs-into-the-ai-and-website).

## 5. How the AI decides

<p align="center"><img src="assets/door-jolt-trend.svg" alt="Door jolt rising over days, forecast to reach fix-now in about 10 days (simulated)" width="80%"></p>

1. **Learn normal.** For 1–2 weeks the AI learns each lift's own normal for every floor-to-floor trip, separately for busy and quiet times.
2. **Spot drift.** Each new ride is compared with that normal (1.0× = normal).
3. **Check agreement.** The box, riders' phones and the sibling lift in the same block must agree before the AI raises a flag.
4. **Name the part.** Simple fault rules link the pattern to a part, for example: slower doors plus door jolts point to the door rollers.
5. **Forecast days left.** The trend line shows when the lift will cross the "fix now" line.
6. **Rank by impact.** A lift is more urgent if it is the last working lift, or if it serves elderly or OKU units.
7. **Prove the repair.** After "fixed", the AI watches the next ~40 rides. The JMB releases payment only when readings are back to normal.

**Three things that look bad but aren't (no false alarms)**

| Signal | Why it is fine | How U-Lift handles it |
|---|---|---|
| 8 AM rush: more shake | The car is full | Compares with the busy-time normal, so it stays ✓ Good |
| First ride of the day: a jerk | A known start-up spike | Ignored unless it grows week after week |
| The box goes silent | The sensor failed, not the lift | Riders' phones show the lift is fine, so it reads "sensor offline" |

**Emergency (P0):** if the car stops between floors with the doors shut for more than about a minute, the Pi raises an entrapment alert itself, even if nobody presses the alarm. It doesn't wait for the cloud.

More detail: **[docs/ai-and-5g.md](docs/ai-and-5g.md)**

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
> **Today:** the prototype runs over a phone hotspot. A test on U Mobile's 5G network is the next step.

## 7. Before and after

<p align="center"><img src="assets/today-vs-ulift.svg" alt="Today: 16 days down. With U-Lift: fixed overnight, repair proven" width="100%"></p>

## 8. Demo plan

Every on-screen item is labelled **REAL** or **SIMULATED**.

| # | | We do | Judges see |
|---|---|---|---|
| 1 | REAL | Ride the venue's lift holding the U-Lift Box | The ride fingerprint on the dashboard in about 2 s |
| 2 | SIM | Replay 50 crowded 8 AM rides | Status stays ✓ Good, labelled "load-adjusted" |
| 3 | REAL | Unplug the box | "Sensor offline, lift OK per 37 rider rides" |
| 4 | SIM | Play 10 days of door-roller wear | ▲ Watch → ● Act now. WorkBuddy drafts the work order and the resident notice. |
| 5 | SIM | The technician taps "Fixed" but readings stay high | Sign-off held. After the real fix, back to normal and grade A. |
| 6 | REAL | Press TEST, or hold the box still between floors | P0 entrapment alert on the technician's phone in under 2 s |

Closing line: *"Judges, you rode our sensor network on your way up to this room."*

Full script, the 8-slide outline and Q&A: **[docs/demo-and-pitch.md](docs/demo-and-pitch.md)**

## 9. How we measure success

| Measure | Target for the pilot |
|---|---|
| Warning before failure | 3+ days ahead |
| Unplanned downtime | Hours per lift per month, falling against the last 6 months |
| Entrapment alert time | Under 2 seconds to the technician |
| False alarms at rush hour | Fewer than 1 a week |
| Repairs verified | 100% of paid repairs have proof |

**How to check:** run a 4-week pilot on 2 lifts in 1 PPR block and compare with the previous 6 months of breakdown logs.

**Who pays:** the JMB or DBKL, as a monthly plan bundled with a U Mobile 5G SIM. It is ready for U Mobile's 290+ in-building 5G sites.

## 10. Team and repo map

| Who | Works on | Folder |
|---|---|---|
| Hardware and visuals | Posters, thumbnails and diagrams of the U-Lift Box and IoT setup | `posters/` (to add) |
| Apps and prototype | Rider app, technician app, JMB dashboard, demo flow | [`prototype/`](prototype/) |
| Edge code | Python on the Raspberry Pi, and the ESP32-S3 status light | [`edge/`](edge/README.md), [`firmware/`](firmware/README.md) |

```text
U-Lift/
├── README.md                ← you are here
├── DESIGN.md                ← colours, fonts, components, poster rules
├── docs/
│   ├── hardware.md          ← Raspberry Pi parts, wiring, setup, code outline
│   ├── hardware-integration.md ← Pi 5 + ESP32-S3 ↔ AI + website: roles, plan, API, screens
│   ├── app-and-dashboard.md ← screens, data model, API, WorkBuddy
│   ├── ai-and-5g.md         ← how the AI works, why 5G
│   ├── demo-and-pitch.md    ← demo script, slides, Q&A, evidence checklist
│   └── sources.md           ← every number, with links
├── prototype/               ← the working app: API, AI, dashboards, demo bar (Node 22)
├── edge/                    ← Pi box program, Pi set-up and checks, test tools
├── firmware/                ← ESP32-S3 status light (Arduino)
├── workbuddy-skill/         ← WorkBuddy skill "U-Lift Ops"
├── CODEBUDDY_LOG.md         ← CodeBuddy build log
└── assets/                  ← all diagrams (SVG) and screen mock-ups (PNG)
```

**Look and feel:** follow **[DESIGN.md](DESIGN.md)**. Use the light theme for apps and the dashboard, and the dark "ULTRA" theme for posters and thumbnails.

## 11. Tech stack

| Layer | Tools |
|---|---|
| Edge (in the lift) | Raspberry Pi OS · Python 3.11 · Adafruit sensor libraries · SQLite buffer · HTTPS + JSON |
| Status light | ESP32-S3 · Arduino · reads the lift's status from the API |
| Network | U Mobile ULTRA5G (phone hotspot for the demo, 5G HAT or RedCap modem for the pilot) |
| Cloud | Tencent Cloud (Lighthouse) · API + database · Python AI service |
| Apps | Web app / PWA for riders and technicians · web dashboard for the JMB |
| AI agent | WorkBuddy: custom Skill + MCP connector, Telegram, Monday 8 AM report automation |
| Built with | CodeBuddy: Plan mode (spec), Craft mode (build), AI tests, cloud deploy |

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
<tr><td valign="top" width="280"><a href="assets/pitch/screens/U01_kiosk_overview_1920.png"><img src="assets/pitch/screens/U01_kiosk_overview_1920.png" width="270" alt="Kiosk overview at 1920x1080, 12 lifts, B1 in focus"></a><br><sub><b>U01</b> · SIMULATED DATA<br>Kiosk overview at 1920x1080, 12 lifts, B1 in focus</sub></td><td valign="top" width="280"><a href="assets/pitch/screens/U02_kiosk_D1_fix_within_13_days.png"><img src="assets/pitch/screens/U02_kiosk_D1_fix_within_13_days.png" width="270" alt="Kiosk: lift D1 at grade D, "schedule brake service within ~13 days""></a><br><sub><b>U02</b> · SIMULATED DATA<br>Kiosk: lift D1 at grade D, "schedule brake service within ~13 days"</sub></td><td valign="top" width="280"><a href="assets/pitch/screens/U03_kiosk_dark_D1.png"><img src="assets/pitch/screens/U03_kiosk_dark_D1.png" width="270" alt="Kiosk in the dark theme, D1 in focus"></a><br><sub><b>U03</b> · SIMULATED DATA<br>Kiosk in the dark theme, D1 in focus</sub></td></tr>
<tr><td valign="top" width="280"><a href="assets/pitch/screens/U04_kiosk_light_D1.png"><img src="assets/pitch/screens/U04_kiosk_light_D1.png" width="270" alt="Kiosk at the Pi's 800x480, D1 in focus"></a><br><sub><b>U04</b> · SIMULATED DATA<br>Kiosk at the Pi's 800x480, D1 in focus</sub></td><td valign="top" width="280"><a href="assets/pitch/screens/U05_kiosk_P0_alert_B2.png"><img src="assets/pitch/screens/U05_kiosk_P0_alert_B2.png" width="270" alt="Kiosk with a TEST P0 alert on lift B2"></a><br><sub><b>U05</b> · SIMULATED DATA<br>Kiosk with a TEST P0 alert on lift B2</sub></td><td valign="top" width="280"><a href="assets/pitch/screens/U06_kiosk_touch_F2.png"><img src="assets/pitch/screens/U06_kiosk_touch_F2.png" width="270" alt="Kiosk after a touch: lift F2 in focus"></a><br><sub><b>U06</b> · SIMULATED DATA<br>Kiosk after a touch: lift F2 in focus</sub></td></tr>
<tr><td valign="top" width="280"><a href="assets/pitch/screens/U07_kiosk_P0_test_pi_box.png"><img src="assets/pitch/screens/U07_kiosk_P0_test_pi_box.png" width="270" alt="Kiosk with a TEST P0 raised from the Pi box"></a><br><sub><b>U07</b> · SIMULATED DATA<br>Kiosk with a TEST P0 raised from the Pi box</sub></td></tr>
</table>

The technician, building-manager and resident screens are in [section 4](#4-the-screens).

### Built with CodeBuddy

<table>
<tr><td valign="top" width="280"><a href="assets/pitch/codebuddy/C01_codebuddy_prompt.jpg"><img src="assets/pitch/codebuddy/C01_codebuddy_prompt.jpg" width="270" alt="A prompt typed into CodeBuddy (Session 6)"></a><br><sub><b>C01</b> · REAL SCREENSHOT<br>A prompt typed into CodeBuddy (Session 6)</sub></td><td valign="top" width="280"><a href="assets/pitch/codebuddy/C02_codebuddy_kiosk_preview.jpg"><img src="assets/pitch/codebuddy/C02_codebuddy_kiosk_preview.jpg" width="270" alt="CodeBuddy building kiosk v2, with the live preview"></a><br><sub><b>C02</b> · REAL SCREENSHOT<br>CodeBuddy building kiosk v2, with the live preview</sub></td><td valign="top" width="280"><a href="assets/pitch/codebuddy/C03_codebuddy_plan_and_credits.jpg"><img src="assets/pitch/codebuddy/C03_codebuddy_plan_and_credits.jpg" width="270" alt="CodeBuddy's plan summary, with the credits used"></a><br><sub><b>C03</b> · REAL SCREENSHOT<br>CodeBuddy's plan summary, with the credits used</sub></td></tr>
</table>

### Concept illustrations

AI-generated for the pitch and the video. They show the idea, not real installations.

<table>
<tr><td valign="top" width="280"><a href="assets/pitch/ai/P01_residents_waiting_broken_lift.jpg"><img src="assets/pitch/ai/P01_residents_waiting_broken_lift.jpg" width="270" alt="Residents wait at a lift with a "LIF ROSAK / OUT OF ORDER" sign: an elderly woman with a cane, a man with shopping, a mother with a pram, a wheelchair user"></a><br><sub><b>P01</b> · CONCEPT<br>Residents wait at a lift with a "LIF ROSAK / OUT OF ORDER" sign: an elderly woman with a cane, a man with shopping, a mother with a pram, a wheelchair user</sub></td><td valign="top" width="280"><a href="assets/pitch/ai/P02_climb_floor_7_of_14.jpg"><img src="assets/pitch/ai/P02_climb_floor_7_of_14.jpg" width="270" alt="An elderly woman pauses at floor 7 of a PPR stairwell"></a><br><sub><b>P02</b> · CONCEPT<br>An elderly woman pauses at floor 7 of a PPR stairwell</sub></td><td valign="top" width="280"><a href="assets/pitch/ai/P03_stuck_between_floors.jpg"><img src="assets/pitch/ai/P03_stuck_between_floors.jpg" width="270" alt="A man presses the alarm in a stalled lift car, under the emergency light"></a><br><sub><b>P03</b> · CONCEPT<br>A man presses the alarm in a stalled lift car, under the emergency light</sub></td></tr>
<tr><td valign="top" width="280"><a href="assets/pitch/ai/P04_who_suffers_numbers.jpg"><img src="assets/pitch/ai/P04_who_suffers_numbers.jpg" width="270" alt="Infographic "When the lift stops, they stop.": five groups and the verified numbers 8, 16 and 83,174"></a><br><sub><b>P04</b> · CONCEPT<br>Infographic "When the lift stops, they stop.": five groups and the verified numbers 8, 16 and 83,174</sub></td><td valign="top" width="280"><a href="assets/pitch/ai/P05_monthly_blind_spot.jpg"><img src="assets/pitch/ai/P05_monthly_blind_spot.jpg" width="270" alt="One month between services: wear rises in a blind spot, then a breakdown, then "Fixed?""></a><br><sub><b>P05</b> · CONCEPT<br>One month between services: wear rises in a blind spot, then a breakdown, then "Fixed?"</sub></td><td valign="top" width="280"><a href="assets/pitch/ai/P06_ulift_box_hero.jpg"><img src="assets/pitch/ai/P06_ulift_box_hero.jpg" width="270" alt="Hero render of the U-Lift Box on a dark background with an orange glow"></a><br><sub><b>P06</b> · PRODUCT CONCEPT<br>Hero render of the U-Lift Box on a dark background with an orange glow</sub></td></tr>
<tr><td valign="top" width="280"><a href="assets/pitch/ai/P07_ulift_box_exploded.jpg"><img src="assets/pitch/ai/P07_ulift_box_exploded.jpg" width="270" alt="Exploded view: status light and TEST button, Raspberry Pi 5, motion sensor, barometer, microphone, 5G modem, battery, magnets and tether"></a><br><sub><b>P07</b> · PRODUCT CONCEPT<br>Exploded view: status light and TEST button, Raspberry Pi 5, motion sensor, barometer, microphone, 5G modem, battery, magnets and tether</sub></td><td valign="top" width="280"><a href="assets/pitch/ai/P08_box_on_lift_car_roof.jpg"><img src="assets/pitch/ai/P08_box_on_lift_car_roof.jpg" width="270" alt="The box on a lift car roof, tethered to the safety railing"></a><br><sub><b>P08</b> · PRODUCT CONCEPT<br>The box on a lift car roof, tethered to the safety railing</sub></td><td valign="top" width="280"><a href="assets/pitch/ai/P09_box_isolated.png"><img src="assets/pitch/ai/P09_box_isolated.png" width="270" alt="The box alone on white, for cut-outs and overlays"></a><br><sub><b>P09</b> · PRODUCT CONCEPT<br>The box alone on white, for cut-outs and overlays</sub></td></tr>
<tr><td valign="top" width="280"><a href="assets/pitch/ai/P10_sensor_icons.png"><img src="assets/pitch/ai/P10_sensor_icons.png" width="270" alt="Five icons on white: brain, motion, height, sound, link"></a><br><sub><b>P10</b> · CONCEPT<br>Five icons on white: brain, motion, height, sound, link</sub></td><td valign="top" width="280"><a href="assets/pitch/ai/P11_system_sense_send_think_act.jpg"><img src="assets/pitch/ai/P11_system_sense_send_think_act.jpg" width="270" alt="Diagram: Sense, Send (5G), Think (cloud AI), Act (technician, lobby kiosk, building manager)"></a><br><sub><b>P11</b> · CONCEPT<br>Diagram: Sense, Send (5G), Think (cloud AI), Act (technician, lobby kiosk, building manager)</sub></td><td valign="top" width="280"><a href="assets/pitch/ai/P12_ai_flow.jpg"><img src="assets/pitch/ai/P12_ai_flow.jpg" width="270" alt="Diagram: every ride, fingerprint, compare with its normal, drifting?, part and days left, fix, next rides checked, verified; with the P0 branch"></a><br><sub><b>P12</b> · CONCEPT<br>Diagram: every ride, fingerprint, compare with its normal, drifting?, part and days left, fix, next rides checked, verified; with the P0 branch</sub></td></tr>
<tr><td valign="top" width="280"><a href="assets/pitch/ai/P13_ride_fingerprint.jpg"><img src="assets/pitch/ai/P13_ride_fingerprint.jpg" width="270" alt="One ride, its fingerprint, and a fingerprint that drifts from its normal"></a><br><sub><b>P13</b> · CONCEPT<br>One ride, its fingerprint, and a fingerprint that drifts from its normal</sub></td><td valign="top" width="280"><a href="assets/pitch/ai/P14_ppr_block_cutaway.jpg"><img src="assets/pitch/ai/P14_ppr_block_cutaway.jpg" width="270" alt="Cutaway of a PPR block: two lifts, the U-Lift Box, the lobby kiosk, the machine room"></a><br><sub><b>P14</b> · CONCEPT<br>Cutaway of a PPR block: two lifts, the U-Lift Box, the lobby kiosk, the machine room</sub></td><td valign="top" width="280"><a href="assets/pitch/ai/P14b_ppr_block_cutaway_plain_cloud.jpg"><img src="assets/pitch/ai/P14b_ppr_block_cutaway_plain_cloud.jpg" width="270" alt="P14 with a plain cloud (Wi-Fi mark removed, because the box needs no building Wi-Fi)"></a><br><sub><b>P14b</b> · CONCEPT<br>P14 with a plain cloud (Wi-Fi mark removed, because the box needs no building Wi-Fi)</sub></td></tr>
<tr><td valign="top" width="280"><a href="assets/pitch/ai/P15_estate_12_lifts.jpg"><img src="assets/pitch/ai/P15_estate_12_lifts.jpg" width="270" alt="Six blocks and 12 lifts with health pins that match the demo kiosk"></a><br><sub><b>P15</b> · CONCEPT<br>Six blocks and 12 lifts with health pins that match the demo kiosk</sub></td><td valign="top" width="280"><a href="assets/pitch/ai/P16_why_5g.jpg"><img src="assets/pitch/ai/P16_why_5g.jpg" width="270" alt="Diagram: moves with the car, its own 5G SIM, no building Wi-Fi needed"></a><br><sub><b>P16</b> · CONCEPT<br>Diagram: moves with the car, its own 5G SIM, no building Wi-Fi needed</sub></td><td valign="top" width="280"><a href="assets/pitch/ai/P17_technician_phone_greenscreen.jpg"><img src="assets/pitch/ai/P17_technician_phone_greenscreen.jpg" width="270" alt="A technician's hand holding a phone with a green screen, for compositing"></a><br><sub><b>P17</b> · CONCEPT<br>A technician's hand holding a phone with a green screen, for compositing</sub></td></tr>
<tr><td valign="top" width="280"><a href="assets/pitch/ai/P17b_technician_phone_with_P0_alert.jpg"><img src="assets/pitch/ai/P17b_technician_phone_with_P0_alert.jpg" width="270" alt="P17 with the technician app's P0 alert screen placed in"></a><br><sub><b>P17b</b> · CONCEPT + SAMPLE DATA<br>P17 with the technician app's P0 alert screen placed in</sub></td><td valign="top" width="280"><a href="assets/pitch/ai/P18_lobby_screen_greenscreen.jpg"><img src="assets/pitch/ai/P18_lobby_screen_greenscreen.jpg" width="270" alt="A lobby wall screen with a green screen and an elderly man watching, for compositing"></a><br><sub><b>P18</b> · CONCEPT<br>A lobby wall screen with a green screen and an elderly man watching, for compositing</sub></td><td valign="top" width="280"><a href="assets/pitch/ai/P18b_lobby_screen_with_real_kiosk.jpg"><img src="assets/pitch/ai/P18b_lobby_screen_with_real_kiosk.jpg" width="270" alt="P18 with our real kiosk screen (U01) placed in"></a><br><sub><b>P18b</b> · CONCEPT + SIMULATED DATA<br>P18 with our real kiosk screen (U01) placed in</sub></td></tr>
<tr><td valign="top" width="280"><a href="assets/pitch/ai/P19_built_with_codebuddy.jpg"><img src="assets/pitch/ai/P19_built_with_codebuddy.jpg" width="270" alt="Diagram: our prompt, plan, code, test, deploy to the Pi, with "we review and approve each step""></a><br><sub><b>P19</b> · CONCEPT<br>Diagram: our prompt, plan, code, test, deploy to the Pi, with "we review and approve each step"</sub></td><td valign="top" width="280"><a href="assets/pitch/ai/P20_malaysia_map_scale.jpg"><img src="assets/pitch/ai/P20_malaysia_map_scale.jpg" width="270" alt="Malaysia map: pilot, then PPR flats and older condos, then 83,174 registered lifts"></a><br><sub><b>P20</b> · CONCEPT<br>Malaysia map: pilot, then PPR flats and older condos, then 83,174 registered lifts</sub></td></tr>
</table>

## Disclaimer

U-Lift is a hackathon prototype for AI NXT 2026. It is **not a U Mobile product** and is not endorsed by U Mobile. "U Mobile" and "ULTRA5G" are named only to describe the network U-Lift is designed for. The U Mobile logo is not used. The colours are inspired by u.com.my (see [DESIGN.md](DESIGN.md)).

U-Lift is a **monitoring and decision-support aid, not a certified lift safety device**. It never connects to the lift's controller or safety circuit. Chart data and screen contents marked "simulated" or "sample" are made up for the demo.
