# U-Lift Prototype — Build Spec (Plan mode)

**Goal:** a full working full-stack web prototype for the hackathon pitch, faithful to README.md, DESIGN.md and docs/, ready for real hardware (Raspberry Pi 5 box + ESP32-S3 room light/watch) and for a smooth guided 6-step judge demo.

> Everything follows [DESIGN.md](../DESIGN.md): light "everyday" theme, U Mobile-inspired white / orange / black. Green, yellow and red appear **only** where attention is needed — status pills (✓ Good / ▲ Watch / ● Act now / ✕ Out), risk levels, chart bands, P0 emergencies. No other bright or pastel colours. Font: Poppins. Radius: cards 16 px, pills 32 px.

---

## 1. Architecture overview

```text
Raspberry Pi 5 box ──(HTTPS + X-Device-Key)──┐
ESP32-S3 light/watch ──(polls GET /api/lifts/{id})─┤
                                                 ▼
┌─────────────────────────────────────────────────────┐
│ Node.js 20 + Express server (prototype/server/)     │
│  • REST API (/api/...)            • SQLite (better- │
│  • WebSocket /ws live push          sqlite3) DB     │
│  • AI engine (drift, grades,      • Demo simulators │
│    forecast, proof, part rules)   • Static frontend │
└──────────────────────┬──────────────────────────────┘
                       │ WS live events + polling fallback
        ┌──────────────┼──────────────┬────────────────┐
        ▼              ▼              ▼                ▼
   JMB dashboard   Technician app  Resident app   Lift Passport
   /manager        /tech           /resident      /p/{lift_code}
   (desktop web)   (mobile PWA)    (mobile PWA)   (public, no login,
                                                   EN / BM / 中文)
```

**Stack choices (hackathon-simple, no build step):**

| Layer | Choice | Why |
|---|---|---|
| Backend | Node 20 + Express 4, `better-sqlite3`, `ws` | One file DB, instant setup, runs anywhere (laptop now, Tencent Cloud Lighthouse later) |
| Frontend | Vanilla HTML/CSS/JS per app, shared `theme.css` + `live.js` | Zero build tooling; CodeBuddy can iterate fast; easy offline fallback |
| Realtime | WebSocket `/ws`, auto-fallback to 5 s polling, then cached offline mode | Judges see "about 2 s" live rides; demo survives venue Wi-Fi hiccups |
| Auth | `X-Device-Key` header for hardware endpoints (env var `DEVICE_KEY`); human UIs open (demo-grade) | Matches the hardware contract; keeps the demo friction-free |
| i18n | `i18n.js` dictionary, 3 languages: `en`, `ms`, `zh` (no Tamil per scope cut) | Lift Passport language switcher EN / BM / 中文 |
| Charts | Inline SVG chart helpers (no chart lib) | Matches DESIGN.md chart rules, zero deps |

**Realtime + offline fallback (three-tier):**
1. **Live:** WS events push new rides, alerts, grade changes, P0s to every open view in <2 s.
2. **Degraded:** if WS drops, each view silently polls its GET endpoints every 5 s. An amber "Reconnecting…" dot shows in the header (no red, not an emergency).
3. **Offline fallback:** if the server is unreachable entirely, each view renders the last cached state from `localStorage` and shows a banner: **"OFFLINE — showing last synced data (cached)"**. Forms/actions queue locally and flush on reconnect. The demo bar explicitly labels this mode.

**Folder layout:**

