# Apps and dashboard

What to build for each user, the data behind it, and how WorkBuddy plugs in. The mock-ups in `assets/screens/` are the brief. Build them with CodeBuddy and follow [DESIGN.md](../DESIGN.md).

[← Back to README](../README.md)

---

## 1. Who uses what

| User | Surface | Main job |
|---|---|---|
| **Resident / rider** | Mobile web app (PWA) + Lift Passport page | Know whether the lift works; help check it; report problems |
| **Technician** | Mobile web app | Approve the fix, respond to emergencies, prove the repair |
| **Building manager (JMB / DBKL)** | Web dashboard + Telegram (WorkBuddy) | See every lift, decide, pay only for proven repairs |

## 2. Screens

What the dashboard shows from the Pi box (heartbeat, rides tagged REAL or SIMULATED, latest ride against its own normal, P0): [hardware-integration.md §5](hardware-integration.md#5-what-the-website-shows).

### Residents

<img src="../assets/screens/residents.png" alt="Resident screens" width="100%">

| Screen | Must show | Actions |
|---|---|---|
| **Home (rider mode)** | Rider-mode switch · "Ride checked ✓" after each ride · lifts in my block with status pills | Hold to report a problem (voice) |
| **Lift Passport** (opens from the QR sticker, no login) | Big grade letter + status word · fix booked (when, which lift to use instead) · last repair and whether it was verified · "Stuck? Press the alarm; U-Lift has already alerted the technician" | Language EN / BM / 中文 / தமிழ் · Hold to report by voice |
| **Building chat** (Telegram, sent by WorkBuddy) | Maintenance notice in 4 languages | Reply **HELP** for stair or wheelchair help |

### Technician

<img src="../assets/screens/technician.png" alt="Technician screens" width="100%">

| Screen | Must show | Actions |
|---|---|---|
| **Job card** | Status · lift · likely part · small trend line · evidence ("214 rides agree") · time left · best slot (quietest hour) · impact (elderly/OKU units) | **Approve work order** · Ask WorkBuddy "why?" |
| **P0 alert** (full screen, dark red) | "Possible entrapment" · lift · between which floors · timer · car power · phones in the car · whether the lift's own alarm was pressed | Talk to the car (pilot) · I'm on my way · Call Bomba (999) |
| **Repair proof** | Work done · before vs after bars (1.0× = normal) · Verified ✓ or Held · JMB payment status | Mark fixed |

### Building manager

<img src="../assets/screens/manager.png" alt="JMB dashboard" width="100%">

| Area | Must show |
|---|---|
| **KPI row** | Lifts good / watch / act now / out of service · downtime per lift this month |
| **All lifts grid** | Every lift with grade + status pill. Click through to the lift's trend chart. |
| **Downtime chart** | Hours per lift per month (label "sample" in the demo) |
| **Needs a decision** | Lift · what the AI found · time left · who is affected · status (Awaiting approval / Approved / Verified) |
| **WorkBuddy chat** | "Which lift needs attention this week, and why?" → answer + draft work order → Approve / Show evidence |

## 3. Build order (scope guard)

| Priority | Feature |
|---|---|
| **Must** | Live ride → fingerprint on the dashboard · the three "looks bad but isn't" cases · one wear trend → approved work order · repair proof |
| **Should** | P0 entrapment alert · resident notice in 3–4 languages · WorkBuddy weekly report |
| **Could** | Lift Passport voice reports · "stranded mode" (alert registered elderly/OKU residents and ask neighbours to help) · intercom. Mention these in the pitch even if they are not built. |

## 4. Data model

```text
Building ─┬─ Block ─── Lift ─┬─ Box (the Pi on its roof)
          │                  ├─ Ride        (one per trip, from the box or a rider)
          │                  ├─ Baseline    (the lift's normal per trip type and busy/quiet)
          │                  ├─ Alert       (P0 entrapment, P1 act now, P2 watch)
          │                  └─ WorkOrder ── RepairProof
          └─ Resident (opt-in: language, floor, needs-help flag) ── Notice
```

| Entity | Key fields |
|---|---|
| **Lift** | `id`, `block`, `name`, `floors`, `grade` (A–E), `status`, `serves_elderly_oku` (unit count), `sibling_lift_id` |
| **Ride** | `lift_id`, `source` (`box` / `rider`), `time`, `from_floor`, `to_floor`, `trip_s`, `top_speed_mps`, `start_jerk`, `stop_jolt`, `shake_rms`, `door_open_s`, `door_close_s`, `door_jolt`, `door_sound_db`, `busy` |
| **Alert** | `lift_id`, `level` (P0/P1/P2), `finding`, `likely_part`, `days_left`, `evidence_rides`, `created_at` |
| **WorkOrder** | `id` (e.g. WO-1043), `lift_id`, `part`, `slot`, `status` (draft / approved / fixed / verified / held), `approved_by` |
| **RepairProof** | `work_order_id`, `before_ratio`, `after_ratio`, `rides_checked`, `result` (verified / held) |

A full ride summary example is in [hardware.md](hardware.md#5-what-the-pi-software-does).

## 5. API sketch

| Method | Path | Who calls it | Does |
|---|---|---|---|
| `POST` | `/api/rides` | Pi box, rider app | Saves a ride summary |
| `POST` | `/api/alerts/p0` | Pi box | Emergency, pushed to the technician at once |
| `POST` | `/api/heartbeat` | Pi box, every 10 s | Marks the box online. No heartbeat for 30 s = "sensor offline" |
| `GET` | `/api/lifts?building=…` | Dashboard | All lifts with grade and status |
| `GET` | `/api/lifts/{id}` | All apps, Pi screen, ESP32-S3 | One lift: grade, `status`, `open_p0`, trend, forecast, open work orders |
| `GET` | `/api/lifts/{id}/rides?days=30` | Dashboard | Rides for the trend chart |
| `POST` | `/api/workorders/{id}/approve` | Technician, WorkBuddy (after a person confirms) | Books the fix |
| `POST` | `/api/workorders/{id}/fixed` | Technician | Starts the repair check |
| `GET` | `/api/workorders/{id}/proof` | Dashboard, Lift Passport | Before vs after, verified or held |
| `POST` | `/api/reports` | Lift Passport | Voice or text problem report |
| `GET` | `/p/{lift_code}` | Anyone (QR) | Public Lift Passport page |
| `WS` | `/ws` | Dashboard, technician app | Live rides and P0 alerts |

The hardware side of this contract (device key, JSON, status codes, duplicate rides) is in [hardware-integration.md §6](hardware-integration.md#6-the-contract-in-detail). What the server does for the box: [§4](hardware-integration.md#4-the-server-side-chans-prototype).

Suggested stack (pick what the team knows): a Python API (e.g. FastAPI) with SQLite or PostgreSQL on **Tencent Cloud Lighthouse**, a plain HTML/JS or React front end, and a PWA for phones.

## 6. WorkBuddy: the agent in the loop

WorkBuddy drafts and explains; **a person always approves.**

```text
U-Lift API + AI  ⇄  MCP connector  ⇄  WorkBuddy agent (Skill "U-Lift Ops")  ⇄  Telegram
                                         ├─ knowledge: lift manuals, service history
                                         └─ automation: Monday 8 AM weekly report
```

| Connector tool | What WorkBuddy uses it for |
|---|---|
| `lifts_needing_attention()` | "Which lift needs attention this week?" |
| `explain_lift(lift_id)` | "Why?": trend, evidence, likely part, days left |
| `draft_work_order(lift_id)` | A ready-to-approve work order with the quietest slot |
| `approve_work_order(id)` | Runs only after the manager taps Approve |
| `send_notice(block, languages)` | Resident notice in BM, English, 中文, தமிழ் |
| `weekly_report(building)` | Sheet + PDF every Monday 8 AM |

## 7. Demo data

- **Sample building:** "PPR Sample Heights", 6 blocks, 12 lifts (B2 ▲ Watch, D1 ● Act now, F1 ✕ Out of service).
- **Simulators** (label them SIMULATED on screen): a 10-day door-roller wear, a 50-ride 8 AM rush replay, a technician "fixed" event where readings stay high.
- **Real:** live rides from the Pi box and from a phone in rider mode.
- Public data to test the AI on: [Huawei elevator sensor dataset](https://zenodo.org/records/3653909).

## 8. AI tool evidence (required for submission)

Capture as you go, not on Thursday morning.

| When | CodeBuddy | WorkBuddy |
|---|---|---|
| Tue | Plan mode spec (Markdown) saved in the repo | — |
| Tue–Wed | Craft sessions + live preview; screen-record one feature end to end | Skill + connector set up |
| Wed | AI tests passing: rush hour, start-up spike, dead sensor, fake repair | Telegram Q&A recorded |
| Wed night | Deploy log + public demo link (test it in a private window) | Automation run history + report files |

Put a strip of these screenshots on slide 04, with one line on how each tool helped.
