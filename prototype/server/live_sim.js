'use strict';
/**
 * Server-side live simulator — keeps every seeded lift moving with SIMULATED rides
 * so the kiosk never looks frozen. OFF by default; turned on with ULIFT_LIVE_SIM=1.
 *
 *   - Sends rides for every seeded lift EXCEPT TEST-REPLAY-L1 (the Pi owns that one)
 *     and SAMPLE-B-L2 (the demo's story lift — wear, fake fix, real fix).
 *   - Ride rate respects time of day (busy peaks 7–9 / 17–20, quiet overnight).
 *   - Every ride is simulated=1, reusing sim.simRide() + ai.processRide().
 *   - Never writes REAL baselines (the AI separates sim/real origins in ai.js).
 *   - Occasionally creates realistic events (box offline 60 s, door jolt creep).
 *   - Cap: max 200 rides per lift per hour to avoid DB bloat on long demo days.
 */
const { db, now, insertRide } = require('./db');
const ai = require('./ai');
const sim = require('./sim');
const live = require('./live');

const SKIP_LIFTS = new Set(['TEST-REPLAY-L1', 'SAMPLE-B-L2']);
const TICK_MS = 30_000;          // one tick every 30 s
const MAX_RIDES_PER_LIFT_PER_HOUR = 200;

let interval = null;
let hourCounts = {};             // liftId -> { hour, count }

function currentHour() {
  return new Date().getHours();
}

/** Ride probability per tick (the tick is 30 s), by time of day (local clock).
 *  Realistic rates: peak ~1 ride/lift every 60–90 s, off-peak 1 every 3–6 min,
 *  night rare (1 every ~10 min). */
const RATES = {
  peak: 0.5,        // 7–9 and 17–20: ~1 ride per 60 s
  offpeak: 0.15,    // the rest of the day: ~1 ride per 3.5 min
  night: 0.05       // 23–06: ~1 ride per 10 min
};

function ridesPerTick(hour) {
  if (hour >= 7 && hour < 9) return Math.random() < RATES.peak ? 1 : 0;
  if (hour >= 17 && hour < 20) return Math.random() < RATES.peak ? 1 : 0;
  if (hour >= 23 || hour < 6) return Math.random() < RATES.night ? 1 : 0;
  return Math.random() < RATES.offpeak ? 1 : 0;
}

function hourCapReached(liftId) {
  const h = currentHour();
  if (!hourCounts[liftId] || hourCounts[liftId].hour !== h) {
    hourCounts[liftId] = { hour: h, count: 0 };
  }
  return hourCounts[liftId].count >= MAX_RIDES_PER_LIFT_PER_HOUR;
}

/** Send n simulated rides for a single lift, processing each through the AI. */
function sendRides(liftId, n) {
  if (SKIP_LIFTS.has(liftId) || hourCapReached(liftId)) return;
  for (let i = 0; i < n; i++) {
    const ride = sim.simRide(liftId);
    const { id } = insertRide(ride);
    hourCounts[liftId].count++;
    const result = ai.processRide(liftId);
    if (result) {
      live.broadcast('ride', {
        id, lift_id: liftId, source: 'box', simulated: true,
        grade: result.grade, status: result.status, drift_ratio: result.drift
      });
      for (const ev of result.events) live.broadcast(ev.type, ev.data);
    }
  }
}

/** Occasionally create a realistic event (box offline 60 s, door jolt creep). */
function maybeRealisticEvent(lifts) {
  if (Math.random() > 0.2) return;  // ~1 in 5 ticks => ~1 per 2.5 min
  const roll = Math.random();
  if (roll < 0.5 && lifts.length) {
    // Box goes offline for ~60 s: suppress synthetic heartbeat, then restore.
    const lift = lifts[Math.floor(Math.random() * lifts.length)];
    const box = db.prepare('SELECT * FROM boxes WHERE lift_id = ? ORDER BY last_heartbeat DESC LIMIT 1').get(lift.id);
    if (box && !sim.suppressedBoxes.has(box.id)) {
      sim.suppressedBoxes.add(box.id);
      db.prepare('UPDATE boxes SET sensor_online = 0, state = ? WHERE id = ?').run('offline_buffer', box.id);
      live.broadcast('box_offline', { box_id: box.id, lift_id: lift.id, rider_rides_24h: 0 });
      setTimeout(() => {
        sim.suppressedBoxes.delete(box.id);
        db.prepare('UPDATE boxes SET sensor_online = 1, state = ?, last_heartbeat = ? WHERE id = ?').run('idle', now(), box.id);
        live.broadcast('box_back', { box_id: box.id, lift_id: lift.id });
      }, 60_000);
    }
  } else if (lifts.length) {
    // The watch lift's door jolt creeps up slightly (still within the trend).
    const lift = lifts.find((l) => l.grade === 'C') || lifts[0];
    if (!SKIP_LIFTS.has(lift.id)) {
      const ride = sim.simRide(lift.id, { door_jolt: 1.05 + Math.random() * 0.1 });
      insertRide(ride);
      ai.processRide(lift.id);
    }
  }
}

function tick() {
  const lifts = db.prepare('SELECT * FROM lifts').all().filter((l) => !SKIP_LIFTS.has(l.id));
  const hour = currentHour();
  for (const lift of lifts) {
    sendRides(lift.id, ridesPerTick(hour));
  }
  maybeRealisticEvent(lifts);
}

function start() {
  if (interval) return;
  console.log('[live_sim] started — simulated rides every 30 s (ULIFT_LIVE_SIM=1)');
  tick();  // send one batch immediately so the kiosk sees data right away
  interval = setInterval(tick, TICK_MS);
}

function stop() {
  if (interval) { clearInterval(interval); interval = null; console.log('[live_sim] stopped'); }
}

module.exports = { start, stop, ridesPerTick, SKIP_LIFTS, RATES };