```text
prototype/
├── SPEC.md                  ← this file
├── .env.example             ← DEVICE_KEY, PORT, DB path
├── server/
│   ├── index.js             ← Express app + WS server + static hosting
│   ├── db.js                ← schema init, queries, seed helpers
│   ├── ai.js                ← drift, grading, part rules, forecast, proof
│   ├── auth.js              ← X-Device-Key middleware
│   ├── seed.js              ← sample building "PPR Sample Heights", 12 lifts
│   ├── sim.js               ← demo simulators (rush replay, wear replay, fake fix)
│   └── hardware-notes.md    ← payload contract for the Pi 5 / ESP32-S3 teammate
├── public/
│   ├── shared/
│   │   ├── theme.css        ← DESIGN.md tokens (single source of truth)
│   │   ├── api.js           ← fetch wrappers + offline cache + queue
│   │   ├── live.js          ← WS connect → polling → cached fallback
│   │   ├── i18n.js          ← EN / BM / 中文 dictionaries
│   │   ├── charts.js        ← SVG trend + before/after bars (status bands)
│   │   └── demo-bar.js      ← the guided 6-step demo bar (injected everywhere)
│   ├── manager/index.html   ← JMB dashboard
│   ├── tech/index.html      ← technician dashboard (jobs, P0 overlay, proof)
│   ├── resident/index.html  ← rider-mode app
│   └── passport/index.html  ← public QR Lift Passport (/p/{lift_code})
└── tests/smoke.js           ← AI tests: rush hour, start-up spike, dead sensor, fake repair
```

---

## 2. Database schema (SQLite)

Core tables the user asked for — **rides, alerts, boxes, work_orders** — plus the supporting tables needed by the screens.

```sql
-- LIFTS ─────────────────────────────────────────────
lifts (
  id            TEXT PRIMARY KEY,     -- 'SAMPLE-B-L2'
  building      TEXT,                 -- 'PPR Sample Heights'
  block         TEXT,                 -- 'B'
  name          TEXT,                 -- 'Lift 2'
  lift_code     TEXT UNIQUE,          -- 'LB-0212' (QR passport code)
  floors        INTEGER,
  grade         TEXT DEFAULT 'A',     -- A..E (computed, cached here)
  status        TEXT DEFAULT 'good',  -- good|watch|act|out|p0
  serves_oku    INTEGER DEFAULT 0,    -- elderly/OKU units served
  sibling_id    TEXT,                 -- the other lift in the block
  last_ride_at  TEXT                  -- for "out of service" detection
)

-- BOXES (the Pi 5 on the car roof) ──────────────────
boxes (
  id            TEXT PRIMARY KEY,     -- 'box-b-l2'
  lift_id       TEXT REFERENCES lifts(id),
  fw            TEXT,                 -- firmware version, from heartbeat
  power         TEXT,                 -- 'mains'|'battery'
  battery_pct   INTEGER,
  temp_c        REAL,
  last_seen_at  TEXT,                 -- updated by every heartbeat & ride
  online        INTEGER DEFAULT 0     -- 0 if quiet > 30 s (swept every 10 s)
)

-- RIDES ─────────────────────────────────────────────
rides (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  lift_id       TEXT REFERENCES lifts(id),
  source        TEXT,                 -- 'box' | 'rider'
  time          TEXT,                 -- ISO 8601
  from_floor    INTEGER,
  to_floor      INTEGER,
  trip_s        REAL,
  top_speed_mps REAL,
  start_jerk    REAL,
  stop_jolt     REAL,
  shake_rms     REAL,
  door_open_s   REAL,
  door_close_s  REAL,
  door_jolt     REAL,
  door_sound_db REAL,
  busy          INTEGER,              -- 1 during 7–9 AM / peak windows
  simulated     INTEGER DEFAULT 0     -- every REAL/SIMULATED label reads this
)

-- BASELINES (the lift's own normal, per busy/quiet) ──
baselines (
  lift_id       TEXT,
  busy          INTEGER,              -- 0 quiet, 1 busy
  metric        TEXT,                 -- 'door_jolt', 'start_jerk', ...
  normal        REAL,                 -- median of the learning window
  PRIMARY KEY (lift_id, busy, metric)
)

-- ALERTS ────────────────────────────────────────────
alerts (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  lift_id       TEXT REFERENCES lifts(id),
  level         TEXT,                 -- 'P0' | 'P1' | 'P2'
  finding       TEXT,                 -- human-readable, e.g. 'Door jolt rising'
  likely_part   TEXT,                 -- from pattern→part rules
  days_left     REAL,
  drift_ratio   REAL,                 -- 1.0 = normal
  evidence_rides INTEGER,
  created_at    TEXT,
  resolved_at   TEXT                  -- NULL = open
)

-- WORK ORDERS ───────────────────────────────────────
work_orders (
  id            TEXT PRIMARY KEY,     -- 'WO-1043'
  lift_id       TEXT REFERENCES lifts(id),
  alert_id      INTEGER REFERENCES alerts(id),
  part          TEXT,
  slot          TEXT,                 -- 'Thu 2-4 AM (quietest)'
  status        TEXT DEFAULT 'draft', -- draft|approved|fixed|verified|held
  approved_by   TEXT,
  created_at    TEXT,
  updated_at    TEXT
)

-- REPAIR PROOFS ─────────────────────────────────────
repair_proofs (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  work_order_id TEXT REFERENCES work_orders(id),
  before_ratio  REAL,
  after_ratio   REAL,                 -- NULL until the check finishes
  rides_checked INTEGER DEFAULT 0,    -- counts to ~40 rides after 'fixed'
  result        TEXT                  -- 'pending'|'verified'|'held'
)

-- REPORTS (Lift Passport voice/text problem reports) ─
reports (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  lift_id       TEXT,
  lang          TEXT,                 -- 'en'|'ms'|'zh'
  text          TEXT,
  created_at    TEXT
)

-- NOTICES (resident notices drafted by the WorkBuddy stub) ─
notices (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  block         TEXT,
  work_order_id TEXT,
  body_en       TEXT, body_ms         TEXT, body_zh TEXT,
  sent_at       TEXT
)
```

