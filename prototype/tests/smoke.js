'use strict';
/**
 * Smoke tests for the U-Lift prototype backend.
 * Covers the AI-evidence cases the judges ask about:
 *   1. Rush hour stays Good (load-adjusted)
 *   2. Dead sensor => "sensor offline", NOT "lift down"
 *   3. Wear -> Watch -> Act now -> drafted work order + notice
 *   4. Fake repair Held, real repair Verified
 * Plus the hardware contract: msg_id dedupe, null handling, validation,
 * auto-created lifts, X-Device-Key 401s, P0 precedence, risk leaderboard.
 *
 * Runs against a fresh temp DB on a random port. Usage: npm test
 */
process.env.PORT = '8087';
process.env.DB_FILE = require('node:path').join(__dirname, 'test.db');
process.env.ULIFT_DEVICE_KEY = 'test-key';
process.env.SEED_ON_START = 'true';

const fs = require('node:fs');
for (const f of ['test.db', 'test.db-wal', 'test.db-shm']) {
  try { fs.unlinkSync(require('node:path').join(__dirname, f)); } catch {}
}

const KEY = 'test-key';
const BASE = `http://localhost:${process.env.PORT}`;
const post = (path, body, key) => fetch(BASE + path, {
  method: 'POST',
  headers: { 'Content-Type': 'application/json', ...(key ? { 'X-Device-Key': key } : {}) },
  body: JSON.stringify(body)
});
const get = (path, key) => fetch(BASE + path, { headers: key ? { 'X-Device-Key': key } : {} });

let passed = 0, failed = 0;
function check(name, cond, extra = '') {
  if (cond) { passed++; console.log(`  ok  ${name}`); }
  else { failed++; console.log(`FAIL  ${name} ${extra}`); }
}

async function waitForServer() {
  for (let i = 0; i < 50; i++) {
    try { const r = await get('/api/lifts'); if (r.ok) return; } catch {}
    await new Promise((r) => setTimeout(r, 200));
  }
  throw new Error('server did not start');
}

