# Kiosk v2 — plan

**Author:** CodeBuddy (Session 5, 2026-12-09). Plan only — no code changes.
**Status:** Approved by Khaled with three changes (phased build, revised credit estimate, login note). Ready to build.

## Goal

A commercial lift-monitoring kiosk for the Pi 5's 7-inch 800×480 touch screen,
that also looks right on a laptop or a TV. It shows every lift's live data, not
just the Pi lift. A server-side live simulator (off by default, `ULIFT_LIVE_SIM=1`)
keeps all lifts moving with SIMULATED rides so the kiosk never looks frozen.
The Pi box's heartbeat is real; its rides are simulated — the screen says so.

---

## 1. Layout sketch (800×480)

```
┌──────────────────────────────────────────────────────────────────┐
│ U-Lift  Lift performance    10/12 in service · 84 rides · 1 alert│ 34px header
│         PPR Sample Heights    SIMULATED DATA · Live · 14:32      │
├──────────────────────────────────────────────────────────────────┤
│ ■ P0 · Entrapment · B2 · between floors 11–12 · since 14:28      │ 28px (only if P0 open)
├───────────────────────┬──────────────────────────────────────────┤
│ BUILDING (12 lifts)   │ FOCUS: Block B · Lift 2                   │
│                       │ Grade C · 1.49× drift · ~12 days to fix   │
│ ┌──┐ ┌──┐ ┌──┐ ┌──┐  │ ┌──────────────────────────────────────┐ │
│ │A1│ │A2│ │B1│ │B2●│  │ │ drift trend + forecast (SVG)         │ │
│ ├──┤ ├──┤ ├──┤ ├──┤  │ │  ~12 days to fix-now                  │ │
│ │C1│ │C2│ │D1│ │D2│  │ └──────────────────────────────────────┘ │
│ ├──┤ ├──┤ ├──┤ ├──┤  │ Risk: Door rollers (1.52×) → "Schedule   │
│ │E1│ │E2│ │F1│ │F2│  │  door roller service within 12 days"      │
│ └──┘ └──┘ └──┘ └──┘  │ Box: ● Online · heard 8s ago · 46°C       │
│                       │ Rides today: 12 · last: 14:31 3→8 SIM    │
│ ┌──────────────────┐  │                                          │
│ │ Pi box (TEST-    │  │ ┌────────────┐ ┌────────────────────┐   │
│ │ REPLAY-L1)       │  │ │ Latest ride│ │ Event feed          │   │
│ │ ● Online         │  │ │ 14:31 B2   │ │ 14:31 B2 ride SIM   │   │
│ │ heard 3s ago     │  │ │ 3→8 SIM    │ │ 14:28 B2 P0 ●       │   │
│ └──────────────────┘  │ └────────────┘ │ 14:25 D1 grade D→C │   │
│                       │                │ 14:20 A2 ride REAL  │   │
│                       │                └────────────────────┘   │
└───────────────────────┴──────────────────────────────────────────┘
```

- Left column: ~210px — building tiles (4×3 grid, each ~48×56px with touch target ≥48px) + Pi box card below.
- Right column: ~580px — focus panel with trend chart, risk recommendation, box status, latest ride, event feed.
- Header: 34px. P0 banner: 28px (only when open). Feed strip at bottom of right panel: ~80px.
- Scales to any window via `transform: scale()` (existing approach, kept).

Dark theme (`?theme=dark`): background `#0B0B0B`, cards `#1A1A1A`, text `#E8E8E8`, orange accents kept. No white bands: the stage fills the viewport.

---

## 2. Components

### 2.1 Header
| Element | Source |
|---|---|
| Lifts in service x of y | `/api/kiosk/summary` → `lifts_total`, `lifts_in_service` (stopped=0) |
| Rides today | `/api/kiosk/summary` → `rides_today` (count of rides since midnight) |
| Open alerts | `/api/kiosk/summary` → `open_alerts` (P0 + P1 + P2 unresolved) |
| Next fix due | `/api/kiosk/summary` → `next_fix_days` (min `days_left` across non-null lifts) |
| SIMULATED DATA tag | static label (always shown — the demo data is simulated) |
| Live / Offline | from `UL.live.state` (existing WS) |
| Clock | `setInterval` 1 s (existing) |