Indexes: `rides(lift_id, time)`, `alerts(lift_id, resolved_at)`, `boxes(lift_id)`, `work_orders(status)`.

---

## 3. API contract

### 3.1 Hardware endpoints (Pi 5 box + ESP32-S3) — `X-Device-Key` required

All four require header `X-Device-Key: $DEVICE_KEY` (server env var). Missing/wrong key → `401 { "error": "bad device key" }`. Payloads are exactly what the teammate's firmware will send/expect; no schema drift between docs and code.

| Method | Path | Caller | Body / Response |
|---|---|---|---|
| `POST` | `/api/rides` | Pi 5 box (`source:"box"`), rider app (`source:"rider"`, no key — web UI rate) | Body = the 1 KB ride summary from hardware.md §5 (`lift_id, source, time, from_floor, to_floor, trip_s, top_speed_mps, start_jerk, stop_jolt, shake_rms, door_open_s, door_close_s, door_jolt, door_sound_db, busy, box{power,battery_pct,temp_c,fw}`). Response `201 {id, grade, status}`. Side effects: stores ride, refreshes box `last_seen_at`, runs AI re-grade, broadcasts `ride` WS event. |
| `POST` | `/api/alerts/p0` | Pi 5 box (edge entrapment check) | Body `{lift_id, between_floors:[11,12], car_power:"on", phones_in_car:1, own_alarm:false, time}`. Response `201 {id}`. Side effects: inserts P0 alert, sets lift `status='p0'`, broadcasts `p0` WS event instantly (technician full-screen overlay + manager banner). |
| `POST` | `/api/heartbeat` | Pi 5 box, every 10 s | Body `{box_id, lift_id, power, battery_pct, temp_c, fw}`. Response `200 {online:true, server_time}`. Side effect: updates `boxes.last_seen_at`, `online=1`. A server sweeper runs every 10 s: any box with `last_seen_at` older than **30 s** → `online=0` + broadcast `box_offline` event. The UI then reads "Sensor offline — lift OK per N rider rides" when rider rides exist (the dead-sensor case), never "lift down". |
| `GET` | `/api/lifts/{id}` | ESP32-S3 room light/watch, Pi screen | Compact device view: `{id, name, block, grade, status, drift_ratio, days_left, p0_active, box_online, server_time}`. ESP32 maps grade→LED colour (A/B green, C amber, D red, E dark/off) and P0→fast blink. Pi screen shows grade letter + status word. Kept tiny (<300 bytes) so the microcontrollers parse it with ArduinoJson easily. |

