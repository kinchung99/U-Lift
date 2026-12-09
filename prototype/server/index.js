'use strict';
/**
 * U-Lift prototype server — REST API + WebSocket live push.
 *
 * Hardware endpoints (X-Device-Key required for box/device traffic):
 *   POST /api/rides       fast 201 reply, AI runs right after; msg_id dedupe = clean 200;
 *                         null sensor fields stay null; 400/422 on bad data; auto-creates
 *                         unknown lifts on first ride.
 *   POST /api/alerts/p0   entrapment from the Pi (reason: test | stopped_between_floors)
 *                         or resident SOS from the QR page; msg_id dedupe; WS push at once.
 *   POST /api/heartbeat   10 s cadence; queue/state/fw/temp recorded; silent 30 s => offline.
 *   GET  /api/lifts/{id}  compact device view: status order p0 > sensor_offline > grade,
 *                         ALWAYS with the latest AI grade.
 *
 * Human endpoints (open, demo-grade): /api/lifts, /full, /rides, /risk, /workorders,
 * /approve, /fixed, /proof, /reports, /passport, /overview, /decisions, /notices, /chat.
 * Demo endpoints: /api/demo/{ride,rush,boxoffline,wear,fakefix,p0,reset}.
 */
const express = require('express');
const http = require('node:http');
const path = require('node:path');

const dbm = require('./db');
const ai = require('./ai');
const live = require('./live');
const sim = require('./sim');
const { seed } = require('./seed');
const { deviceAuth, DEVICE_KEY } = require('./auth');
const liveSim = require('./live_sim');

const PORT = Number(process.env.PORT || 8080);
const SERVER_START_TIME = new Date().toISOString();
const app = express();
app.use(express.json());

/* Seed on first start when the DB is empty. */
const liftCount = dbm.db.prepare('SELECT COUNT(*) n FROM lifts').get().n;
if (liftCount === 0 && (process.env.SEED_ON_START || 'true') === 'true') seed();

/* Synthetic boxes: seeded boxes refresh their own heartbeat each sweep until a
   real Pi claims them (first heartbeat removes them from this set). */
const syntheticBoxes = new Set(
  dbm.db.prepare('SELECT id FROM boxes').all().map((b) => b.id)
);

/* ---------- live simulator (off by default, ULIFT_LIVE_SIM=1) ---------- */
if (process.env.ULIFT_LIVE_SIM === '1') {
  liveSim.start();
}

/* ---------- WebSocket hub + 10 s box sweeper ---------- */
const server = http.createServer(app);
live.init(server, { serverStartTime: SERVER_START_TIME });

setInterval(() => {
  // Refresh synthetic heartbeats (not suppressed, e.g. demo step 3).
  for (const boxId of syntheticBoxes) {
    if (!sim.suppressedBoxes.has(boxId)) {
      dbm.db.prepare('UPDATE boxes SET last_heartbeat = ?, sensor_online = 1 WHERE id = ?')
        .run(dbm.now(), boxId);
    }
  }
  const stale = dbm.sweepBoxes(); // > 30 s silent => sensor_online = 0
  for (const box of stale) {
    live.broadcast('box_offline', {
      box_id: box.id, lift_id: box.lift_id,
      rider_rides_24h: dbm.riderRidesLast24h(box.lift_id)
    });
  }
}, 10_000);

/* ---------- validation helpers ---------- */

const NUMERIC_RIDE_FIELDS = ['trip_s', 'top_speed_mps', 'start_jerk', 'stop_jolt',
  'shake_rms', 'door_open_s', 'door_close_s', 'door_jolt', 'door_sound_db'];

function badRequest(res, errors, code = 400) {
  return res.status(code).json({ error: 'validation failed', details: errors });
}