### 2.2 Building tiles
Each tile shows: grade badge, status icon, short name (B2), drift ratio, last ride "2 min ago", rides today, mini sparkline. Tiles sorted by urgency (P0 → act_now → watch → sensor_offline → out_of_service → good). A tile pulses briefly when a new ride arrives for that lift (WS `ride` event triggers a CSS animation). The Pi's test lift (`TEST-REPLAY-L1`) is shown in a separate card below the building grid, labelled "Pi box", and is not counted as a building lift.

Touch: tapping a tile sets it as the focus lift and enters touch mode (auto-rotation pauses for 45 s).

### 2.3 Focus panel
Shows the tapped/auto-rotated lift:
- **Header:** Block · name, grade badge, drift ratio, days to fix-now.
- **Trend chart:** existing `UL.charts.trend()` SVG, scaled to panel width.
- **Risk recommendation:** top item from `risk_leaderboard` with a plain-language action: "Schedule door roller service within ~12 days" (from `days_left` + part label). Falls back to "No action needed" for grade A/B.
- **Box status:** online/offline, last heard, queue, temp — from `full.box`.
- **Rides today:** count + last ride summary (floors, time, SIM/REAL tag).
- **Latest ride detail:** floors, trip time, top speed, source (Pi box / rider), SIM/REAL.

### 2.4 Event feed
A scrolling list of the latest ~8 events across all lifts. Each row: time, lift short name, event type (ride, P0, grade change, box offline/back, work order), SIM or REAL tag. Source: `/api/kiosk/events?limit=20` (new endpoint, see §4).

### 2.5 Pi box card
Separate from building tiles. Shows: `TEST-REPLAY-L1`, box `replay-box`, online, last heard, queue, temp. Labelled "Pi box · SIMULATED rides" (its heartbeat is real from the systemd service; its rides are replay/simulated).

---

## 3. Auto mode and touch mode

- **Auto mode (default):** rotate focus through lifts, urgency-sorted (P0 first, then act_now, watch, sensor_offline, out_of_service, good), ~12 s each. An open P0 always takes over immediately with the red banner and stays until cleared.
- **Touch mode:** tapping any tile sets focus to that lift and pauses auto-rotation for 45 s. After 45 s with no touch, returns to auto mode.
- `?rotate=0` disables auto mode (stays on `?lift=` lift). `?rotate=12` sets 12 s (default).

---

## 4. Endpoints

### Existing (no changes)
| Endpoint | Used for |
|---|---|
| `GET /api/lifts` | Building tile list (all lifts with status) |
| `GET /api/lifts/:id/full` | Focus panel (trend, box, risk leaderboard, latest ride) |
| `GET /api/lifts/:id/rides?days=1` | Recent rides for focus lift |
| `WS /ws` | Live events (ride, p0, grade, box_offline, workorder, proof) |

### New endpoints

**`GET /api/kiosk/summary`** — one call instead of the kiosk making 3+ separate calls.
```json
{
  "building": "PPR Sample Heights",
  "lifts_total": 12,
  "lifts_in_service": 11,
  "rides_today": 84,
  "open_alerts": 3,
  "open_p0": 0,
  "next_fix_days": 12,
  "next_fix_lift": "SAMPLE-B-L2",
  "pi_lift": { "id": "TEST-REPLAY-L1", "box_id": "replay-box", "online": true, "last_heartbeat": "...", "queue_count": 0, "temp_c": 46.3 },
  "generated_at": "2026-12-09T14:32:00+08:00"
}
```
Implementation: single SQL query joining `lifts`, `boxes`, `rides` (today count), `alerts` (open count). The `pi_lift` field reads the box row for the `?box=` lift (default `TEST-REPLAY-L1`). No device key needed (human endpoint, like `/api/lifts`).