### 3.2 Human UI endpoints (no key; demo-grade open)

| Method | Path | Used by | Does |
|---|---|---|---|
| `GET` | `/api/lifts?building=…` | Manager | All lifts with grade, status, box_online, open alerts |
| `GET` | `/api/lifts/{id}/full` | Manager/tech detail | Grade, 30-day trend (daily drift per metric), forecast, baseline, open work orders, proof |
| `GET` | `/api/lifts/{id}/rides?days=30` | Charts | Raw ride rows for trend charts |
| `GET` | `/api/workorders?status=…` | Tech/manager | Job list |
| `POST` | `/api/workorders/{id}/approve` | Technician (+ WorkBuddy stub after human confirm) | status → `approved` |
| `POST` | `/api/workorders/{id}/fixed` | Technician | status → `fixed`, creates a `pending` repair proof; AI then watches next ~40 rides |
| `GET` | `/api/workorders/{id}/proof` | Tech, passport | before vs after ratios, verified/held |
| `POST` | `/api/reports` | Passport | Voice/text problem report (stores text + lang) |
| `GET` | `/api/passport/{lift_code}` | Passport page | Public-safe bundle: grade, status, fix booked (slot), last repair + verified?, rider-ride count. No internal fields. |
| `GET` | `/api/overview` | Manager | KPI row: counts good/watch/act/out + downtime-per-lift sample series |
| `GET` | `/api/decisions` | Manager | "Needs a decision" table rows |
| `GET` | `/api/notices?block=…` | Resident app | 3-language notices |
| `POST` | `/api/chat` | WorkBuddy-style chat on manager + "Ask why?" on tech | Rule-based responder over live DB (see §5.3) |

### 3.3 Demo control endpoints (used only by the demo bar)

| Method | Path | Does |
|---|---|---|
| `POST` | `/api/demo/rush` | Sim ②: replays 50 busy 8 AM rides on Lift B2 (all `simulated=1`) — grade must stay A/B ("load-adjusted") |
| `POST` | `/api/demo/wear` | Sim ④: plays 10 days of rising `door_jolt` on Lift B2 → drift crosses 1.3× (▲ Watch, P2 alert) then 2.0× (● Act now, P1 alert + drafted WO-1043 + notice) |
| `POST` | `/api/demo/fakefix` | Sim ⑤: marks WO "fixed" while readings stay ≥1.3× → proof result `held`; then a second call injects good rides → `verified`, payment "Released" |
| `POST` | `/api/demo/reset` | Clears simulated rides/alerts, restores Lift B2 to its pre-demo state (idempotent — demo can restart cleanly) |

Steps ① (live ride), ③ (unplug box) and ⑥ (P0 TEST) are **REAL** — they arrive through the hardware endpoints themselves; no demo endpoint needed.

### 3.4 WebSocket `/ws`

Client → server: `{type:"subscribe"}`. Server → client events:

```json
{ "type": "ride",        "data": { lift_id, grade, status, drift_ratio, source, simulated } }
{ "type": "p0",          "data": { alert_id, lift_id, between_floors, car_power, phones_in_car, own_alarm, started_at } }
{ "type": "grade",       "data": { lift_id, grade, status, drift_ratio, days_left } }
{ "type": "box_offline", "data": { box_id, lift_id, rider_rides_24h } }
{ "type": "workorder",   "data": { id, status } }
{ "type": "proof",       "data": { work_order_id, result, before_ratio, after_ratio } }
```