function validateRide(body) {
  const errors = [];
  if (!body.lift_id || typeof body.lift_id !== 'string') errors.push('lift_id is required (string)');
  if (!['box', 'rider'].includes(body.source)) errors.push("source must be 'box' or 'rider'");
  if (body.msg_id != null && typeof body.msg_id !== 'string') errors.push('msg_id must be a string');
  for (const f of NUMERIC_RIDE_FIELDS) {
    // null means "this box does not measure it" — valid; non-number is not.
    if (body[f] != null && typeof body[f] !== 'number') errors.push(`${f} must be a number or null`);
  }
  for (const f of ['from_floor', 'to_floor']) {
    if (body[f] != null && !Number.isInteger(body[f])) errors.push(`${f} must be an integer or null`);
  }
  if (body.time != null && Number.isNaN(Date.parse(body.time))) errors.push('time must be ISO 8601');
  return errors;
}

/* ---------- hardware endpoints ---------- */

// Rider-phone traffic has no device key; box traffic must present X-Device-Key.
function keyForBoxOnly(req, res, next) {
  if (req.body && req.body.source === 'rider') return next();
  return deviceAuth(req, res, next);
}

// Rides: rider phones need no key, and neither does a ride that explicitly declares
// itself SIMULATED (Hardware Studio / demo replay). Those are stored flagged
// simulated=1, so they can never pass for real hardware data. Anything else that
// claims to come from a box must present X-Device-Key.
function keyForRides(req, res, next) {
  const b = req.body || {};
  if (b.source === 'rider' || b.simulated === true) return next();
  return deviceAuth(req, res, next);
}

app.post('/api/rides', keyForRides, (req, res) => {
  const errors = validateRide(req.body);
  if (errors.length) return badRequest(res, errors, errors.some((e) => e.includes('required')) ? 400 : 422);

  const { id, duplicate } = dbm.insertRide(req.body);
  if (duplicate) return res.status(200).json({ id, duplicate: true });

  // Fast reply first (well under 5 s); the AI update runs right after.
  const lift = dbm.getLift(req.body.lift_id);
  res.status(201).json({ id, grade: lift.grade, status: ai.GRADES[lift.grade] });

  setImmediate(() => {
    const result = ai.processRide(req.body.lift_id);
    if (!result) return;
    live.broadcast('ride', {
      id, lift_id: req.body.lift_id, source: req.body.source,
      simulated: !!req.body.simulated, grade: result.grade,
      status: result.status, drift_ratio: result.drift
    });
    for (const ev of result.events) live.broadcast(ev.type, ev.data);
  });
});

app.post('/api/alerts/p0', keyForBoxOnly, (req, res) => {
  const b = req.body;
  if (!b.lift_id || typeof b.lift_id !== 'string') return badRequest(res, ['lift_id is required']);
  const reason = ['test', 'stopped_between_floors', 'sos'].includes(b.reason) ? b.reason : null;
  if (!reason) return badRequest(res, ["reason must be 'test' | 'stopped_between_floors' | 'sos'"], 422);

  const { id, duplicate } = dbm.insertP0({ ...b, reason });
  if (duplicate) return res.status(200).json({ id, duplicate: true });

  const alert = dbm.db.prepare('SELECT * FROM alerts WHERE id = ?').get(id);
  res.status(201).json({ id });
  live.broadcast('p0', {
    alert_id: id, lift_id: alert.lift_id, reason,
    between_floors: alert.between_floors ? JSON.parse(alert.between_floors) : null,
    car_power: alert.car_power, phones_in_car: alert.phones_in_car,
    own_alarm: !!alert.own_alarm, sos_type: alert.sos_type, has_oku: !!alert.has_oku,
    started_at: alert.created_at
  });
});

// Heartbeats: a real box must present X-Device-Key. A heartbeat that explicitly declares
// itself SIMULATED (Hardware Studio's virtual Pi) is accepted without one and every event
// it produces is flagged simulated, so it can never pass for a real box.
function keyUnlessSimulated(req, res, next) {
  if (req.body && req.body.simulated === true) return next();
  return deviceAuth(req, res, next);
}