**`GET /api/kiosk/events?limit=20`** — recent events across all lifts for the feed.
```json
[
  { "time": "...", "lift_id": "SAMPLE-B-L2", "type": "ride", "simulated": true, "detail": "3→8" },
  { "time": "...", "lift_id": "SAMPLE-B-L2", "type": "p0", "simulated": true, "detail": "test" },
  { "time": "...", "lift_id": "SAMPLE-D-L1", "type": "grade", "simulated": true, "detail": "D→C" },
  { "time": "...", "lift_id": "SAMPLE-A-L2", "type": "box_offline", "simulated": false, "detail": null },
  { "time": "...", "lift_id": "SAMPLE-B-L2", "type": "workorder", "simulated": true, "detail": "WO-1043 draft" }
]
```
Implementation: queries `rides` (recent, for ride events), `alerts` (P0), `work_orders` (created recently), and compares current vs previous grades (stored in a small `grade_history` table or derived from `rides` timestamps). Simpler approach for v1: just show recent rides + open P0s + recent work orders, each as an event row. Each carries `simulated` from the ride/alert/ride that triggered it.

> **Commercial note:** both endpoints are read-only and need no key — fine for the demo. A commercial build would put them behind login (JMB/technician session or a kiosk-specific token), so a public screen can't read another building's data. The `/api/lifts` endpoint already has this same property (no key, demo-grade); these new endpoints match it.

**`GET /api/kiosk/lifts`** (optional optimization) — building tiles in one call with extra fields (rides today, last ride time, sparkline data). If the summary + `/api/lifts` is enough, skip this.

### Endpoint the kiosk no longer needs
The current kiosk calls `/api/lifts/:id/full` and `/api/lifts/:id/rides` for both the focus lift and the box lift on every refresh (up to 4 calls per 5 s cycle). The summary endpoint + a single `/full` call for just the focus lift cuts this to 2 calls per cycle.

---

## 5. Server-side live simulator (`ULIFT_LIVE_SIM=1`)

### Design
A new file `server/live_sim.js`, started by `index.js` when `process.env.ULIFT_LIVE_SIM === '1'`. It runs on a `setInterval` (every 30 s) and:

