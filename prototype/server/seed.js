'use strict';
/**
 * Seed "PPR Sample Heights": 6 blocks x 2 lifts = 12 lifts, boxes, baselines
 * and 30 days of historical rides (all flagged simulated=1).
 *
 * Starting state mirrors the pitch:
 *   SAMPLE-B-L2  ▲ Watch  — door-roller drift ~1.5x (the wear-demo lift, QR LB-0212)
 *   SAMPLE-D-L1  ● Act now — brake/start-jerk drift ~2.2x, P1 alert + drafted WO-1043
 *   SAMPLE-F-L1  ✕ Out of service
 *   SAMPLE-A-L2  ✓ Good with a recently VERIFIED repair (WO-1042)
 *   SAMPLE-B-L2 carries 37 rider rides in the last 24 h so the dead-box demo
 *   reads "Sensor offline — lift OK per 37 rider rides".
 *
 * Every seeded box sends synthetic heartbeats; the demo box on SAMPLE-B-L2 is
 * also the one the real Pi 5 claims when it phones home (id: box-b-l2).
 */
const { db, now } = require('./db');
const ai = require('./ai');

const BLOCKS = ['A', 'B', 'C', 'D', 'E', 'F'];
const LIFT_NO = [1, 2];
const DEMO_BOX_ID = 'box-b-l2';

// Typical healthy ride fingerprint for this building (roughly docs/hardware.md).
const NORMAL = {
  trip_s: 30, top_speed_mps: 1.0, start_jerk: 0.8, stop_jolt: 0.6,
  shake_rms: 0.03, door_open_s: 3.1, door_close_s: 3.3, door_jolt: 0.4, door_sound_db: 4.0
};

const rnd = (base, spread) => base * (1 + (Math.random() - 0.5) * spread);

function makeRide(liftId, time, busy, source, mult = {}) {
  const floors = 12 + Math.floor(Math.random() * 6);
  const to = 2 + Math.floor(Math.random() * (floors - 2));
  return {
    lift_id: liftId, source, time, busy,
    from_floor: 0, to_floor: to,
    trip_s: rnd(NORMAL.trip_s * (mult.trip_s || 1), 0.15),
    top_speed_mps: rnd(NORMAL.top_speed_mps * (mult.top_speed_mps || 1), 0.08),
    start_jerk: rnd(NORMAL.start_jerk * (mult.start_jerk || 1), 0.15),
    stop_jolt: rnd(NORMAL.stop_jolt * (mult.stop_jolt || 1), 0.15),
    shake_rms: rnd(NORMAL.shake_rms * (mult.shake_rms || 1), 0.2),
    door_open_s: rnd(NORMAL.door_open_s * (mult.door_open_s || 1), 0.1),
    door_close_s: rnd(NORMAL.door_close_s * (mult.door_close_s || 1), 0.1),
    door_jolt: rnd(NORMAL.door_jolt * (mult.door_jolt || 1), 0.15),
    door_sound_db: rnd(NORMAL.door_sound_db * (mult.door_sound_db || 1), 0.15),
    simulated: 1
  };
}

function insertRides(rides) {
  const stmt = db.prepare(`INSERT INTO rides
    (lift_id, source, time, from_floor, to_floor, trip_s, top_speed_mps, start_jerk,
     stop_jolt, shake_rms, door_open_s, door_close_s, door_jolt, door_sound_db, busy, simulated)
    VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`);
  db.exec('BEGIN');
  try {
    for (const r of rides) {
      stmt.run(r.lift_id, r.source, r.time, r.from_floor, r.to_floor, r.trip_s,
        r.top_speed_mps, r.start_jerk, r.stop_jolt, r.shake_rms, r.door_open_s,
        r.door_close_s, r.door_jolt, r.door_sound_db, r.busy ? 1 : 0, r.simulated ? 1 : 0);
    }
    db.exec('COMMIT');
  } catch (e) { db.exec('ROLLBACK'); throw e; }
}

/** Rides for one lift over `days`, with per-day metric multipliers. */
function ridesFor(liftId, days, multForDay) {
  const out = [];
  const dayMs = 24 * 3600e3;
  const end = Date.now();
  for (let d = days - 1; d >= 0; d--) {
    const mult = multForDay ? multForDay(days - 1 - d) : {};
    const count = 8 + Math.floor(Math.random() * 5);
    for (let i = 0; i < count; i++) {
      const busy = i < 3; // first rides land in the 7–9 AM peak
      const t = new Date(end - d * dayMs - (busy ? 2 : 6 + i) * 3600e3 + Math.random() * 600e3);
      out.push(makeRide(liftId, t.toISOString(), busy, 'box', mult));
    }
    // A couple of rider-phone rides a day (source: rider, no door sound data).
    for (let i = 0; i < 2; i++) {
      const t = new Date(end - d * dayMs - (4 + i * 5) * 3600e3);
      const r = makeRide(liftId, t.toISOString(), false, 'rider', mult);
      r.door_open_s = null; r.door_close_s = null; r.door_jolt = null; r.door_sound_db = null;
      out.push(r);
    }
  }
  return out;
}