app.post('/api/heartbeat', keyUnlessSimulated, (req, res) => {
  const b = req.body;
  if (!b.box_id || !b.lift_id) return badRequest(res, ['box_id and lift_id are required']);
  const simulated = b.simulated === true;
  dbm.ensureLift(b.lift_id);
  if (!simulated) syntheticBoxes.delete(b.box_id); // a real heartbeat claims the box
  dbm.upsertBox(b);
  // Push it: open apps update the box from "sensor offline" back to online at once,
  // and the Hardware Studio's 5G pipe lights up for a real Pi.
  live.broadcast('heartbeat', { box_id: b.box_id, lift_id: b.lift_id, online: true, simulated });
  res.json({ online: true, simulated, server_time: dbm.now() });
});

// Compact device view for the Pi screen + ESP32-S3 room light/watch.
app.get('/api/lifts/:id', deviceAuth, (req, res) => {
  const lift = dbm.getLift(req.params.id);
  if (!lift) return res.status(404).json({ error: 'unknown lift' });
  const openP0 = dbm.getOpenP0(lift.id);
  const box = dbm.db.prepare('SELECT * FROM boxes WHERE lift_id = ? ORDER BY last_heartbeat DESC LIMIT 1').get(lift.id);
  const sensorOnline = box ? !!box.sensor_online : null;
  // Let the Hardware Studio's 5G pipe light up when a real Pi screen / ESP32-S3 polls.
  live.broadcast('device_poll', { lift_id: lift.id, ua: req.get('User-Agent') || '' });
  res.json({
    id: lift.id, name: lift.name, block: lift.block,
    status: ai.deviceStatus(lift, openP0, sensorOnline, !!box),
    grade: lift.grade,                      // always the latest AI grade, even during P0/offline
    open_p0: !!openP0,
    sensor_online: sensorOnline,
    drift_ratio: lift.drift_ratio, days_left: lift.days_left,
    server_time: dbm.now()
  });
});

/* ---------- human UI endpoints ---------- */

app.get('/api/lifts', (req, res) => {
  const rows = dbm.db.prepare(`
    SELECT l.*, b.id box_id, b.sensor_online,
      (SELECT COUNT(*) FROM alerts a WHERE a.lift_id = l.id AND a.resolved_at IS NULL) open_alerts,
      (SELECT COUNT(*) FROM alerts a WHERE a.lift_id = l.id AND a.level='P0' AND a.resolved_at IS NULL) open_p0
    FROM lifts l LEFT JOIN boxes b ON b.lift_id = l.id
    ORDER BY l.block, l.name`).all();
  res.json(rows.map((l) => ({
    ...l,
    status: ai.deviceStatus(l, l.open_p0 > 0, boxTruthy(l.sensor_online), !!l.box_id),
    rider_rides_24h: dbm.riderRidesLast24h(l.id)
  })));
});
const boxTruthy = (v) => (v == null ? null : !!v);

app.get('/api/lifts/:id/full', (req, res) => {
  const lift = dbm.getLift(req.params.id);
  if (!lift) return res.status(404).json({ error: 'unknown lift' });
  const trend = ai.dailyDrift(lift.id, 30);
  const wos = dbm.db.prepare('SELECT * FROM work_orders WHERE lift_id = ? ORDER BY created_at DESC').all(lift.id);
  const proofs = dbm.db.prepare(`SELECT rp.* FROM repair_proofs rp
    JOIN work_orders w ON w.id = rp.work_order_id WHERE w.lift_id = ?`).all(lift.id);
  const box = dbm.db.prepare('SELECT * FROM boxes WHERE lift_id = ? ORDER BY last_heartbeat DESC LIMIT 1').get(lift.id) || null;
  const latestRide = dbm.db.prepare('SELECT * FROM rides WHERE lift_id = ? ORDER BY time DESC LIMIT 1').get(lift.id) || null;
  res.json({
    // status from the grade (p0 and sensor offline are shown from their own fields)
    lift: { ...lift, status: ai.deviceStatus(lift, null, true, false) },
    trend, forecast_days_left: lift.days_left,
    work_orders: wos, proofs,
    box, baselines: ai.getBaselines(lift.id), latest_ride: latestRide,
    risk_leaderboard: ai.riskLeaderboard(lift.id),
    // Real sensor rides so far: their own normal is learned after baseline_min_samples of them.
    real_rides: dbm.db.prepare('SELECT COUNT(*) n FROM rides WHERE lift_id = ? AND simulated = 0').get(lift.id).n,
    baseline_min_samples: ai.BASELINE_MIN_SAMPLES,
    open_p0: !!dbm.getOpenP0(lift.id),
    p0: dbm.getOpenP0(lift.id) || null,
    rider_rides_24h: dbm.riderRidesLast24h(lift.id)
  });
});