---

## 4. AI logic (`server/ai.js`) — demo-simple, faithful to docs/ai-and-5g.md

1. **Learn normal** — for each lift, baseline = median per metric per busy/quiet bucket over stored rides. Seed ships with pre-computed baselines so the demo starts "learned".
2. **Spot drift** — daily mean of each metric ÷ its baseline = ratio (1.0× = normal). Lift drift = max ratio across metrics (worst signal wins).
3. **Agreement check** — before raising P2/P1: require box-source *and* rider-source rides both drifting in the last 24 h, and the sibling lift *not* drifting. (Seed gives every lift rider rides so this passes in the demo; the rule is in the code and tested.)
4. **Pattern → part rules** —

   | Condition (on drifted metrics) | Likely part |
   |---|---|
   | `door_open_s`/`door_close_s` up **and** `door_jolt` up **and** `door_sound_db` up | Door hanger rollers / track |
   | Door reopen events up (derived from `door_close_s` outliers) | Door contacts / safety edge |
   | `start_jerk` rising ≥3 consecutive days | Brake / brake switch |
   | `stop_jolt` up + re-levelling flag | Levelling / drive tuning |
   | `shake_rms` up only on some floors | Guide shoes / rail joint |
   | `trip_s` up | Motor / drive |

5. **Forecast** — least-squares line through the last 14 daily drift points; `days_left` = days until the line hits 2.0×. Only reported when slope > 0.
6. **Grades** — A <1.15× · B 1.15–1.3× · C 1.3–2.0× (▲ Watch, auto-P2) · D ≥2.0× or forecast ≤7 days (● Act now, auto-P1 + draft work order) · E = stopped/no rides in 24 h (✕ Out of service). Grade changes broadcast as `grade` events.
7. **Impact rank** — score = (1 + oku_units/50 + is_last_working_lift·2) ÷ max(days_left,1). Drives the "Needs a decision" ordering and the WorkBuddy chat's "which lift first" answer.
8. **Repair proof** — when a WO is marked `fixed`, collect the next 40 rides; mean drift <1.15× → `verified` (JMB payment "Released"); ≥1.3× → `held` (sign-off held). Between → keep collecting.
9. **Three "looks bad but isn't" guards** —
   - *8 AM rush:* busy rides compare against the **busy** baseline → grade stays ✓ Good; UI pill labelled "load-adjusted". *(Demo step ②)*
   - *First ride of the day:* a start-jerk outlier on the day's first ride is ignored unless the 7-day trend is also rising. *(unit test)*
   - *Box silent:* heartbeat timeout → `boxes.online=0`; if rider rides in the last 24 h ≥5, lift status stays good and the UI reads "Sensor offline — lift OK per N rider rides". *(Demo step ③)*
10. **P0 entrapment** — raised by the Pi's edge logic and accepted verbatim at `POST /api/alerts/p0`; server side it opens a P0 alert, flips status to `p0`, pushes the `p0` WS event and starts the elapsed timer. *(Demo step ⑥)*

`tests/smoke.js` asserts the four AI-evidence cases: rush hour stays good, start-up spike ignored, dead sensor ≠ lift down, fake fix held then verified.

---

## 5. Pages & UX (all light theme, Poppins, DESIGN.md tokens via `theme.css`)

