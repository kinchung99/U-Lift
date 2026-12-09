'use strict';
/**
 * AI + hardware contract tests (npm run test:ai) — the judge-facing evidence:
 *   1. 8 AM rush stays Good and load-adjusted (no false alarm)
 *   2. First-ride-of-day start-up jerk does NOT trigger an alert
 *   3. 30 s heartbeat silence => sensor_offline, grade kept, rider confirmation
 *   4. Duplicate msg_id retries => 200, no duplicate rows; nulls preserved
 *   5. Fake repair Held; real repair Verified and Grade A restored
 *   6. Days-left forecast works; mechanical leaderboard ranks the right part
 *   7. Resident QR SOS triggers a live P0 and syncs enroute/clear via WebSocket
 *   8. A real Pi box on a lift with simulated history is compared only with its own normal
 *
 * Fresh temp DB on a dedicated port. Run: npm run test:ai
 */
process.env.PORT = '8088';
process.env.DB_FILE = require('node:path').join(__dirname, 'ai.db');
process.env.ULIFT_DEVICE_KEY = 'test-key';
process.env.SEED_ON_START = 'true';

const fs = require('node:fs');
const path = require('node:path');
for (const f of ['ai.db', 'ai.db-wal', 'ai.db-shm']) {
  try { fs.unlinkSync(path.join(__dirname, f)); } catch {}
}

const KEY = 'test-key';
const BASE = `http://localhost:${process.env.PORT}`;
const post = (p, b, k) => fetch(BASE + p, { method: 'POST', headers: { 'Content-Type': 'application/json', ...(k ? { 'X-Device-Key': k } : {}) }, body: JSON.stringify(b) });
const get = (p, k) => fetch(BASE + p, { headers: k ? { 'X-Device-Key': k } : {} });

let passed = 0, failed = 0;
const check = (name, cond, extra = '') => {
  if (cond) { passed++; console.log(`  ok  ${name}`); }
  else { failed++; console.log(`FAIL  ${name} ${extra}`); }
};

async function waitForServer() {
  for (let i = 0; i < 50; i++) {
    try { if ((await get('/api/lifts')).ok) return; } catch {}
    await new Promise((r) => setTimeout(r, 200));
  }
  throw new Error('server did not start');
}