app.get('/api/lifts/:id/rides', (req, res) => {
  const days = Math.min(Number(req.query.days) || 30, 90);
  res.json(dbm.recentRides(req.params.id, days));
});

app.get('/api/lifts/:id/risk', (req, res) => {
  if (!dbm.getLift(req.params.id)) return res.status(404).json({ error: 'unknown lift' });
  res.json(ai.riskLeaderboard(req.params.id));
});

app.get('/api/workorders', (req, res) => {
  const status = req.query.status;
  const rows = status
    ? dbm.db.prepare('SELECT * FROM work_orders WHERE status = ? ORDER BY created_at DESC').all(status)
    : dbm.db.prepare('SELECT * FROM work_orders ORDER BY created_at DESC').all();
  res.json(rows.map((wo) => ({
    ...wo,
    lift: dbm.getLift(wo.lift_id),
    proof: dbm.db.prepare('SELECT * FROM repair_proofs WHERE work_order_id = ?').get(wo.id) || null
  })));
});

app.post('/api/workorders/:id/approve', (req, res) => {
  const wo = dbm.db.prepare('SELECT * FROM work_orders WHERE id = ?').get(req.params.id);
  if (!wo) return res.status(404).json({ error: 'unknown work order' });
  dbm.db.prepare(`UPDATE work_orders SET status='approved', approved_by=?, updated_at=? WHERE id=?`)
    .run(req.body.approved_by || 'Technician (demo)', dbm.now(), wo.id);
  const noticeId = sim.createNotice(wo.id);
  live.broadcast('workorder', { id: wo.id, status: 'approved', lift_id: wo.lift_id });
  res.json({ id: wo.id, status: 'approved', notice_id: noticeId });
});

app.post('/api/workorders/:id/fixed', (req, res) => {
  const proof = ai.markFixed(req.params.id);
  if (!proof) return res.status(404).json({ error: 'unknown work order' });
  live.broadcast('workorder', { id: req.params.id, status: 'fixed' });
  live.broadcast('proof', { work_order_id: req.params.id, result: 'pending', before_ratio: proof.before_ratio });
  res.json(proof);
});

app.get('/api/workorders/:id/proof', (req, res) => {
  const proof = dbm.db.prepare('SELECT * FROM repair_proofs WHERE work_order_id = ?').get(req.params.id);
  if (!proof) return res.status(404).json({ error: 'no proof yet' });
  res.json(proof);
});

app.post('/api/reports', (req, res) => {
  const { lift_id, lang = 'en', text = '' } = req.body;
  if (!lift_id) return badRequest(res, ['lift_id is required']);
  if (!['en', 'ms', 'zh'].includes(lang)) return badRequest(res, ["lang must be 'en' | 'ms' | 'zh'"], 422);
  dbm.ensureLift(lift_id);
  const info = dbm.db.prepare('INSERT INTO reports (lift_id, lang, text, created_at) VALUES (?,?,?,?)')
    .run(lift_id, lang, String(text).slice(0, 500), dbm.now());
  res.status(201).json({ id: info.lastInsertRowid });
});

app.get('/api/reports', (req, res) => {
  res.json(dbm.db.prepare('SELECT * FROM reports ORDER BY created_at DESC LIMIT 100').all());
});