### 5.1 Manager (JMB) — `/manager` (desktop-first)
Matches `assets/screens/manager.png`:
- **KPI row:** lifts ✓ good / ▲ watch / ● act now / ✕ out of service + downtime/lift (month). Tiles are big-number KPI tiles; only the watch/act/out tiles carry status colours.
- **All lifts grid:** 12 lift cards, grade letter pill + status pill. Live: grade pills flip instantly on `grade` events. Click → drill-down panel with the 30-day drift trend chart (status bands ✓/▲/●, grey baseline at 1.0×, dashed forecast "reaches fix-now in ~10 days", "Simulated data" label where seeded).
- **Downtime chart:** orange bars Jul–Nov, labelled "sample".
- **Needs a decision:** table — Lift · What the AI found · Time left · Who is affected · Status pill (Awaiting approval / Technician on site / Approved / Verified). Fed by `/api/decisions`, live-updates on `workorder` events.
- **WorkBuddy chat panel:** stubbed agent UI (orange header "U-Lift Ops"). Free-text input + suggested chips ("Which lift needs attention this week, and why?", "Approve WO-1043", "Show evidence"). Backed by `POST /api/chat` — rule-based answers computed from the live DB; "Approve" triggers `workorders/{id}/approve` only after the user taps the inline Approve button (human-in-the-loop, per docs).

### 5.2 Technician — `/tech` (mobile PWA)
Matches `assets/screens/technician.png`:
- **Jobs list:** cards per open work order/alert — status pill, lift, finding, mini sparkline of the drift trend, evidence ("214 rides agree"), time left, best slot (quietest hour), impact (elderly/OKU units). Primary orange button **Approve work order**, secondary outline button **Ask WorkBuddy "why?"** (opens the same chat stub, scoped to that lift).
- **P0 full-screen overlay** (dark red `--ul-act` background, white text): "P0 · POSSIBLE ENTRAPMENT" pill, lift name, "Stopped between floors 11 and 12", live mm:ss timer ticking from `started_at`, car power / phones in car / own-alarm rows, buttons: **Talk to the car** (white pill), **I'm on my way**, **Call Bomba (999)** (outline). Driven live by the `p0` WS event; dismisses with a "Resolved — mark resolved" action that calls the alert-close endpoint. **This is the one place the design goes full-alert.**
- **Repair proof:** work done card, before vs after bars (red before ≥1.3×, green after ≤1.02× per mockup, baseline caption "1 = this lift's normal"), ✓ Verified / Held pill, "JMB payment: Released/Held" row, and the held-explanation note. **Mark fixed** button posts `/fixed`.

### 5.3 Resident app — `/resident` (mobile PWA)
Matches `assets/screens/residents.png` (left phone):
- Rider-mode toggle (orange switch).
- "Ride checked ✓" highlight card (orange tint) after each submitted ride — "Thanks! Your ride helped check this lift. N rides this week." (REAL when rider mode is on; the phone sends `source:"rider"` rides to `/api/rides`.)
- **Lifts in Block B** list: name, grade, one-line finding, status pill.
- **Hold to report a problem** primary button (press-and-hold 1.5 s → POST /api/reports).
- PDPA note in muted text. Bottom tab bar: Home · Lifts · Report · Me (Home active, orange).

### 5.4 Lift Passport — `/p/{lift_code}` (public, no login)
Matches `assets/screens/residents.png` (middle phone):
- Language chips: **EN / BM / 中文** (3 languages only; `i18n.js` dictionary; default EN, persists in localStorage).
- Big grade tile: giant letter on grade-coloured rounded square + status word + one-line plain-language finding.
- **Fix booked** card (when an approved WO exists): "Thu 10 Dec, 2–4 AM. Please use Lift 1 during that time."
- **Last repair** card: date + "✓ Verified by U-Lift (46 rides back to normal)" — pulled from `/api/passport/{code}`.
- **Hold to report by voice** primary button (Web Speech API where available, text fallback; stores `lang` with the report).
- "Stuck in the lift?" highlight card: "Press the alarm button. U-Lift has already alerted the technician." (appears in stronger form when a P0 is active.)
- Disclaimer footer per DESIGN.md §8. QR codes for the demo point here (`/p/LB-0212`).