1. **Sends rides for every seeded lift** (except `TEST-REPLAY-L1` — the Pi sends that lift's rides itself). Ride rate depends on time of day:
   - 07:00–09:00 and 17:00–20:00: 3–6 rides per lift per 30 s tick (busy)
   - Other hours: 1–2 rides per lift per 30 s tick
   - Overnight (23:00–06:00): 0–1 rides per lift per tick
2. **Keeps boxes' heartbeats online** — the existing 10 s synthetic heartbeat sweeper in `index.js` already does this for seeded boxes. The live sim doesn't touch heartbeats directly.
3. **Creates realistic events** (randomly, ~1 per 5 min):
   - A box goes offline for 60 s (suppress its synthetic heartbeat, then restore).
   - The watch lift's door jolt creeps up by 5% (send a ride with slightly elevated `door_jolt`).
   - A grade A lift gets a slightly elevated `shake_rms` (still within normal, but the trend moves).
4. **Every ride is `simulated: 1`** — reuses `sim.simRide()` (existing helper). The AI processes each ride normally (`ai.processRide`), so grades, drift and forecasts update live.
5. **Never touches REAL baselines** — the AI already separates `sim` and `real` origins (see `ai.js:34`). Simulated rides only affect `sim` baselines. A real Pi box on `SAMPLE-B-L2` would still need its own 20 real rides before being graded against `real` baselines.
6. **Never writes to `TEST-REPLAY-L1`** — the simulator explicitly skips this lift ID.

### What it does NOT change
- AI rules, thresholds, grades — unchanged. The simulator uses the existing `ai.processRide` pipeline.
- API contract — no new hardware endpoints, no changes to existing ones.
- The demo endpoints (`/api/demo/*`) still work independently.
- The existing `syntheticBoxes` heartbeat sweeper — the live sim interacts with it only via `sim.suppressedBoxes` (same mechanism as `demoBoxOffline`).

### New env var
```
ULIFT_LIVE_SIM=1   # off by default; set in .env or on the command line
```

### Restart detection (kiosk auto-reload)
When the server restarts (new code deployed), the WS drops. The kiosk's existing `live.js` reconnects. On reconnect, the kiosk does a full `refresh()`. To make the kiosk reload itself completely when the server restarts with new code (so the Pi never needs touching):
- The server includes its start time in the WS `connected` message or a `/api/version` endpoint.
- The kiosk compares the version on reconnect; if different, `location.reload()`.
- Simpler: on WS reconnect after a drop longer than 2 s, just `location.reload()`. This is safe because the kiosk is stateless (all data comes from the server).

---

## 6. Files to change

### Server (new + edited)
| File | Change |
|---|---|
| `server/live_sim.js` | **New.** The live simulator (ULIFT_LIVE_SIM=1). Exports `start(lifts)`, `stop()`. |
| `server/index.js` | **Edit.** Add: `if (process.env.ULIFT_LIVE_SIM === '1') require('./live_sim').start();` after seed. Add: `GET /api/kiosk/summary`, `GET /api/kiosk/events`. Add: server start time to WS connected message or a version stamp. |
| `server/sim.js` | **Edit.** Export `simRide` (already internal — make it `module.exports.simRide`). No other changes. |

### Frontend (new + edited)
| File | Change |
|---|---|
| `public/kiosk/index.html` | **Rewrite.** New layout (header, P0 banner, building tiles + Pi box card, focus panel, event feed). Dark theme support (`?theme=dark`). No external libraries. |
| `public/kiosk/kiosk.js` | **Rewrite.** New components: summary fetch, tile grid with touch, auto-rotate with urgency sort, focus panel with risk recommendation, event feed, touch-mode 45 s timeout, auto-reload on server restart. Still vanilla JS, ≤1 update/s. |
| `public/kiosk/kiosk.css` (or inline `<style>`) | **New/rewrite.** Dark theme variables, tile styles (≥48px touch targets), pulse animation, no-white-band fill. |

### Not changed
- `server/ai.js` — no changes.
- `server/db.js` — no changes (maybe a `grade_history` table for event feed, but v1 can derive from rides).
- `server/seed.js` — no changes.
- `server/auth.js` — no changes.
- `public/shared/api.js` — no changes (reused as-is).
- `public/shared/live.js` — no changes (reused as-is).
- `public/shared/charts.js` — no changes (reused as-is; `trend()` and `sparkline()` called by new kiosk.js).
- `public/shared/theme.css` — no changes (kiosk v2 uses its own inline styles + CSS variables, so dark theme doesn't affect other pages).
- `public/manager/` — no changes.
- `public/tech/` — no changes.
- `public/resident/` — no changes.
- `public/passport/` — no changes.
- `edge/` — no changes.

---

## 7. Test plan

### Existing tests (must still pass)
- `npm test` (smoke, 38/38) — no changes to server endpoints used by tests.
- `npm run test:ai` (AI, 30/30) — no changes to `ai.js`.

### New tests for the live simulator
Add to `tests/smoke.js` or a new `tests/live_sim.test.js`:

1. **Off by default:** with `ULIFT_LIVE_SIM` unset, no rides are sent. `rides` table count unchanged after 30 s.
2. **On with ULIFT_LIVE_SIM=1:** rides appear for seeded lifts within 30 s.
3. **Every simulated ride has `simulated=1`:** query `SELECT simulated FROM rides WHERE time > <start>` — all 1.
4. **Never touches TEST-REPLAY-L1:** `SELECT COUNT(*) FROM rides WHERE lift_id='TEST-REPLAY-L1' AND time > <start>` — 0 (unless the Pi sent them).
5. **Never writes REAL baselines:** `SELECT COUNT(*) FROM baselines WHERE origin='real'` — unchanged after running the sim (unless a real Pi box is connected).
6. **Stops cleanly:** `live_sim.stop()` clears the interval; no more rides appear.
7. **Rate respects time of day:** mock the clock to 03:00 — ride count per tick is 0–1, not 3–6.

### New tests for kiosk endpoints
1. `GET /api/kiosk/summary` returns all fields with correct types.
2. `GET /api/kiosk/summary` `pi_lift` reflects the `?box=` lift's box status.
3. `GET /api/kiosk/events?limit=20` returns ≤20 events, newest first, each with `simulated` field.
4. Both endpoints work without `X-Device-Key` (human endpoints).

### Manual checks
1. Open `http://localhost:8080/kiosk/?theme=dark` on a laptop — dark background fills the window, no white bands.
2. Tap a tile — focus changes, auto-rotation pauses for 45 s.
3. With `ULIFT_LIVE_SIM=1`, tiles pulse as rides arrive; event feed updates.
4. Stop the server, restart — kiosk reloads itself.
5. On the Pi's 7-inch screen: readable from 2 m, touch targets ≥48 px.

---

## 8. Honesty rules (enforced)

- Every SIMULATED ride is `simulated: 1` in the DB → the kiosk shows the SIM tag. The live sim never sets `simulated: 0`.
- The Pi box's heartbeat is real (from `ulift-box.service`); its rides are SIMULATED (replay source). The Pi box card says "Pi box · SIMULATED rides · real heartbeat".
- The SIMULATED DATA tag stays in the header always (when any data is simulated, which is always true in the demo).
- The event feed tags each event SIM or REAL.
- The trend chart keeps its "Simulated data" label when the data is simulated (existing `charts.trend()` behaviour, preserved).

---

## 9. Commercial issues in the manager and technician dashboards (list only, no changes)

1. **"5G · Live" pill shows "5G" on any network.** The nav pill (`nav.js:30`) hardcodes "5G" regardless of the actual connection type. It should say "Live" or "Online" and only say "5G" when the phone's radio type is actually 5G. The `HANDOFF.md` "Still open" list already flags this.

2. **"PPR Sample Heights" is hardcoded.** The building name appears in the sidebar (`manager.js:29`) and kiosk. A commercial product would read it from the DB or config.

3. **"Downtime / month" is labelled "Sample" with hardcoded values.** The downtime chart (`manager.js:93,110`) shows fixed numbers (9.5, 8.0, 7.2, 4.1, 2.6 h) with a "Sample" tag. A commercial customer would expect real downtime data from their own lifts.

4. **WorkBuddy chat is a "demo stub".** The chat (`manager.js:313`) says "WorkBuddy demo stub" and has hardcoded suggestion chips referencing `SAMPLE-D-L1`. A commercial product would connect to a real LLM agent.

5. **"6-Step Demo" button is always visible.** The demo toggle in the nav bar (`nav.js:22`) is customer-facing. A commercial product would hide it or put it behind an admin login.

6. **"VERIFY REPAIR (DEMO)" label.** The tech dashboard (`tech.js:152`) labels the repair proof section "(DEMO)". A commercial product would drop the "(DEMO)" suffix.

7. **"Run P0 drill (SIMULATED)" button.** The tech dashboard (`tech.js:185`) has a SIMULATED P0 drill button visible to all users. A commercial product would hide this or make it admin-only.

8. **"ULTRA5G priority slice" section describes a SIMULATED design.** The 5G & Safety section (`manager.js:295`) says "SIMULATED as a design in the demo". A commercial customer would need real 5G integration evidence or the section removed.

9. **"Rider QR" rides labelled with "5G" in the source.** The ride source label (`manager.js:226`) says "Pi Box · 5G" for box rides. The 5G part is unverified — it should just say "Pi Box".

10. **"SIMULATED history for the demo" text on the trend chart.** The manager dashboard (`manager.js:197`) says "SIMULATED history for the demo" under the drift trend. A commercial customer with real sensors would not want "for the demo" on their dashboard.

11. **"Monday 8 AM · WorkBuddy weekly summary" card describes the feature rather than showing data.** The reports section (`manager.js:260-265`) describes what WorkBuddy does instead of showing an actual report. A commercial customer would expect to see or download the report.

12. **Resident app defaults to `SAMPLE-B-L2` / `LB-0212`.** The resident app (`resident.js:11`) hardcodes the demo lift. A commercial product would detect the user's building/lift from their account or QR scan.

---

## 10. Risks

| Risk | Mitigation |
|---|---|
| Live sim writes too many rides, bloating the DB on a long demo day | Cap: max 200 rides per lift per hour; add a `live_sim_purges` that deletes rides older than 7 days for seeded lifts if count > 5000. Or just document that `npm run demo:reset` clears it. |
| Live sim affects grades in a way that confuses the demo | The sim uses normal ride parameters (drift ~1.0×) for most lifts. Only the pre-seeded drift lifts (B2, D1) keep their existing drift. The sim does not inject extra drift. |
| Kiosk auto-reload causes a flash on the Pi screen | Reload only on WS reconnect after a drop >2 s. Normal WS reconnects (brief blips) don't trigger reload. |
| Touch on the Pi's 7-inch screen is unreliable | 48 px minimum touch targets (larger than the 40px tiles in v1). Test with the actual screen. |
| Dark theme breaks readability on the Pi screen | Test on the actual 7-inch display. Use high contrast (#0B0B0B bg, #E8E8E8 text, #FF7300 accents). |
| `live_sim.js` uses CPU on the Pi 5 | The sim runs on the **laptop** (the server), not the Pi. The Pi only runs the kiosk browser. No extra CPU on the Pi. |
| New endpoints add latency | `/api/kiosk/summary` is a single SQL query with joins. `/api/kiosk/events` is a `SELECT ... ORDER BY time DESC LIMIT 20`. Both are <5 ms on SQLite. |

---

## 11. Phased build and credit estimate

The build is split into three phases. Stop after each one and wait for Khaled's OK before starting the next.

### Phase A — server: live simulator + endpoints + tests
| Part | Credits |
|---|---|
| `server/live_sim.js` (simulator, ~80 lines) | ~30 |
| `server/sim.js` edit (export `simRide`) | ~3 |
| `server/index.js` edits (sim start + 2 endpoints + version stamp, ~40 lines) | ~25 |
| Tests for live sim + kiosk endpoints (add to `tests/smoke.js`) | ~30 |
| Run tests, fix issues | ~15 |
| **Phase A total** | **~100** |

### Phase B — kiosk page rewrite
| Part | Credits |
|---|---|
| `public/kiosk/index.html` (new layout + inline CSS, dark theme) | ~40 |
| `public/kiosk/kiosk.js` (rewrite: tiles, focus, feed, touch, auto-rotate, auto-reload) | ~80 |
| Test on laptop (dark theme, touch, live sim, offline, auto-reload) | ~25 |
| Fix issues found in testing | ~20 |
| **Phase B total** | **~165** |

### Phase C — Pi and commit
| Part | Credits |
|---|---|
| Copy updated files to the Pi (scp) | ~5 |
| Restart the kiosk on the Pi, verify on the 7-inch screen | ~15 |
| Fix any Pi-specific issues (readability, touch targets) | ~20 |
| `git add` + `git commit` (laptop repo) | ~10 |
| Update `CODEBUDDY_LOG.md` with Session 6 entry | ~10 |
| **Phase C total** | **~60** |

### Build total: ~325 credits (under the 600 budget)

This estimate is based on actual usage: Session 3 (copy to Pi + setup + service start) used 102 credits; Session 5 (read code + write plan) used 63. The kiosk rewrite in Phase B is the largest part — if it looks like it will go over ~200 credits I'll stop and tell you before continuing.

> The original "~19k" estimate was wrong: it confused output token counts with credits. Credits track API round-trips, not file size. A 200-line file written in one `write_to_file` call costs the same as a 20-line file.

---

## 12. What this plan does NOT do

- Does not change the AI, thresholds, grades or the existing API contract.
- Does not add new libraries (still vanilla JS, inline SVG, Express).
- Does not change the manager, technician, resident or passport pages.
- Does not change `edge/` or anything on the Pi in Phase A or B (Phase C copies the result and restarts the kiosk).
- Does not connect anything to a real lift.
- Does not remove or relabel any SIMULATED label.
- Does not add login to the new endpoints (demo-grade, like `/api/lifts`; noted for commercial build).