app.get('/api/passport/:code', (req, res) => {
  const lift = dbm.db.prepare('SELECT * FROM lifts WHERE lift_code = ?').get(req.params.code);
  if (!lift) return res.status(404).json({ error: 'unknown lift code' });
  const wo = dbm.db.prepare(`SELECT * FROM work_orders WHERE lift_id = ? AND status IN ('approved','fixed')
    ORDER BY updated_at DESC LIMIT 1`).get(lift.id);
  const proof = dbm.db.prepare(`SELECT rp.* FROM repair_proofs rp
    JOIN work_orders w ON w.id = rp.work_order_id
    WHERE w.lift_id = ? AND rp.result = 'verified' ORDER BY rp.id DESC LIMIT 1`).get(lift.id);
  res.json({
    lift_code: lift.lift_code, name: `${lift.block} · ${lift.name}`, block: lift.block,
    grade: lift.grade, status: ai.GRADES[lift.grade],
    open_p0: !!dbm.getOpenP0(lift.id),
    fix_booked: wo ? { part: wo.part, slot: wo.slot, status: wo.status } : null,
    last_repair: proof ? { before_ratio: proof.before_ratio, after_ratio: proof.after_ratio, rides_checked: proof.rides_checked, verified: true } : null,
    rider_rides_24h: dbm.riderRidesLast24h(lift.id)
  });
});

app.get('/api/overview', (req, res) => {
  const lifts = dbm.db.prepare('SELECT * FROM lifts').all();
  const counts = { good: 0, watch: 0, act_now: 0, out_of_service: 0 };
  for (const l of lifts) {
    const s = ai.deviceStatus(l, !!dbm.getOpenP0(l.id), null, false);
    counts[s] = (counts[s] || 0) + 1;
  }
  res.json({
    counts,
    downtime_monthly: [ // labelled "sample" on the dashboard
      { month: 'Jul', hours: 9.5 }, { month: 'Aug', hours: 8.0 }, { month: 'Sep', hours: 7.2 },
      { month: 'Oct', hours: 4.1 }, { month: 'Nov', hours: 2.6 }
    ]
  });
});

app.get('/api/decisions', (req, res) => {
  const lifts = dbm.db.prepare('SELECT * FROM lifts').all();
  const rows = lifts
    .filter((l) => ['C', 'D'].includes(l.grade))
    .map((l) => {
      const sibling = l.sibling_id ? dbm.getLift(l.sibling_id) : null;
      const lastWorking = sibling && sibling.stopped === 1;
      const impact = (1 + l.serves_oku / 50 + (lastWorking ? 2 : 0)) / Math.max(l.days_left || 30, 1);
      const alert = dbm.db.prepare(`SELECT * FROM alerts WHERE lift_id = ? AND resolved_at IS NULL
        AND level IN ('P1','P2') ORDER BY id DESC LIMIT 1`).get(l.id);
      const wo = dbm.db.prepare(`SELECT * FROM work_orders WHERE lift_id = ?
        ORDER BY created_at DESC LIMIT 1`).get(l.id);
      return {
        lift_id: l.id, block: l.block, name: l.name, grade: l.grade,
        finding: alert ? alert.finding : 'Drift detected',
        likely_part: alert ? alert.likely_part : null,
        days_left: l.days_left, serves_oku: l.serves_oku, last_working_lift: !!lastWorking,
        impact_score: Math.round(impact * 100) / 100,
        work_order: wo ? { id: wo.id, status: wo.status, part: wo.part, slot: wo.slot } : null
      };
    })
    .sort((a, b) => b.impact_score - a.impact_score);
  res.json(rows);
});

app.get('/api/notices', (req, res) => {
  const rows = req.query.block
    ? dbm.db.prepare('SELECT * FROM notices WHERE block = ? ORDER BY sent_at DESC').all(req.query.block)
    : dbm.db.prepare('SELECT * FROM notices ORDER BY sent_at DESC').all();
  res.json(rows);
});

