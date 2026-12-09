'use strict';
/**
 * Tests for the live simulator + kiosk endpoints.
 *
 *   Live sim:
 *   1. Off by default: no rides sent when ULIFT_LIVE_SIM is unset.
 *   2. On with ULIFT_LIVE_SIM=1: rides appear for seeded lifts within one tick.
 *   3. Every simulated ride has simulated=1.
 *   4. Never touches TEST-REPLAY-L1 (the Pi's lift) or SAMPLE-B-L2 (the demo story lift).
 *   5. Never writes REAL baselines.
 *   6. Stops cleanly: stop() clears the interval.
 *   7. Rate respects time of day (peak ~1 ride/lift/60 s, off-peak ~1/3.5 min, night ~1/10 min).
 *
 *   Kiosk endpoints:
 *   8. GET /api/kiosk/summary returns all fields with correct types.
 *   9. /api/kiosk/summary pi_lift reflects the ?box= lift's box status.
 *  10. GET /api/kiosk/events?limit=20 returns <=20 events, newest first, each with simulated.
 *  11. Both endpoints work without X-Device-Key.
 *
 * Fresh temp DB on a dedicated port. Usage: npm run test:live_sim
 */
process.env.PORT = '8089';
process.env.DB_FILE = require('node:path').join(__dirname, 'live_sim.db');
process.env.ULIFT_DEVICE_KEY = 'test-key';
process.env.SEED_ON_START = 'true';
// ULIFT_LIVE_SIM is deliberately NOT set for the first part.

const fs = require('node:fs');
const path = require('node:path');
for (const f of ['live_sim.db', 'live_sim.db-wal', 'live_sim.db-shm']) {
  try { fs.unlinkSync(path.join(__dirname, f)); } catch {}
}

const dbm = require('../server/db');
const liveSim = require('../server/live_sim');

let passed = 0, failed = 0;
function check(name, cond, extra = '') {
  if (cond) { passed++; console.log(`  ok  ${name}`); }
  else { failed++; console.log(`FAIL  ${name} ${extra}`); }
}