async function main() {
  require('../server/index');
  const dbm = require('../server/db');
  const ai = require('../server/ai');
  await waitForServer();

  /* ---- 1. 8 AM rush: 50 crowded rides stay Good, load-adjusted ---- */
  const rush = await (await post('/api/demo/rush', {})).json();
  check('rush stays grade A/B', ['A', 'B'].includes(rush.grade), `grade=${rush.grade}`);
  check('rush is load-adjusted', rush.load_adjusted === true && rush.stayed_good === true);

  /* ---- 2. first-ride-of-day jerk: outlier ignored, no alert ---- */
  const G = 'TEST-G-L1';
  const dayMs = 24 * 3600e3;
  for (let d = 6; d >= 1; d--) {
    for (let i = 0; i < 5; i++) {
      dbm.insertRide({
        lift_id: G, source: 'box', time: new Date(Date.now() - d * dayMs + i * 600e3).toISOString(),
        trip_s: 30, top_speed_mps: 1.0, start_jerk: 0.8, stop_jolt: 0.6, shake_rms: 0.03,
        door_open_s: 3.1, door_close_s: 3.3, door_jolt: 0.4, door_sound_db: 4.0
      });
    }
  }
  ai.learnBaselines(G);
  // Today: a known start-up spike on the first ride, then normal rides.
  dbm.insertRide({ lift_id: G, source: 'box', time: new Date(Date.now() - 10 * 3600e3).toISOString(), start_jerk: 0.8 * 3.5, stop_jolt: 0.6, trip_s: 30, shake_rms: 0.03, top_speed_mps: 1.0 });
  for (let i = 0; i < 9; i++) {
    dbm.insertRide({ lift_id: G, source: 'box', time: new Date(Date.now() - 8 * 3600e3 + i * 600e3).toISOString(), start_jerk: 0.8, stop_jolt: 0.6, trip_s: 30, shake_rms: 0.03, top_speed_mps: 1.0 });
  }
  const gRes = ai.processRide(G);
  check('start-up spike keeps grade A', gRes.grade === 'A', `grade=${gRes.grade} drift=${gRes.drift.toFixed(2)}`);
  const gAlerts = dbm.db.prepare(`SELECT COUNT(*) n FROM alerts WHERE lift_id = ? AND level IN ('P1','P2')`).get(G).n;
  check('start-up spike raises no alert', gAlerts === 0, `alerts=${gAlerts}`);

  /* ---- 4a. msg_id dedupe + null preservation ---- */
  const rideBody = { lift_id: 'SAMPLE-B-L2', source: 'box', msg_id: 'ai-null-1', trip_s: 30.5, start_jerk: 0.8, stop_jolt: 0.6, shake_rms: 0.03, door_open_s: null, door_close_s: null, door_jolt: null, door_sound_db: null };
  let r = await post('/api/rides', rideBody, KEY);
  check('ride with nulls -> 201', r.status === 201, String(r.status));
  r = await post('/api/rides', rideBody, KEY);
  check('duplicate ride msg_id -> 200 duplicate', r.status === 200 && (await r.json()).duplicate === true);
  const rides = await (await get('/api/lifts/SAMPLE-B-L2/rides?days=30')).json();
  const nullRows = rides.filter((x) => x.msg_id === 'ai-null-1');
  check('duplicate produced exactly one row', nullRows.length === 1);
  check('null sensor fields preserved (not 0)', nullRows[0].door_jolt === null && nullRows[0].door_sound_db === null && nullRows[0].door_jolt !== 0);

  /* ---- 6. wear: forecast works + leaderboard ranks door rollers first ---- */
  const wear = await (await post('/api/demo/wear', {})).json();
  check('wear ends at grade D (act now)', wear.final_grade === 'D', `grade=${wear.final_grade}`);
  check('days-left forecast produced', typeof wear.days_left === 'number' && wear.days_left >= 0 && wear.days_left <= 30, `days_left=${wear.days_left}`);
  const risk = await (await get('/api/lifts/SAMPLE-B-L2/risk')).json();
  check('leaderboard top part is door rollers/track after wear', risk[0].part === 'door_rollers_track', risk[0].part);
  check('brake lift D1 ranks brake first', (await (await get('/api/lifts/SAMPLE-D-L1/risk')).json())[0].part === 'brake');
  check('no_data parts sink to bottom', risk[risk.length - 1].score === null || risk.every((p, i) => i === 0 || (risk[i - 1].score ?? -1) >= (p.score ?? -1)));

  /* ---- 5. fake repair Held; real repair Verified; grade restores ---- */
  const fix1 = await (await post('/api/demo/fakefix', { phase: 1 })).json();
  check('fake repair -> Held', fix1.result === 'held');
  const proof1 = await (await get(`/api/workorders/${fix1.work_order}/proof`)).json();
  check('held proof keeps payment withheld (result held)', proof1.result === 'held');
  const fix2 = await (await post('/api/demo/fakefix', { phase: 2 })).json();
  check('real repair -> Verified + payment released', fix2.result === 'verified' && fix2.payment === 'Released');
  // After the real fix, post-fix readings replace the wear readings and the
  // grade returns to A (models days passing: bad rides roll out of the window).
  const { insertRide } = dbm;
  dbm.db.prepare(`DELETE FROM rides WHERE lift_id = 'SAMPLE-B-L2' AND simulated = 1 AND time > ?`)
    .run(new Date(Date.now() - 3 * 24 * 3600e3).toISOString());
  for (let d = 2; d >= 0; d--) {
    for (let i = 0; i < 15; i++) {
      insertRide({ lift_id: 'SAMPLE-B-L2', source: 'box', time: new Date(Date.now() - d * 24 * 3600e3 + i * 300e3).toISOString(), trip_s: 30, top_speed_mps: 1.0, start_jerk: 0.8, stop_jolt: 0.6, shake_rms: 0.03, door_open_s: 3.1, door_close_s: 3.3, door_jolt: 0.4, door_sound_db: 4.0 });
    }
  }
  const b2After = ai.processRide('SAMPLE-B-L2');
  check('grade restores to A after real fix', b2After.grade === 'A', `grade=${b2After.grade} drift=${b2After.drift.toFixed(2)}`);
  // Rider phones keep confirming the lift is fine after the fix.
  for (let i = 0; i < 8; i++) insertRide({ lift_id: 'SAMPLE-B-L2', source: 'rider', time: new Date(Date.now() - i * 300e3).toISOString(), trip_s: 30, top_speed_mps: 1.0, start_jerk: 0.8, stop_jolt: 0.6, shake_rms: 0.03 });

  /* ---- 3. heartbeat silence: sensor_offline, grade kept, rider confirmation ---- */
  dbm.db.prepare(`UPDATE boxes SET last_heartbeat = ? WHERE id = 'box-b-l2'`)
    .run(new Date(Date.now() - 40e3).toISOString()); // 40 s silent, skip the wait
  const stale = dbm.sweepBoxes();
  check('sweeper flags silent box', stale.some((b) => b.id === 'box-b-l2'));
  const dev = await (await get('/api/lifts/SAMPLE-B-L2', KEY)).json();
  check('status sensor_offline after 30 s silence', dev.status === 'sensor_offline', dev.status);
  check('grade still reported during sensor_offline', typeof dev.grade === 'string' && dev.grade.length === 1);
  check('sensor_online flag false', dev.sensor_online === false);
  const riderCount = dbm.riderRidesLast24h('SAMPLE-B-L2');
  check('rider confirmation available (lift OK per rider rides)', riderCount >= 5, `n=${riderCount}`);
  // Heartbeat recovers the box.
  r = await post('/api/heartbeat', { box_id: 'box-b-l2', lift_id: 'SAMPLE-B-L2', fw: '0.3.0' }, KEY);
  const dev2 = await (await get('/api/lifts/SAMPLE-B-L2', KEY)).json();
  check('heartbeat restores sensor_online', dev2.sensor_online === true && dev2.status !== 'sensor_offline');

  /* ---- 4b. P0 msg_id dedupe ---- */
  const p0Body = { lift_id: 'SAMPLE-B-L2', source: 'box', reason: 'stopped_between_floors', msg_id: 'ai-p0-dup', between_floors: [11, 12] };
  r = await post('/api/alerts/p0', p0Body, KEY);
  const p0id = (await r.json()).id;
  r = await post('/api/alerts/p0', p0Body, KEY);
  check('duplicate P0 msg_id -> 200, same id', r.status === 200 && (await r.json()).id === p0id);
  const p0rows = dbm.db.prepare(`SELECT COUNT(*) n FROM alerts WHERE msg_id = 'ai-p0-dup'`).get().n;
  check('duplicate P0 produced one row', p0rows === 1);
  await post(`/api/alerts/p0/${p0id}/resolve`, {});

  /* ---- 7. resident QR SOS: live P0 push + enroute + clear over WebSocket ---- */
  const WebSocket = require('ws');
  const ws = new WebSocket(`ws://localhost:${process.env.PORT}/ws`);
  const events = [];
  ws.on('message', (m) => { try { events.push(JSON.parse(m.toString())); } catch {} });
  await new Promise((res) => ws.on('open', res));
  const sosId = (await (await post('/api/alerts/p0', { lift_id: 'SAMPLE-B-L2', source: 'rider', reason: 'sos', sos_type: 'trapped', phones_in_car: 3, has_oku: true, msg_id: 'ai-sos-1' })).json()).id;
  await post(`/api/alerts/p0/${sosId}/enroute`, {});
  await post(`/api/alerts/p0/${sosId}/resolve`, {});
  await new Promise((r) => setTimeout(r, 300)); // let WS events arrive
  const types = events.map((e) => e.type);
  check('SOS pushed live as p0 event', events.some((e) => e.type === 'p0' && e.data.alert_id === sosId && e.data.sos_type === 'trapped' && e.data.phones_in_car === 3 && e.data.has_oku === true), JSON.stringify(types));
  check('enroute pushed live as p0_update', events.some((e) => e.type === 'p0_update' && e.data.alert_id === sosId && e.data.status === 'enroute'));
  check('clear pushed live as p0_resolved', events.some((e) => e.type === 'p0_resolved' && e.data.alert_id === sosId));

  // A real Pi heartbeat is pushed too, so open apps see a box come back online at once.
  await post('/api/heartbeat', { box_id: 'pi5-ai', lift_id: 'SAMPLE-B-L2', fw: '0.3.0' }, KEY);
  await post('/api/heartbeat', { box_id: 'studio-ai', lift_id: 'SAMPLE-B-L2', fw: '0.3.0', simulated: true });
  await new Promise((res) => setTimeout(res, 300));
  check('real heartbeat pushed live (simulated:false)', events.some((e) => e.type === 'heartbeat' && e.data.box_id === 'pi5-ai' && e.data.simulated === false));
  check('studio heartbeat pushed live flagged (simulated:true)', events.some((e) => e.type === 'heartbeat' && e.data.box_id === 'studio-ai' && e.data.simulated === true));
  const devAfter = await (await get('/api/lifts/SAMPLE-B-L2', KEY)).json();
  check('device view clears after resolve (grade-based status, open_p0 false)', devAfter.open_p0 === false && devAfter.status !== 'p0');
  ws.close();

  /* ---- 8. real Pi box on a lift with simulated history: like with like ---- */
  r = await post('/api/demo/reset', {});
  const before = await (await get('/api/lifts/SAMPLE-B-L2', KEY)).json();
  const woBefore = dbm.db.prepare('SELECT COUNT(*) n FROM work_orders').get().n;
  // Real sensor values on a different scale from the seeded "typical" ride. Times are sent the way
  // the Pi sends them (local +08:00), a few seconds ahead so they are the newest rides on the lift.
  const t0 = Date.now();
  const localIso = (ms) => new Date(ms + 8 * 3600e3).toISOString().replace('Z', '+08:00');
  const realRide = (n) => ({ lift_id: 'SAMPLE-B-L2', source: 'box', msg_id: `ai-real-${n}`, label: 'REAL',
    time: localIso(t0 + n * 1000),
    from_floor: 0, to_floor: 3, trip_s: 10.0, top_speed_mps: 1.05, start_jerk: 1.9, stop_jolt: 0.9,
    shake_rms: 0.095, door_open_s: null, door_close_s: null, door_jolt: 0.9, door_sound_db: null, busy: false });
  for (let n = 1; n <= 5; n++) await post('/api/rides', realRide(n), KEY);
  await new Promise((res) => setTimeout(res, 200));
  const after5 = await (await get('/api/lifts/SAMPLE-B-L2', KEY)).json();
  check('5 real rides do not change the simulated grade', after5.grade === before.grade, `${before.grade} -> ${after5.grade}`);
  check('real rides draft no work order before their own normal exists',
    dbm.db.prepare('SELECT COUNT(*) n FROM work_orders').get().n === woBefore);
  const full5 = await (await get('/api/lifts/SAMPLE-B-L2/full')).json();
  check('full view counts real rides and the learning target', full5.real_rides === 5 && full5.baseline_min_samples === 20, `${full5.real_rides}/${full5.baseline_min_samples}`);
  check('the latest ride is the real one, its +08:00 time stored in UTC', full5.latest_ride && full5.latest_ride.msg_id === 'ai-real-5'
    && full5.latest_ride.time === new Date(t0 + 5000).toISOString(), full5.latest_ride && full5.latest_ride.time);
  for (let n = 6; n <= 24; n++) await post('/api/rides', realRide(n), KEY);
  await new Promise((res) => setTimeout(res, 300));
  const realBase = dbm.db.prepare(`SELECT normal FROM baselines WHERE lift_id='SAMPLE-B-L2' AND origin='real' AND metric='start_jerk'`).get();
  check('after 20 real rides the box has its own normal', realBase && Math.abs(realBase.normal - 1.9) < 1e-9, JSON.stringify(realBase));
  const after24 = await (await get('/api/lifts/SAMPLE-B-L2', KEY)).json();
  check('a real ride at its own normal still leaves the grade alone', after24.grade === before.grade, `${before.grade} -> ${after24.grade}`);
  check('24 healthy real rides draft no work order', dbm.db.prepare('SELECT COUNT(*) n FROM work_orders').get().n === woBefore);
  r = await post('/api/rides', { ...realRide(25), msg_id: 'ai-label-sim', label: 'SIMULATED' }, KEY);
  const labelled = dbm.db.prepare(`SELECT simulated FROM rides WHERE msg_id = 'ai-label-sim'`).get();
  check('label SIMULATED is stored as simulated', labelled && labelled.simulated === 1);

  /* ---- reset leaves clean state ---- */
  r = await post('/api/demo/reset', {});
  check('demo reset ok', r.status === 200);

  console.log(`\n${passed} passed, ${failed} failed`);
  process.exit(failed ? 1 : 0);
}

main().catch((e) => { console.error(e); process.exit(1); });