/* Rule-based WorkBuddy stub over the live DB (labelled "demo stub" in the UI). */
app.post('/api/chat', (req, res) => {
  const q = String(req.body.message || '').toLowerCase();
  const lifts = dbm.db.prepare('SELECT * FROM lifts').all();
  const ranked = lifts
    .map((l) => ({ l, score: (1 + l.serves_oku / 50) / Math.max(l.days_left || 30, 1) }))
    .sort((a, b) => b.score - a.score);
  const top = ranked.find((r) => ['C', 'D'].includes(r.l.grade));

  if (/which lift|attention|this week/.test(q) && top) {
    const { l } = top;
    return res.json({
      reply: `${l.block} ${l.name} needs attention first. Drift is ${l.drift_ratio.toFixed(2)}x ` +
        `(grade ${l.grade})${l.days_left != null ? `, about ${Math.round(l.days_left)} days to fix-now` : ''}. ` +
        `It serves ${l.serves_oku} elderly/OKU units. Shall I draft a work order?`,
      actions: [{ type: 'draft_work_order', lift_id: l.id }]
    });
  }
  const m = /why|evidence|explain/.test(q) && /SAMPLE-[A-F]-L[12]/i.exec(req.body.message || '');
  if (m) {
    const l = dbm.getLift(m[0].toUpperCase());
    if (l) {
      const board = ai.riskLeaderboard(l.id);
      const topPart = board[0];
      return res.json({
        reply: `${l.block} ${l.name}: drift ${l.drift_ratio.toFixed(2)}x, grade ${l.grade}. ` +
          `Top mechanical risk: ${topPart.label} (${topPart.score ?? '—'}x). ` +
          `${dbm.riderRidesLast24h(l.id)} rider rides in the last 24 h agree.`,
        actions: [{ type: 'show_lift', lift_id: l.id }]
      });
    }
  }
  if (/approve/.test(q)) {
    const wo = dbm.db.prepare(`SELECT * FROM work_orders WHERE status='draft' ORDER BY created_at DESC LIMIT 1`).get();
    if (wo) return res.json({ reply: `Work order ${wo.id} (${wo.part}, ${wo.slot}) is ready. Tap Approve to book it — a person always confirms.`, actions: [{ type: 'approve_work_order', id: wo.id }] });
  }
  res.json({ reply: 'Ask me: "Which lift needs attention this week, and why?" — I can explain, draft a work order, or show evidence. (WorkBuddy demo stub)', actions: [] });
});

/* ---------- demo endpoints (6 steps + reset) ---------- */

function demoWrap(res, fn, events = []) {
  try {
    const out = fn();
    for (const [type, data] of events) {
      const d = typeof data === 'function' ? data(out) : data;
      if (d) live.broadcast(type, d); // a builder returns null when there is nothing to announce
    }
    res.json(out);
  } catch (e) {
    console.error('[demo]', e);
    res.status(500).json({ error: String(e.message || e) });
  }
}

const bodyLift = (req, fallback = 'SAMPLE-B-L2') => (req.body && req.body.lift_id) || fallback;