### 5.5 WorkBuddy chat content rule (both surfaces)
Rule-based responder over the live DB, not a real LLM — label it "WorkBuddy (demo stub)" in the UI so judges aren't misled:
- "Which lift…why?" → ranks by impact score, answers with trend/evidence/part/days-left and offers to draft the WO (calls the draft flow).
- "Approve" → only fires after the human taps the inline confirmation button.
- "Send notice" → generates 3-language notice rows into `notices` and shows them in the chat (mirrors the Telegram mockup).

---

## 6. Guided 6-step demo bar (`shared/demo-bar.js`)

A fixed bar injected at the bottom of every view (can be collapsed to a chip). Designed to walk judges through [docs/demo-and-pitch.md](../docs/demo-and-pitch.md) §1 without fumbling:

```
[◀] Step 3 / 6 · REAL · "What if the box itself dies?"        [▶ Next]
     ▢ Do it: unplug the box now…
     Status: waiting for box_offline event…  →  ✓ "Sensor offline — lift OK per 37 rider rides"
```

- **Per step config** `{n, mode:'REAL'|'SIM', script, action, verify}` — the mode chip is a strong pill: `REAL` = ink-black pill, `SIM`/`SIMULATED` = outline pill (avoids green/red misuse; wording always spelled out).
- **Step map:**
  1. **REAL** — prompt to ride with the box; bar listens for a `ride` event with `source:'box', simulated:0` and shows the fingerprint card (trip G→12, 31.4 s, shake etc.) live.
  2. **SIM** — button fires `/api/demo/rush`; verifier asserts grade stays A/B and displays the "load-adjusted" pill.
  3. **REAL** — waits for `box_offline`; shows rider-rides count. *(Hardware: stop the Pi heartbeat script / unplug.)*
  4. **SIM** — button fires `/api/demo/wear`; verifier walks the grade changes A→C (▲ Watch, P2) then D (● Act now, P1), shows drafted WO-1043 + the 3-language notice in the manager chat panel.
  5. **SIM** — button fires `/api/demo/fakefix`; verifier shows **Held**, then second phase → ✓ Verified, payment Released (repair proof view).
  6. **REAL** — waits for `p0` event; shows elapsed time-to-alert (target <2 s); jumps the technician view into the full-screen P0 overlay. *(Hardware: hold TEST 3 s on the box.)*
- **Reset button** → `/api/demo/reset`, restores clean state; the whole demo is re-runnable.
- Every ride row and chart in every view carries a `REAL` or `SIMULATED` tag driven by `rides.simulated` — non-negotiable judge honesty, per the README disclaimer.
- The bar also shows the live-link status dot (Live / Reconnecting / Offline-cached) from §1.

---

## 7. Seed data (`server/seed.js`)

- Building "PPR Sample Heights", 6 blocks × 2 lifts = 12 lifts (A1, A2, B1, B2, C1, C2, D1, D2, E1, E2, F1, F2), each with a `lift_code` (LB-0201…), sibling links, `serves_oku` (D2: 22 units; B2: 38 units), floors 12–20.
- Pre-computed baselines per lift (busy + quiet buckets).
- 30 days of historical rides per lift (mostly box source, some rider source), flagged `simulated=1` — enough for trend charts and medians.
- Starting state mirrors the mockups: B2 ▲ Watch (grade C, door-roller drift 1.5×), D1 ● Act now (grade D, start-jerk/brake, ~4 days left, WO-1043 drafted), F1 ✕ Out of service, A2 recently verified repair (WO-1042, before 1.55× → after 1.02×, 46 rides).
- `boxes` rows for all 12 lifts; only the demo box (B-L2) is driven by real heartbeats — the rest are seeded as online with synthetic heartbeats in the sweeper loop (marked SIM in UI).
- Sample notices + downtime monthly series (Jul 9.5, Aug 8, Sep 7.2, Oct 4.1, Nov 2.6 h).

---

## 8. Hardware contract for the teammate (`server/hardware-notes.md`)