function seed() {
  db.exec(`
    DELETE FROM notices; DELETE FROM reports; DELETE FROM repair_proofs;
    DELETE FROM work_orders; DELETE FROM alerts; DELETE FROM baselines;
    DELETE FROM rides; DELETE FROM boxes; DELETE FROM lifts;
  `);

  let code = 201;
  for (const block of BLOCKS) {
    for (const n of LIFT_NO) {
      const id = `SAMPLE-${block}-L${n}`;
      // The demo lift always gets the memorable QR code LB-0212.
      let liftCode = `LB-0${code++}`;
      if (id === 'SAMPLE-B-L2') liftCode = 'LB-0212';
      else if (liftCode === 'LB-0212') liftCode = `LB-0${code++}`;
      db.prepare(`INSERT INTO lifts (id, block, name, lift_code, floors, serves_oku, sibling_id, stopped)
        VALUES (?,?,?,?,?,?,?,?)`)
        .run(id, block, `Lift ${n}`, liftCode, 12 + (block === 'D' ? 8 : 0),
          id === 'SAMPLE-B-L2' ? 38 : id === 'SAMPLE-D-L2' ? 22 : 4,
          `SAMPLE-${block}-L${n === 1 ? 2 : 1}`,
          id === 'SAMPLE-F-L1' ? 1 : 0);
      db.prepare(`INSERT INTO boxes (id, lift_id, fw, state, power, battery_pct, temp_c, queue_count, last_heartbeat, sensor_online)
        VALUES (?,?,?,?,?,?,?,?,?,1)`)
        .run(id === 'SAMPLE-B-L2' ? DEMO_BOX_ID : `box-${block.toLowerCase()}-l${n}`,
          id, '0.3.0', 'idle', 'mains', null, 41, 0, now());
    }
  }

  // History: healthy phase first (learn baselines), then drift phases.
  for (const block of BLOCKS) {
    for (const n of LIFT_NO) {
      const id = `SAMPLE-${block}-L${n}`;
      if (id === 'SAMPLE-F-L1') {
        // Out of service: old normal rides only, nothing in the last 26 h.
        const rides = ridesFor(id, 30, () => ({})).map((r) => ({
          ...r, time: new Date(Date.parse(r.time) - 36 * 3600e3).toISOString()
        }));
        insertRides(rides);
        ai.learnBaselines(id);
        continue;
      }
      // Healthy phase: days 29–10 (shifted back so the drift phase owns days 9–0).
      const healthy = ridesFor(id, 20, () => ({})).map((r) => ({
        ...r, time: new Date(Date.parse(r.time) - 10 * 24 * 3600e3).toISOString()
      }));
      insertRides(healthy);
      ai.learnBaselines(id);

      let driftRides = [];
      if (id === 'SAMPLE-B-L2') {
        // Door rollers wearing: door_jolt rises gently to ~1.5x over 10 days.
        driftRides = ridesFor(id, 10, (day) => ({ door_jolt: 1 + day * 0.055, door_sound_db: 1 + day * 0.04 }));
      } else if (id === 'SAMPLE-D-L1') {
        // Brake going bad: start_jerk up to ~2.2x, forecast crosses fix-now in ~4 days.
        driftRides = ridesFor(id, 10, (day) => ({ start_jerk: 1 + day * 0.13 }));
      } else {
        driftRides = ridesFor(id, 10, () => ({}));
      }
      insertRides(driftRides);
    }
  }

  // 37 rider rides on SAMPLE-B-L2 in the last 24 h (dead-box demo evidence).
  const riderRides = [];
  for (let i = 0; i < 37; i++) {
    const t = new Date(Date.now() - Math.random() * 24 * 3600e3);
    const r = makeRide('SAMPLE-B-L2', t.toISOString(), Math.random() < 0.3, 'rider', { door_jolt: 1.5 });
    r.door_open_s = null; r.door_close_s = null; r.door_jolt = null; r.door_sound_db = null;
    riderRides.push(r);
  }
  insertRides(riderRides);

  // Verified repair on A2 (before 1.55x -> after 1.02x over 46 rides).
  db.prepare(`INSERT INTO work_orders (id, lift_id, part, slot, status, approved_by, created_at, updated_at)
    VALUES ('WO-1042','SAMPLE-A-L2','Door rollers / track','Mon 2–4 AM','verified','JMB (demo)',?,?)`)
    .run(new Date(Date.now() - 9 * 24 * 3600e3).toISOString(), new Date(Date.now() - 6 * 24 * 3600e3).toISOString());
  db.prepare(`INSERT INTO repair_proofs (work_order_id, before_ratio, after_ratio, rides_checked, result)
    VALUES ('WO-1042', 1.55, 1.02, 46, 'verified')`).run();

  // Let the AI grade every lift from its seeded history (raises P2/P1 + drafts WO on D1).
  for (const block of BLOCKS) for (const n of LIFT_NO) ai.processRide(`SAMPLE-${block}-L${n}`);

  console.log('[seed] PPR Sample Heights ready: 12 lifts, boxes, baselines, 30 days of rides.');
  console.log('[seed] SAMPLE-B-L2 (QR LB-0212) is the demo lift; box id: box-b-l2.');
}

if (require.main === module) seed();
module.exports = { seed, DEMO_BOX_ID, NORMAL };