async function main() {
  // Seed is triggered by index.js on first start, but we need the DB seeded before
  // the server starts. Since index.js requires db and seeds, we'll start index first.
  require('../server/index');

  // Wait for server to be ready.
  const BASE = `http://localhost:${process.env.PORT}`;
  const get = (p) => fetch(BASE + p);
  for (let i = 0; i < 50; i++) {
    try { const r = await get('/api/lifts'); if (r.ok) break; } catch {}
    await new Promise((r) => setTimeout(r, 200));
  }

  const db = dbm.db;

  // ---- Part 1: off by default ----
  console.log('\n--- Live sim: off by default ---');
  const ridesBefore = db.prepare('SELECT COUNT(*) n FROM rides').get().n;
  await new Promise((r) => setTimeout(r, 1500));  // wait 1.5 s
  const ridesAfterOff = db.prepare('SELECT COUNT(*) n FROM rides').get().n;
  check('off by default: no new rides', ridesAfterOff === ridesBefore, `before=${ridesBefore} after=${ridesAfterOff}`);

  // ---- Part 2-5: on with ULIFT_LIVE_SIM=1 ----
  console.log('\n--- Live sim: on with ULIFT_LIVE_SIM=1 ---');
  // Record baselines with origin='real' before starting the sim.
  const realBaselinesBefore = db.prepare("SELECT COUNT(*) n FROM baselines WHERE origin='real'").get().n;
  const ridesStart = db.prepare('SELECT COUNT(*) n FROM rides').get().n;
  const startTime = new Date().toISOString();

  // Start the sim manually (we imported the module directly).
  // The sim's tick() runs immediately on start().  But ridesPerTick() is
  // probabilistic (0 or 1 per lift, probability 0.05–0.5), so a single tick
  // can send 0 rides at night.  To make the test deterministic we force
  // Math.random to always return 0 (so every probability check passes and
  // every lift gets a ride), start the sim, then restore.
  const realRandom = Math.random;
  Math.random = () => 0;
  liveSim.start();
  // tick() ran synchronously inside start(), so rides are in the DB now.
  Math.random = realRandom;

  const ridesAfterOn = db.prepare('SELECT COUNT(*) n FROM rides').get().n;
  check('on: rides appear after start', ridesAfterOn > ridesStart, `start=${ridesStart} after=${ridesAfterOn}`);

  // Part 3: every new ride has simulated=1
  const newRides = db.prepare('SELECT simulated FROM rides WHERE time > ?').all(startTime);
  check('every new ride has simulated=1', newRides.length > 0 && newRides.every((r) => r.simulated === 1),
    `${newRides.length} new rides, ${newRides.filter((r) => r.simulated !== 1).length} not simulated`);

  // Part 4: never touches TEST-REPLAY-L1 or SAMPLE-B-L2
  const testRides = db.prepare("SELECT COUNT(*) n FROM rides WHERE lift_id='TEST-REPLAY-L1' AND time > ?").get(startTime).n;
  check('never touches TEST-REPLAY-L1', testRides === 0, `test rides=${testRides}`);
  const storyRides = db.prepare("SELECT COUNT(*) n FROM rides WHERE lift_id='SAMPLE-B-L2' AND time > ?").get(startTime).n;
  check('never touches SAMPLE-B-L2 (the demo story lift)', storyRides === 0, `B2 rides=${storyRides}`);
  check('both skipped lifts are in SKIP_LIFTS',
    liveSim.SKIP_LIFTS.has('TEST-REPLAY-L1') && liveSim.SKIP_LIFTS.has('SAMPLE-B-L2'),
    [...liveSim.SKIP_LIFTS].join(','));

  // Part 5: never writes REAL baselines
  const realBaselinesAfter = db.prepare("SELECT COUNT(*) n FROM baselines WHERE origin='real'").get().n;
  check('never writes REAL baselines', realBaselinesAfter === realBaselinesBefore,
    `before=${realBaselinesBefore} after=${realBaselinesAfter}`);

  // Part 7: rate respects time of day.
  // The rates are probabilities per 30 s tick (0 or 1 ride).  Check the
  // configured rates directly, plus a single tick never sends more than 1.
  check('night rate is rare (~1 ride per 10 min)', liveSim.RATES.night <= 0.08,
    `night=${liveSim.RATES.night}`);
  check('off-peak rate ~1 ride per 3–6 min', liveSim.RATES.offpeak >= 0.08 && liveSim.RATES.offpeak <= 0.22,
    `offpeak=${liveSim.RATES.offpeak}`);
  check('busy rate ~1 ride per 60–90 s', liveSim.RATES.peak >= 0.3 && liveSim.RATES.peak <= 0.7,
    `peak=${liveSim.RATES.peak}`);
  check('a single tick never sends more than 1 ride',
    [3, 8, 12, 20].every((h) => liveSim.ridesPerTick(h) <= 1), 'peak/off-peak/night all <= 1');

  // Part 6: stops cleanly
  liveSim.stop();
  const ridesAtStop = db.prepare('SELECT COUNT(*) n FROM rides').get().n;
  await new Promise((r) => setTimeout(r, 1500));
  const ridesAfterStop = db.prepare('SELECT COUNT(*) n FROM rides').get().n;
  check('stops cleanly: no more rides after stop()', ridesAfterStop === ridesAtStop,
    `atStop=${ridesAtStop} afterStop=${ridesAfterStop}`);

  // ---- Kiosk endpoints ----
  console.log('\n--- Kiosk endpoints ---');

  // Part 8: summary returns all fields
  const sumR = await get('/api/kiosk/summary');
  check('summary: no device key needed (200)', sumR.status === 200, String(sumR.status));
  const summary = await sumR.json();
  check('summary: building is string', typeof summary.building === 'string');
  check('summary: lifts_total is number', typeof summary.lifts_total === 'number' && summary.lifts_total > 0);
  check('summary: lifts_in_service is number', typeof summary.lifts_in_service === 'number');
  check('summary: rides_today is number', typeof summary.rides_today === 'number');
  check('summary: open_alerts is number', typeof summary.open_alerts === 'number');
  check('summary: open_p0 is number', typeof summary.open_p0 === 'number');
  check('summary: next_fix_days is number or null', summary.next_fix_days === null || typeof summary.next_fix_days === 'number');
  check('summary: pi_lift is object', typeof summary.pi_lift === 'object' && summary.pi_lift !== null);
  check('summary: pi_lift.id is string', typeof summary.pi_lift.id === 'string');
  check('summary: server_version is string', typeof summary.server_version === 'string');
  check('summary: generated_at is string', typeof summary.generated_at === 'string');

  // Part 9: pi_lift reflects ?box= lift
  const sumBoxR = await get('/api/kiosk/summary?box=SAMPLE-B-L2');
  const sumBox = await sumBoxR.json();
  check('summary: ?box= changes pi_lift.id', sumBox.pi_lift.id === 'SAMPLE-B-L2', sumBox.pi_lift.id);

  // Part 10: events returns <=20, newest first, each with simulated
  const evR = await get('/api/kiosk/events?limit=20');
  check('events: no device key needed (200)', evR.status === 200, String(evR.status));
  const events = await evR.json();
  check('events: returns array', Array.isArray(events));
  check('events: <=20 items', events.length <= 20, `got ${events.length}`);
  // More robust ordering check:
  let ordered = true;
  for (let i = 1; i < events.length; i++) {
    if (events[i].time > events[i - 1].time) { ordered = false; break; }
  }
  check('events: sorted newest first', ordered, 'not sorted');
  check('events: each has simulated field', events.every((e) => typeof e.simulated === 'boolean'));
  check('events: each has type field', events.every((e) => typeof e.type === 'string'));
  check('events: each has lift_id', events.every((e) => typeof e.lift_id === 'string'));

  // Part 11: both endpoints work without X-Device-Key (already tested above)
  check('summary: works without key', sumR.status === 200);
  check('events: works without key', evR.status === 200);

  console.log(`\n${passed} passed, ${failed} failed`);
  process.exit(failed ? 1 : 0);
}

main().catch((e) => { console.error(e); process.exit(1); });
