# Demo and pitch

Pitch: 5 minutes plus 3 minutes of Q&A, 8 slides. The working prototype is **35%** of the score, so the demo gets the most time.

[← Back to README](../README.md)

---

## 1. Live demo script (about 105 seconds)

Label every screen **REAL** or **SIMULATED**.

| # | | Say | Do | Judges see |
|---|---|---|---|---|
| 1 | REAL | "This box is a Raspberry Pi with a motion sensor and a barometer." | Ride the lift holding the U-Lift Box, or carry it up the stairs | The ride fingerprint on the dashboard in about 2 s |
| 2 | SIM | "8 AM: the car is full. More shake, but no false alarm." | Play the 50-ride rush replay | Stays ✓ Good, labelled "load-adjusted" |
| 3 | REAL | "What if the box itself dies?" | Unplug the box | "Sensor offline, lift OK per 37 rider rides" |
| 4 | SIM | "Ten days of a door roller wearing out." | Play the wear replay | ▲ Watch → ● Act now · "~10 days left" · WorkBuddy drafts the work order and the 4-language notice |
| 5 | SIM | "The contractor says 'fixed'. Is it?" | Tap Fixed while readings stay high | **Held**. Then the real fix: back to normal, ✓ Verified, payment released. |
| 6 | REAL | "Someone is stuck and nobody presses the alarm." | Hold TEST for 3 s, or hold the box still between floors | P0 alert on the technician's phone in under 2 s |

**Closing line:** *"Judges, you rode our sensor network on your way up to this room."*

**Backup:** record the whole demo on video the night before. If the network or the lift fails, play the video and say so.

## 2. The 8 slides

| # | Slide | Content |
|---|---|---|
| 01 | Team and challenge | "U-Lift: every ride checks the lift; every repair proves itself." |
| 02 | Problem and users | Pekan Kepong: 8 breakdowns in a month · elderly and OKU stranded · why monthly servicing misses it |
| 03 | Solution and user flow | Sense → Send → Think → Act ([system diagram](../assets/system-architecture.svg)) + the [U-Lift Box](../assets/ulift-box.svg) |
| 04 | Meaningful AI | Analyse → predict → recommend ([trend chart](../assets/door-jolt-trend.svg)) · CodeBuddy and WorkBuddy screenshot strip |
| 05 | Purposeful 5G | Information flow + U Mobile's criteria (mobility, density, QoS, deployment, segregation) · honest limit |
| 06 | Working demo | The six steps above |
| 07 | Benefit and sustainability | [Before vs after](../assets/today-vs-ulift.svg) · KPIs · pilot check against breakdown logs · no lift rewiring, a cheap part caught early |
| 08 | Scale and next step | 1 PPR block for 4 weeks → U Mobile's 290+ in-building 5G sites → the Pi as each building's IoT gateway · limits |

## 3. Where the 5 minutes go

| Slide | 01 | 02 | 03 | 04 | 05 | **06 (demo)** | 07 | 08 |
|---|---|---|---|---|---|---|---|---|
| Seconds | 15 | 40 | 30 | 30 | 30 | **105** | 30 | 20 |

Rehearse with a timer. Cut words from slides 02–05, never from the demo.

## 4. Likely questions

| Question | Short answer |
|---|---|
| Why not Wi-Fi? | The box moves up a steel shaft, and PPR blocks have no Wi-Fi. U Mobile rates 5G best for mobility and deployment speed. |
| Why a Raspberry Pi and not just phones? | The Pi is always on and cheap per lift. It runs the entrapment check offline and can carry a battery and a 5G modem. Phones add coverage and a backup. |
| Are cheap sensors accurate enough? | We measure *change* against each lift's own normal, not absolute values. The barometer tracks floor height well, and many riders' readings confirm the box. |
| Is this a safety device? | No. It's monitoring and decision support. It never touches the lift's controller or safety circuit. |
| What if nobody uses rider mode? | The box works alone. Riders only add coverage. |
| Privacy? | No camera and no recordings. Only numbers leave the box. Rider mode is opt-in under PDPA. |
| Who pays? | The JMB or DBKL, as a monthly plan bundled with a U Mobile 5G SIM. Contractors gain a "verified work" record. |
| Won't it raise false alarms? | Point to demo steps 2 and 3: rush hour and the dead sensor. |
| Who installs it? | The building's registered lift contractor, in about 10 minutes, with magnets and a tether. No drilling. |

## 5. Submission checklist

- [ ] Public demo link, tested in a private window, no login needed
- [ ] Judges can open the repo (make it public if the rules ask) and the README renders correctly on GitHub
- [ ] 8-slide deck (PDF)
- [ ] AI tool evidence: CodeBuddy and WorkBuddy screenshots or recording ([list](app-and-dashboard.md#8-ai-tool-evidence-required-for-submission))
- [ ] Demo video as a backup
- [ ] Hardware poster / thumbnail ([brief](../DESIGN.md#7-posters-and-thumbnails-hardware--iot-visuals))
- [ ] "Simulated" labels on every simulated screen
- [ ] Translations checked by native speakers
- [ ] Deadline: **Thu 10 Dec, 12:00 noon**

## 6. Bring on the day

U-Lift Box (assembled and tested) · spare Pi power supply · power bank · the 5G phone for the hotspot (charged) · laptop + charger · printed Lift Passport stickers · the demo video on the laptop *and* a USB stick.