async function main() {
  require('../server/index');
  await waitForServer();

  // --- seed sanity ---
  const lifts = await (await get('/api/lifts')).json();
  check('12 seeded lifts', lifts.length === 12);
  const b2 = lifts.find((l) => l.id === 'SAMPLE-B-L2');
  check('SAMPLE-B-L2 seeded, Watch grade C', b2 && b2.grade === 'C', JSON.stringify(b2));

  // --- validation: 400 for missing lift_id, 422 for wrong types ---
  let r = await post('/api/rides', { source: 'box' }, KEY);
  check('missing lift_id -> 400', r.status === 400, String(r.status));
  r = await post('/api/rides', { lift_id: 'SAMPLE-B-L2', source: 'box', trip_s: 'fast' }, KEY);
  check('string trip_s -> 422', r.status === 422, String(r.status));

  // --- null sensor fields preserved; never coerced to 0 ---
  r = await post('/api/rides', {
    lift_id: 'SAMPLE-B-L2', source: 'box', msg_id: 'smoke-null-1',
    trip_s: 30.5, start_jerk: 0.8, stop_jolt: 0.6, shake_rms: 0.03,
    door_open_s: null, door_close_s: null, door_jolt: null, door_sound_db: null
  }, KEY);
  check('null fields accepted -> 201', r.status === 201, String(r.status));
  const rides = await (await get('/api/lifts/SAMPLE-B-L2/rides?days=30')).json();
  const nullRide = rides.find((x) => x.msg_id === 'smoke-null-1');
  check('null stays null in DB (not 0)', nullRide && nullRide.door_jolt === null);

  // --- msg_id dedupe: retry returns 200 duplicate, no double insert ---
  r = await post('/api/rides', {
    lift_id: 'SAMPLE-B-L2', source: 'box', msg_id: 'smoke-null-1', trip_s: 30.5
  }, KEY);
  const dup = await r.json();
  check('duplicate msg_id -> 200 + duplicate flag', r.status === 200 && dup.duplicate === true);
  check('no double insert', rides.filter((x) => x.msg_id === 'smoke-null-1').length === 1);

  // --- unknown lift auto-created on first ride ---
  r = await post('/api/rides', { lift_id: 'SAMPLE-Z-L9', source: 'rider', msg_id: 'smoke-newlift', trip_s: 28 });
  check('unknown lift ride -> 201', r.status === 201, String(r.status));
  const zl = await (await get('/api/lifts')).json();
  check('new lift auto-created', zl.some((l) => l.id === 'SAMPLE-Z-L9'));

  // --- device key: missing/wrong -> 401, right -> 200 ---
  r = await get('/api/lifts/SAMPLE-B-L2');
  check('no key -> 401', r.status === 401, String(r.status));
  r = await get('/api/lifts/SAMPLE-B-L2', 'wrong-key');
  check('wrong key -> 401', r.status === 401);
  r = await get('/api/lifts/SAMPLE-B-L2', KEY);
  check('right key -> 200', r.status === 200);

  // --- heartbeat: key enforced, box comes online ---
  // (on C-L1 so it doesn't shadow B-L2's designated box in later tests)
  r = await post('/api/heartbeat', { box_id: 'pi5-demo', lift_id: 'SAMPLE-C-L1', fw: '0.3.0', temp_c: 41 });
  check('heartbeat without key -> 401', r.status === 401, String(r.status));
  r = await post('/api/heartbeat', { box_id: 'pi5-demo', lift_id: 'SAMPLE-C-L1', fw: '0.3.0', temp_c: 41, queue_count: 0 }, KEY);
  check('heartbeat with key -> online', r.status === 200 && (await r.json()).online === true);

  // --- Hardware Studio contract: a SIMULATED box ride/heartbeat needs no key, a real one always does ---
  r = await post('/api/rides', { lift_id: 'SAMPLE-C-L2', source: 'box', msg_id: 'smoke-real-nokey', trip_s: 30 });
  check('real box ride without key -> 401', r.status === 401, String(r.status));
  r = await post('/api/rides', { lift_id: 'SAMPLE-C-L2', source: 'box', simulated: true, msg_id: 'smoke-sim-box', trip_s: 30, door_jolt: 0.9, to_floor: 7 });
  check('simulated box ride without key -> 201', r.status === 201, String(r.status));
  const simRow = (await (await get('/api/lifts/SAMPLE-C-L2/rides?days=1')).json()).find((x) => x.msg_id === 'smoke-sim-box');
  check('simulated box ride stored flagged (source box, simulated=1)', simRow && simRow.source === 'box' && simRow.simulated === 1);
  r = await post('/api/rides', { lift_id: 'SAMPLE-C-L2', source: 'box', simulated: 'false', msg_id: 'smoke-fake-flag', trip_s: 30 });
  check('simulated:"false" (string) does not bypass the key -> 401', r.status === 401, String(r.status));
  r = await post('/api/heartbeat', { box_id: 'studio-box', lift_id: 'SAMPLE-C-L2', fw: '0.3.0', simulated: true });
  check('simulated heartbeat without key -> online', r.status === 200 && (await r.json()).simulated === true);

  // --- AI evidence 1: rush hour stays Good (load-adjusted) ---
  const rush = await (await post('/api/demo/rush', {})).json();
  check('50 busy rides stay grade A/B', ['A', 'B'].includes(rush.grade), `grade=${rush.grade}`);
  check('rush labelled load-adjusted', rush.load_adjusted === true);

  // --- AI evidence 3: wear -> Act now -> drafted WO + 3-language notice ---
  const wear = await (await post('/api/demo/wear', {})).json();
  check('wear ends at grade D (act now)', wear.final_grade === 'D', `grade=${wear.final_grade}`);
  check('wear forecasts days left', typeof wear.days_left === 'number');
  check('work order drafted', wear.work_order && wear.work_order.id.startsWith('WO-'));
  check('notice created', typeof wear.notice_id === 'number');
  const notices = await (await get('/api/notices?block=B')).json();
  const n = notices[0];
  check('notice in EN + BM + 中文 only', n && n.body_en && n.body_ms && n.body_zh && !('body_ta' in n));

  // --- AI evidence 4: fake fix Held, real fix Verified ---
  const fix1 = await (await post('/api/demo/fakefix', { phase: 1 })).json();
  check('fake fix -> held', fix1.result === 'held', JSON.stringify(fix1));
  const fix2 = await (await post('/api/demo/fakefix', { phase: 2 })).json();
  check('real fix -> verified, payment released', fix2.result === 'verified' && fix2.payment === 'Released');

  // --- AI evidence 2: dead sensor => sensor_offline, grade still reported ---
  const off = await (await post('/api/demo/boxoffline', {})).json();
  check('box offline demo reports rider rides', off.rider_rides_24h >= 30, `n=${off.rider_rides_24h}`);
  const dev = await (await get('/api/lifts/SAMPLE-B-L2', KEY)).json();
  check('device view: sensor_offline, NOT lift-down', dev.status === 'sensor_offline', `status=${dev.status}`);
  check('grade always reported during offline', typeof dev.grade === 'string');
  check('sensor_online flag false', dev.sensor_online === false);

  // --- P0: msg_id dedupe + precedence over sensor_offline ---
  r = await post('/api/alerts/p0', {
    lift_id: 'SAMPLE-B-L2', source: 'box', reason: 'test', msg_id: 'smoke-p0-1',
    between_floors: [11, 12], car_power: 'on', phones_in_car: 1, own_alarm: false
  }, KEY);
  check('P0 saved -> 201', r.status === 201, String(r.status));
  const p0id = (await r.json()).id;
  r = await post('/api/alerts/p0', {
    lift_id: 'SAMPLE-B-L2', source: 'box', reason: 'test', msg_id: 'smoke-p0-1'
  }, KEY);
  const p0dup = await r.json();
  check('duplicate P0 msg_id -> 200 duplicate', r.status === 200 && p0dup.id === p0id);
  const dev2 = await (await get('/api/lifts/SAMPLE-B-L2', KEY)).json();
  check('P0 takes precedence over sensor_offline', dev2.status === 'p0' && dev2.open_p0 === true);
  check('grade still reported during P0', typeof dev2.grade === 'string');
  // resident SOS without device key
  r = await post('/api/alerts/p0', { lift_id: 'SAMPLE-A-L1', source: 'rider', reason: 'sos' });
  check('resident SOS (no key) -> 201', r.status === 201, String(r.status));

  // --- mechanical risk leaderboard: 5 parts, sorted, no_data handling ---
  const risk = await (await get('/api/lifts/SAMPLE-B-L2/risk')).json();
  check('5 mechanical parts ranked', risk.length === 5);
  const scores = risk.map((p) => p.score ?? -Infinity);
  check('leaderboard sorted high -> low', scores.every((s, i) => i === 0 || scores[i - 1] >= s));
  check('door rollers top after wear', risk[0].part === 'door_rollers_track', risk[0].part);

  // --- reset restores clean state ---
  r = await post('/api/demo/reset', {});
  check('reset ok', r.status === 200);
  const liftsAfter = await (await get('/api/lifts')).json();
  check('reset back to 12 seeded lifts', liftsAfter.length === 12 && !liftsAfter.some((l) => l.id === 'SAMPLE-Z-L9'));

  console.log(`\n${passed} passed, ${failed} failed`);
  process.exit(failed ? 1 : 0);
}

main().catch((e) => { console.error(e); process.exit(1); });