// One simulated box ride with caller-supplied sensor multipliers (Hardware Studio "Send Ride").
app.post('/api/demo/ride', (req, res) => demoWrap(res, () => sim.demoRide(bodyLift(req), (req.body && req.body.mult) || {}, !!(req.body && req.body.busy)), [
  ['ride', (out) => ({ id: out.ride_id, lift_id: out.lift_id, source: 'box', simulated: true, busy: out.busy, grade: out.grade, status: out.status, drift_ratio: out.drift })]
]));
// Replays push a summary event so every open screen refreshes, not just the caller.
app.post('/api/demo/rush', (req, res) => demoWrap(res, sim.demoRush, [
  ['ride', (out) => ({ id: null, lift_id: out.lift_id, source: 'box', simulated: true, busy: true, rides: out.rides, grade: out.grade, drift_ratio: out.drift_ratio })]
]));
app.post('/api/demo/boxoffline', (req, res) => demoWrap(res, () => sim.demoBoxOffline(bodyLift(req)), [
  ['box_offline', (out) => ({ box_id: out.box_id, lift_id: out.lift_id, rider_rides_24h: out.rider_rides_24h })]
]));
app.post('/api/demo/boxonline', (req, res) => demoWrap(res, () => sim.demoBoxOnline(bodyLift(req))));
// One synthetic heartbeat from the studio's virtual Pi 5 (10 s cadence while "ON").
app.post('/api/demo/hb', (req, res) => demoWrap(res, () => sim.demoHb(bodyLift(req), req.body || {}), [
  ['heartbeat', (out) => ({ box_id: out.box_id, lift_id: out.lift_id, online: true, simulated: true })]
]));
app.post('/api/demo/wear', (req, res) => demoWrap(res, () => sim.demoWear(bodyLift(req)), [
  ['grade', (out) => ({ lift_id: out.lift_id, grade: out.final_grade, days_left: out.days_left })],
  ['workorder', (out) => (out.work_order ? { id: out.work_order.id, status: out.work_order.status, lift_id: out.lift_id, part: out.work_order.part } : null)]
]));
app.post('/api/demo/fakefix', (req, res) => {
  const phase = Number(req.body.phase || req.query.phase || 1);
  demoWrap(res, () => sim.demoFix(phase, bodyLift(req)), [
    ['workorder', (out) => out.work_order ? { id: out.work_order, status: phase === 1 ? 'fixed' : 'verified' } : {}],
    ['proof', (out) => out.events && out.events.length ? out.events[out.events.length - 1] : { work_order_id: out.work_order, result: out.result }]
  ]);
});
app.post('/api/demo/p0', (req, res) => demoWrap(res, () => sim.demoP0(bodyLift(req)), [
  ['p0', (out) => ({
    alert_id: out.alert.id, lift_id: out.alert.lift_id, reason: 'test',
    between_floors: out.alert.between_floors ? JSON.parse(out.alert.between_floors) : null,
    car_power: out.alert.car_power, phones_in_car: out.alert.phones_in_car,
    own_alarm: !!out.alert.own_alarm, started_at: out.alert.created_at
  })]
]));
app.post('/api/demo/reset', (req, res) => {
  demoWrap(res, sim.reset, [['reset', {}]]);
  // Re-seed replaced every box row: refresh the synthetic set and release suppressions.
  for (const id of dbm.db.prepare('SELECT id FROM boxes').all().map((b) => b.id)) syntheticBoxes.add(id);
  sim.suppressedBoxes.clear();
});

/* Resolve a P0 (technician "I'm on my way" / resolved). */
app.post('/api/alerts/p0/:id/resolve', (req, res) => {
  dbm.db.prepare('UPDATE alerts SET resolved_at = ? WHERE id = ?').run(dbm.now(), req.params.id);
  live.broadcast('p0_resolved', { alert_id: Number(req.params.id) });
  res.json({ id: Number(req.params.id), resolved: true });
});

/* Technician taps "I'm on my way" — residents watching the SOS see it live. */
app.post('/api/alerts/p0/:id/enroute', (req, res) => {
  live.broadcast('p0_update', { alert_id: Number(req.params.id), status: 'enroute' });
  res.json({ id: Number(req.params.id), status: 'enroute' });
});

/* ---------- kiosk endpoints (human, no device key — demo-grade like /api/lifts) ---------- */

