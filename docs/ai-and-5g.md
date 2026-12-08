# How the AI works, and why it needs 5G

[← Back to README](../README.md)

---

## Part A: the AI

The AI **analyses** every ride, **predicts** when a part will need fixing, and **recommends** what to do and when. A person approves every action.

### 1. What is measured on each ride

| Feature | From | Points to |
|---|---|---|
| Start jerk | Motion sensor | Brake |
| Stop jolt, re-levelling | Motion + barometer | Levelling, drive tuning |
| Shake during the trip (RMS) | Motion sensor | Guide rails or shoes (if only at some floors) |
| Trip time, top speed | Barometer | Motor or drive |
| Door open / close time | Motion + sound | Door operator |
| Door jolt | Motion sensor | Door rollers, door track |
| Door squeal / scrape | Microphone (loudness only) | Door rollers, guide shoes |
| Stopped between floors | Barometer | **Possible entrapment** |
| Busy or quiet | Time of day, ride count, phones in the car | Used to pick the right "normal" |

### 2. From readings to a decision

| Step | What happens | Simple version for the demo |
|---|---|---|
| **1. Learn normal** | Each lift gets its own normal for every trip type, for busy and quiet times | Median of the first 1–2 weeks of rides |
| **2. Spot drift** | Today vs normal, as a ratio (1.0× = normal) | Daily average of all rides ÷ normal |
| **3. Check agreement** | Box, riders' phones and the sibling lift must agree | Flag only if box *and* riders show it, and the sibling lift doesn't (rules out weather or power) |
| **4. Name the part** | A pattern-to-part rule table (below) | If/then rules |
| **5. Forecast days left** | Project the trend to the "fix now" line | Straight line through the last 14 days |
| **6. Rank by impact** | Urgent if few days are left, it's the last working lift, or it serves elderly/OKU units | Score = impact ÷ days left |
| **7. Prove the repair** | After "fixed", check the next ~40 rides | Back below 1.15× = **Verified**; still at 1.3× or more = **Held** |

### 3. Grades

| Grade | Rule (drift ratio) | Shown as |
|---|---|---|
| A | below 1.15× | ✓ Good |
| B | 1.15–1.3× | ✓ Good |
| C | 1.3–2.0× | ▲ Watch (plan a fix) |
| D | 2.0× or more, **or** forecast reaches 2.0× within 7 days | ● Act now |
| E | Lift stopped or no rides | ✕ Out of service |

<img src="../assets/door-jolt-trend.svg" alt="Door jolt trend with status bands (simulated)" width="85%">

### 4. Pattern → likely part

| What the AI sees | Likely part | Example from real life |
|---|---|---|
| Doors slower + door jolts + squeal | Door hanger rollers or track (a cheap part if caught early) | — |
| Doors reopening or failing to close first time | Door contacts or safety edge | Pekan Kepong: door contacts |
| Start jerk rising week after week | Brake or brake switch | Pekan Kepong: brake switch |
| Stop jolt, more re-levelling | Levelling or drive tuning | — |
| Shake rising at the same floors | Guide shoes or rail joint at those floors | — |
| Slower trips | Motor or drive | — |
| Buttons not working (voice reports) | Vandalised or worn buttons | Pekan Kepong: vandalism |

The fault examples come from [The Star, 6 Jan 2025](https://www.thestar.com.my/metro/metro-news/2025/01/06/ppr-lifts-broke-down-eight-times-in-a-month).

### 5. No false alarms: three things that look bad but aren't

| Situation | What a naive system does | What U-Lift does |
|---|---|---|
| **8 AM rush** | Sees more shake and raises an alarm | Compares with the *busy* normal, so it stays ✓ Good ("load-adjusted") |
| **First ride of the day** | Sees a start-up jerk and raises an alarm | Ignores it unless it grows week after week |
| **The box goes silent** | Reports "lift down" | Riders' phones show the lift is fine, so it reads "**sensor** offline, lift OK" |

### 6. Entrapment (P0), on the Pi

It runs on the box itself, so it works even when the signal drops.

```text
IF   the car has stopped (pressure flat)
AND  the height is between two known floor levels
AND  there has been no door movement for 60 s
OR   mains power was lost during a ride (seen by the UPS HAT)
THEN raise P0: LED fast blink + send the alert first, on the priority slice
     + count the riders' phones in the car + note whether the lift's own alarm was pressed
```

### 7. Edge vs cloud

| On the Pi (edge) | In the cloud (Tencent Cloud) |
|---|---|
| Reads sensors 50 times a second | Stores rides from all boxes and phones |
| Builds the ride fingerprint (~1 KB) | Learns each lift's normal |
| Entrapment check, works offline | Drift, agreement, days-left forecast |
| Turns sound into loudness numbers and deletes the audio | Pattern → part rules; ranks by impact |
| Saves rides when there is no signal | Work orders, repair proof, WorkBuddy |

**Later:** once real faults are labelled, add a learned model (for example, an anomaly detector) next to the rules. Test it on the public [Huawei elevator dataset](https://zenodo.org/records/3653909).

---

## Part B: why 5G

### 1. The information flow

```text
U-Lift Box (Pi) + riders' phones
   »» 5G (phone hotspot for the demo · 5G HAT / RedCap modem for the pilot)
   »» U Mobile ULTRA5G: in-building coverage · slice / APN puts P0 alerts first
   »» U-Lift cloud on Tencent Cloud (AI + API + WorkBuddy)
   »» technician app · JMB dashboard · residents' Telegram
```

### 2. How U-Lift matches U Mobile's 5G strengths

| U Mobile's 5G strength | Why U-Lift needs it |
|---|---|
| **Mobility** | The sensor moves up and down a steel shaft. Wi-Fi drops between floors, and PPR blocks have no Wi-Fi. |
| **Device density** | Hundreds of riders' phones upload at the same time during the morning peak. |
| **Guaranteed speed (QoS)** | An entrapment alert, and later two-way voice, must arrive within seconds every time. |
| **Deployment speed** | A SIM in a box: no cables, no building network, about 10 minutes to install. |
| **Traffic segregation** | A slice / APN keeps lift data off the public internet path and puts P0 alerts first. |

### 3. What travels over 5G

| Data | Size | How often | Needs |
|---|---|---|---|
| Ride summary | ~1 KB | Every ride (hundreds a day per lift) | Reliable upload from a moving car |
| Riders' phone summaries | ~1 KB each | Rush-hour bursts | Many devices at once |
| P0 entrapment alert | < 1 KB | Rare | **Seconds**, every time (priority) |
| Evidence burst (vibration + sound features) | ~100s of KB | When the AI asks for more detail | Uplink speed |
| Two-way voice (pilot) | Live | During an entrapment | Low delay |

### 4. Honest limits

- A **once-a-day health summary** could travel over cheaper low-power networks. Live voice, evidence bursts, crowds of riders' phones and priority alerts can't. Those are the parts that need 5G.
- **Shaft coverage must be tested** on site. U Mobile's in-building sites (290+) are the natural first buildings.
- In the hackathon demo, the **slice is shown as a design**, not configured on the live network. It is labelled SIMULATED.
- U-Lift is **not a certified safety device**. The lift's own safety chain is untouched.