A short doc we hand to the Pi/ESP32 builder:
- `DEVICE_KEY` value lives in `.env` (`DEVICE_KEY=ulift-demo-key`, override in deploy); firmware reads it from its own config — never hardcode in committed firmware.
- Exact JSON payloads for `POST /api/rides`, `POST /api/alerts/p0`, `POST /api/heartbeat` (10 s cadence; server flags offline at 30 s silence) and the tiny `GET /api/lifts/{id}` response for the ESP32-S3 room light/watch and the Pi screen.
- LED mapping on the ESP32: A/B → green, C → amber, D → red, E → off, P0 → fast red blink. *(Status colours belong to the physical indicator — same rule as the UI.)*
- Buffer-and-resend when offline (SQLite buffer on the Pi, per hardware.md §5).

---

## 9. Environment & runbook

```bash
cp prototype/.env.example prototype/.env    # DEVICE_KEY, PORT=8080, DB_FILE
cd prototype && npm install                 # express, better-sqlite3, ws
npm run seed                                # node server/seed.js
npm start                                   # node server/index.js
# → http://localhost:8080/manager  /tech  /resident  /p/LB-0212
```

`.env.example`:
```
PORT=8080
DEVICE_KEY=ulift-demo-key
DB_FILE=./ulift.db
SEED_ON_START=true
```

---

## 10. Build order (scope guard, from docs/app-and-dashboard.md §3)

| Step | Deliverable | Depends on |
|---|---|---|
| **1** | `theme.css`, `db.js` schema, `seed.js`, Express skeleton serving the 4 apps | — |
| **2** | Hardware endpoints (rides, p0, heartbeat + 30 s sweeper, device view) + `X-Device-Key` auth | 1 |
| **3** | `ai.js`: baselines, drift, grades, part rules, forecast, proof + grade/alert side effects | 2 |
| **4** | WS `/ws` + `live.js` three-tier fallback (live → polling → cached) + offline banner | 2 |
| **5** | Manager dashboard (KPIs, grid, trend drill-down, decisions, chat stub) | 3, 4 |
| **6** | Technician app (jobs, P0 overlay, repair proof) | 3, 4 |
| **7** | Resident app + Lift Passport + i18n (EN/BM/中文) | 3, 4 |
| **8** | Simulators + demo bar (6 steps, REAL/SIM labels, reset) | 5–7 |
| **9** | `tests/smoke.js` AI evidence tests (rush, spike, dead sensor, fake fix) | 3, 8 |
| **10** | `hardware-notes.md` hand-off doc + QR codes + final polish pass vs DESIGN.md | all |

**Must vs should:** steps 1–5 + 8–9 are the demo-critical path (live ride → fingerprint, the three no-false-alarm cases, wear→work order, repair proof). Steps 6–7 (P0 overlay, passport languages) complete the pitch but the demo survives without polish there.

---

## 11. Design compliance checklist (verify at step 10)

- [ ] CSS tokens exactly from DESIGN.md §1 (no ad-hoc hex); orange never used for danger.
- [ ] Status always icon + word (✓ Good / ▲ Watch / ● Act now / ✕ Out), never colour alone.
- [ ] Green/yellow/red only on status pills, risk levels, chart bands, the P0 overlay, and the ESP32 indicator.
- [ ] Primary buttons: `--ul-orange-deep` fill, white bold label ≥19 px, 32 px pill; secondary: white + orange outline.
- [ ] Charts: single orange series, grey 1.0× baseline, status bands named on-chart, dashed forecast, "Simulated data" label; no double y-axes, no rainbow, no 3D.
- [ ] Small orange text uses `--ul-orange-text` (#B84E00), never #FF7300 on white.
- [ ] Muted #757575 only on white; body colour on grey backgrounds.
- [ ] "REAL" / "SIMULATED" tags on every ride, chart and screen state.
- [ ] Footer disclaimer: *"Hackathon prototype for AI NXT 2026. Not an official U Mobile product."*