/** GET /api/kiosk/summary — one call for the kiosk header + Pi box card. */
app.get('/api/kiosk/summary', (req, res) => {
  const piLiftId = req.query.box || 'TEST-REPLAY-L1';
  const lifts = dbm.db.prepare('SELECT * FROM lifts').all();
  const buildingLifts = lifts.filter((l) => l.id !== piLiftId);
  const liftsInService = buildingLifts.filter((l) => l.stopped === 0).length;

  // Rides today: count of rides since midnight (local time, stored as UTC ISO).
  const midnight = new Date();
  midnight.setHours(0, 0, 0, 0);
  const ridesToday = dbm.db.prepare('SELECT COUNT(*) n FROM rides WHERE time > ?').get(midnight.toISOString()).n;

  // Open alerts across building lifts.
  const openAlerts = dbm.db.prepare(`SELECT COUNT(*) n FROM alerts WHERE resolved_at IS NULL`).get().n;
  const openP0 = dbm.db.prepare(`SELECT COUNT(*) n FROM alerts WHERE level='P0' AND resolved_at IS NULL`).get().n;

  // Next fix due: min days_left across non-null building lifts.
  const fixLifts = buildingLifts.filter((l) => l.days_left != null && l.stopped === 0);
  const nextFix = fixLifts.length
    ? fixLifts.reduce((min, l) => (l.days_left < min.days_left ? l : min))
    : null;

  // Pi box status from the ?box= lift's box row.
  const piBox = dbm.db.prepare('SELECT * FROM boxes WHERE lift_id = ? ORDER BY last_heartbeat DESC LIMIT 1').get(piLiftId);

  res.json({
    building: buildingLifts[0]?.building || 'PPR Sample Heights',
    lifts_total: buildingLifts.length,
    lifts_in_service: liftsInService,
    rides_today: ridesToday,
    open_alerts: openAlerts,
    open_p0: openP0,
    next_fix_days: nextFix ? Math.round(nextFix.days_left) : null,
    next_fix_lift: nextFix ? nextFix.id : null,
    pi_lift: piBox ? {
      id: piLiftId, box_id: piBox.id, online: !!piBox.sensor_online,
      last_heartbeat: piBox.last_heartbeat, queue_count: piBox.queue_count ?? 0,
      temp_c: piBox.temp_c
    } : { id: piLiftId, box_id: null, online: false, last_heartbeat: null, queue_count: 0, temp_c: null },
    server_version: SERVER_START_TIME,
    generated_at: dbm.now()
  });
});

/** GET /api/kiosk/events?limit=20 — recent events across all lifts for the feed. */
app.get('/api/kiosk/events', (req, res) => {
  const limit = Math.min(Number(req.query.limit) || 20, 50);
  const events = [];

  // Recent rides (ride events)
  const rides = dbm.db.prepare(
    `SELECT r.*, l.block, l.name FROM rides r JOIN lifts l ON l.id = r.lift_id
     ORDER BY r.time DESC LIMIT ?`
  ).all(limit);
  for (const r of rides) {
    events.push({
      time: r.time, lift_id: r.lift_id, type: 'ride',
      simulated: !!r.simulated,
      detail: `${r.from_floor ?? '?'}→${r.to_floor ?? '?'}`
    });
  }

  // Open P0 alerts
  const p0s = dbm.db.prepare(
    `SELECT a.*, l.block FROM alerts a JOIN lifts l ON l.id = a.lift_id
     WHERE a.level='P0' AND a.resolved_at IS NULL ORDER BY a.created_at DESC LIMIT ?`
  ).all(limit);
  for (const a of p0s) {
    events.push({
      time: a.created_at, lift_id: a.lift_id, type: 'p0',
      simulated: a.source !== 'rider',
      detail: a.reason || 'entrapment'
    });
  }

  // Recent work orders
  const wos = dbm.db.prepare(
    `SELECT w.*, l.block FROM work_orders w JOIN lifts l ON l.id = w.lift_id
     ORDER BY w.created_at DESC LIMIT ?`
  ).all(limit);
  for (const w of wos) {
    events.push({
      time: w.created_at, lift_id: w.lift_id, type: 'workorder',
      simulated: true,
      detail: `${w.id} ${w.status}`
    });
  }

  // Sort newest first, trim to limit.
  events.sort((a, b) => b.time.localeCompare(a.time));
  res.json(events.slice(0, limit));
});

/** GET /api/version — server start time, for kiosk auto-reload on restart. */
app.get('/api/version', (req, res) => {
  res.json({ server_version: SERVER_START_TIME });
});

/* ---------- static frontends (manager / tech / resident / passport) ---------- */
app.use(express.static(path.join(__dirname, '..', 'public')));

/* Public Lift Passport: /p/LB-0212 -> standalone page, no login. */
app.get('/p/:liftCode', (req, res) => {
  res.sendFile(path.join(__dirname, '..', 'public', 'passport', 'index.html'));
});

server.listen(PORT, () => {
  console.log(`[ulift] API + WS on http://localhost:${PORT}`);
  console.log(`[ulift] device key ${DEVICE_KEY ? 'set (X-Device-Key enforced)' : 'NOT set (dev mode, check skipped)'}`);
});
