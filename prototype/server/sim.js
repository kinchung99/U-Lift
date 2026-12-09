'use strict';
/**
 * Demo simulators for the 6-step guided pitch demo.
 * Steps 1, 3 and 6 are REAL when hardware is present; these endpoints are the
 * labelled SIMULATED fallbacks plus the SIM steps 2, 4, 5. Every injected ride
 * is flagged simulated=1 so screens show the SIMULATED tag.
 *
 *   1 ride       — one realistic box ride on SAMPLE-B-L2
 *   2 rush       — 50 busy 8 AM rides on SAMPLE-A-L1 (stays ✓ Good, load-adjusted)
 *   3 boxoffline — stops the demo box's synthetic heartbeat (sensor offline, lift OK)
 *   4 wear       — compressed door-roller wear on SAMPLE-B-L2: ▲ Watch → ● Act now
 *   5 fakefix    — phase 1: "fixed" but readings stay high → Held
 *                  phase 2: the real fix → ✓ Verified, payment Released
 *   6 p0         — entrapment alert on SAMPLE-B-L2 (reason: test)
 *   reset        — wipe and re-seed everything (demo re-runnable)
 */
const { db, now, insertRide } = require('./db');
const ai = require('./ai');
const { seed, DEMO_BOX_ID, NORMAL } = require('./seed');

// Boxes whose synthetic heartbeat is suspended (step 3). Key: box id.
const suppressedBoxes = new Set();

const rnd = (base, spread) => base * (1 + (Math.random() - 0.5) * spread);

function simRide(liftId, mult = {}, busy = false, source = 'box') {
  return {
    lift_id: liftId, source, time: now(), busy, simulated: 1,
    from_floor: 0, to_floor: 2 + Math.floor(Math.random() * 10),
    trip_s: rnd(NORMAL.trip_s * (mult.trip_s || 1), 0.15),
    top_speed_mps: rnd(NORMAL.top_speed_mps * (mult.top_speed_mps || 1), 0.08),
    start_jerk: rnd(NORMAL.start_jerk * (mult.start_jerk || 1), 0.15),
    stop_jolt: rnd(NORMAL.stop_jolt * (mult.stop_jolt || 1), 0.15),
    shake_rms: rnd(NORMAL.shake_rms * (mult.shake_rms || 1), 0.2),
    door_open_s: rnd(NORMAL.door_open_s * (mult.door_open_s || 1), 0.1),
    door_close_s: rnd(NORMAL.door_close_s * (mult.door_close_s || 1), 0.1),
    door_jolt: rnd(NORMAL.door_jolt * (mult.door_jolt || 1), 0.15),
    door_sound_db: rnd(NORMAL.door_sound_db * (mult.door_sound_db || 1), 0.15)
  };
}

const NOTICE_TEXT = {
  en: (lift, slot) => `Lift maintenance notice: ${lift} will be serviced ${slot}. Please use the other lift in your block during that time. — U-Lift`,
  ms: (lift, slot) => `Notis penyelenggaraan lif: ${lift} akan diselenggara ${slot}. Sila gunakan lif lain di blok anda pada masa itu. — U-Lift`,
  zh: (lift, slot) => `电梯维修通知：${lift} 将于 ${slot} 进行维修。请在此期间使用您楼组的另一部电梯。— U-Lift`
};

/** Draft the 3-language resident notice for a work order (WorkBuddy stub action). */
function createNotice(woId) {
  const wo = db.prepare('SELECT * FROM work_orders WHERE id = ?').get(woId);
  if (!wo) return null;
  const lift = db.prepare('SELECT * FROM lifts WHERE id = ?').get(wo.lift_id);
  const liftName = `Block ${lift.block} ${lift.name}`;
  const exists = db.prepare('SELECT id FROM notices WHERE work_order_id = ?').get(woId);
  if (exists) return exists.id;
  const info = db.prepare(`INSERT INTO notices (block, work_order_id, body_en, body_ms, body_zh, sent_at)
    VALUES (?,?,?,?,?,?)`)
    .run(lift.block, woId, NOTICE_TEXT.en(liftName, wo.slot),
      NOTICE_TEXT.ms(liftName, wo.slot), NOTICE_TEXT.zh(liftName, wo.slot), now());
  return info.lastInsertRowid;
}

/* ---- step 1: one realistic ride (SIM fallback for the real box ride) ---- */
function demoRide() {
  const { id } = insertRide(simRide('SAMPLE-B-L2'));
  const result = ai.processRide('SAMPLE-B-L2');
  return { ride_id: id, ...result };
}

/* ---- step 2: 50-ride 8 AM rush replay — must stay ✓ Good (load-adjusted) ---- */
function demoRush() {
  const liftId = 'SAMPLE-A-L1';
  for (let i = 0; i < 50; i++) {
    insertRide({ ...simRide(liftId, { shake_rms: 1.08 }, true), time: new Date(Date.now() - (50 - i) * 60e3).toISOString() });
  }
  const result = ai.processRide(liftId);
  const ok = ['A', 'B'].includes(result.grade);
  return { rides: 50, grade: result.grade, load_adjusted: true, stayed_good: ok };
}

/* ---- step 3: box goes silent (SIM) — sensor offline, lift OK per rider rides ---- */
function demoBoxOffline() {
  suppressedBoxes.add(DEMO_BOX_ID);
  db.prepare(`UPDATE boxes SET sensor_online = 0, state = 'offline_buffer' WHERE id = ?`).run(DEMO_BOX_ID);
  const riderRides = db.prepare(`SELECT COUNT(*) n FROM rides WHERE lift_id='SAMPLE-B-L2'
    AND source='rider' AND time > ?`).get(new Date(Date.now() - 24 * 3600e3).toISOString()).n;
  return { box_id: DEMO_BOX_ID, lift_id: 'SAMPLE-B-L2', rider_rides_24h: riderRides };
}

/* ---- step 4: 10 days of door-roller wear, compressed — ▲ Watch → ● Act now ----
 *
 * dailyDrift() groups rides by their UTC date (time.slice(0,10)) and takes the
 * median of that day's rides against the lift's baseline. So the wear rides have
 * to DOMINATE each UTC date, or the seeded rides of that date pull the median
 * back down and the lift never reaches grade D.  Two rules make this robust:
 *
 *   1. WEAR_RIDES_PER_DAY (16) wear rides per UTC date.  The seed puts 10–14
 *      rides on an ordinary date, so 16 outnumbers them; the median of the day
 *      is then a wear ride and the daily ratio reflects the wear level.
 *   2. The last (most worn) date is today's UTC date, and its rides are spread
 *      between 00:00 UTC today and now — never in the future, so the demo works
 *      at 00:01 as well as at 23:59 UTC.
 */
const WEAR_DAYS = 10;
const WEAR_RIDES_PER_DAY = 16;

function demoWear() {
  const liftId = 'SAMPLE-B-L2';
  const grades = [];
  const nowMs = Date.now();
  // Today's UTC date at 00:00, stepping back one day per step.
  const todayStart = new Date(nowMs);
  todayStart.setUTCHours(0, 0, 0, 0);

  for (let day = 0; day < WEAR_DAYS; day++) {
    const mult = 1.5 + day * 0.09;
    const dayStartMs = todayStart.getTime() - (WEAR_DAYS - 1 - day) * 24 * 3600e3;
    const isToday = day === WEAR_DAYS - 1;
    // Today: spread the rides from 00:00 UTC to now, never after now.
    // Earlier days: spread them over that whole day.
    const from = dayStartMs;
    const to = isToday ? nowMs : dayStartMs + 24 * 3600e3 - 1;
    const span = Math.max(1, to - from);

    for (let i = 0; i < WEAR_RIDES_PER_DAY; i++) {
      const t = from + Math.round((span * i) / WEAR_RIDES_PER_DAY);
      insertRide({ ...simRide(liftId, { door_jolt: mult, door_sound_db: mult * 0.95 }),
        time: new Date(Math.min(t, nowMs)).toISOString() });
    }
    const r = ai.processRide(liftId);
    grades.push(r.grade);
  }
  const lift = db.prepare('SELECT * FROM lifts WHERE id = ?').get(liftId);
  const wo = db.prepare(`SELECT * FROM work_orders WHERE lift_id = ? AND status IN ('draft','approved','fixed')
    ORDER BY created_at DESC LIMIT 1`).get(liftId);
  const noticeId = wo ? createNotice(wo.id) : null;
  return { grades, final_grade: lift.grade, days_left: lift.days_left, work_order: wo || null, notice_id: noticeId };
}

/* ---- step 5: repair proof — fake fix Held, real fix Verified ---- */
function demoFix(phase = 1) {
  const liftId = 'SAMPLE-B-L2';
  const wo = db.prepare(`SELECT * FROM work_orders WHERE lift_id = ? AND status IN ('draft','approved','fixed','held')
    ORDER BY created_at DESC LIMIT 1`).get(liftId);
  if (!wo) return { error: 'no open work order — run demo wear (step 4) first' };
  if (phase === 1) {
    const proof = ai.markFixed(wo.id);
    // 40 rides with readings still high → sign-off HELD.
    for (let i = 0; i < 40; i++) insertRide(simRide(liftId, { door_jolt: 2.1 }));
    const events = ai.advanceProofs(liftId);
    return { phase: 1, work_order: wo.id, before_ratio: proof.before_ratio, result: 'held', events };
  }
  // phase 2: the real fix — 40 rides back at normal → VERIFIED, payment released.
  // Reset the proof window so phase-1's high readings don't contaminate the check.
  db.prepare(`UPDATE repair_proofs SET result = 'pending', after_ratio = NULL, rides_checked = 0
    WHERE work_order_id = ?`).run(wo.id);
  db.prepare(`UPDATE work_orders SET status = 'fixed', updated_at = ? WHERE id = ?`).run(now(), wo.id);
  for (let i = 0; i < 40; i++) insertRide(simRide(liftId, {}));
  const events = ai.advanceProofs(liftId);
  const proof = db.prepare('SELECT * FROM repair_proofs WHERE work_order_id = ?').get(wo.id);
  ai.processRide(liftId); // grade recovers
  return { phase: 2, work_order: wo.id, result: 'verified', proof, payment: 'Released', events };
}

/* ---- step 6: P0 entrapment (SIM fallback; REAL comes from the box TEST button) ---- */
function demoP0() {
  const { insertP0 } = require('./db');
  const { id } = insertP0({
    lift_id: 'SAMPLE-B-L2', reason: 'test', source: 'box',
    between_floors: [11, 12], car_power: 'on', phones_in_car: 1, own_alarm: false,
    msg_id: `sim-p0-${Date.now()}`
  });
  const alert = db.prepare('SELECT * FROM alerts WHERE id = ?').get(id);
  return { alert };
}

function reset() {
  suppressedBoxes.clear();
  seed();
  return { reset: true };
}

module.exports = {
  suppressedBoxes, createNotice, simRide,
  demoRide, demoRush, demoBoxOffline, demoWear, demoFix, demoP0, reset
};
