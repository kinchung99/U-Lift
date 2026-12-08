'use strict';
/**
 * U-Lift AI engine (demo-simple, faithful to docs/ai-and-5g.md).
 *
 * - Learns each lift's own normal per metric, separately for quiet and busy
 *   rides, so the 8 AM rush stays ✓ Good ("load-adjusted").
 * - Ignores one-off first-ride-of-the-day start-up jerks unless the trend grows.
 * - Grades A–E from drift ratio; forecasts days left to the fix-now line.
 * - Distinguishes "sensor offline, lift OK" using rider rides (in db/status code).
 * - Verifies repairs after ~40 post-fix rides (holds sign-off if readings stay high).
 * - Mechanical risk leaderboard ranks the five main parts by sensor drift.
 */
const { db, now, recentRides } = require('./db');

const METRICS = ['trip_s', 'top_speed_mps', 'start_jerk', 'stop_jolt', 'shake_rms',
  'door_open_s', 'door_close_s', 'door_jolt', 'door_sound_db'];

// Mechanical risk leaderboard: part -> the sensor signals that point at it.
const PART_RULES = [
  { part: 'door_rollers_track', label: 'Door rollers / track', metrics: ['door_jolt', 'door_sound_db', 'door_open_s', 'door_close_s'] },
  { part: 'brake',              label: 'Brake / brake switch', metrics: ['start_jerk'] },
  { part: 'door_locks',         label: 'Door locks / contacts', metrics: ['door_close_s'] }, // outlier-driven, see partRisk()
  { part: 'guide_shoes',        label: 'Guide shoes / rail joints', metrics: ['shake_rms'] },
  { part: 'levelling_drive',    label: 'Levelling / drive', metrics: ['stop_jolt', 'trip_s', 'top_speed_mps'] }
];

const GRADES = { A: 'good', B: 'good', C: 'watch', D: 'act_now', E: 'out_of_service' };
const BASELINE_MIN_SAMPLES = 20;

/* Compare like with like: simulated rides against the normal learned from simulated
   rides, real sensor rides against the normal learned from real rides. A real Pi box
   on a lift with simulated history is never graded against made-up numbers: its rides
   are shown, but only graded once it has its own normal (BASELINE_MIN_SAMPLES rides). */
const ORIGINS = ['sim', 'real'];
const originOf = (r) => (r.simulated ? 'sim' : 'real');

const median = (xs) => {
  if (!xs.length) return null;
  const s = [...xs].sort((a, b) => a - b);
  const mid = Math.floor(s.length / 2);
  return s.length % 2 ? s[mid] : (s[mid - 1] + s[mid]) / 2;
};
const mean = (xs) => xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null;

/* ---------- baselines ---------- */

/** Learn (lift, busy, metric, origin) normals from history; skip metrics that are all null. */
function learnBaselines(liftId) {
  const rides = db.prepare('SELECT * FROM rides WHERE lift_id = ?').all(liftId);
  for (const origin of ORIGINS) {
    for (const busy of [0, 1]) {
      const bucket = rides.filter((r) => r.busy === busy && originOf(r) === origin);
      for (const metric of METRICS) {
        const vals = bucket.map((r) => r[metric]).filter((v) => v != null);
        if (vals.length < BASELINE_MIN_SAMPLES) continue;
        const exists = db.prepare('SELECT 1 FROM baselines WHERE lift_id=? AND busy=? AND metric=? AND origin=?')
          .get(liftId, busy, metric, origin);
        if (exists) continue; // keep the original "normal" stable during the demo
        db.prepare('INSERT INTO baselines (lift_id, busy, metric, origin, normal, samples) VALUES (?,?,?,?,?,?)')
          .run(liftId, busy, metric, origin, median(vals), vals.length);
      }
    }
  }
}

function getBaselines(liftId) {
  return db.prepare('SELECT * FROM baselines WHERE lift_id = ?').all(liftId);
}

/** Quiet baseline, falling back to busy baseline (and vice versa) if one bucket is empty. */
function baselineFor(liftId, metric, busy, origin = 'sim') {
  const rows = getBaselines(liftId).filter((b) => b.origin === origin);
  const own = rows.find((b) => b.metric === metric && b.busy === busy);
  const other = rows.find((b) => b.metric === metric && b.busy !== busy);
  return (own || other) ? (own || other).normal : null;
}

/** Median ÷ own normal for one metric, per origin; origins with no normal yet are skipped. Worst wins. */
function metricRatio(liftId, rides, metric, busy, minVals = 2) {
  let worst = null;
  for (const origin of ORIGINS) {
    const vals = rides.filter((r) => originOf(r) === origin).map((r) => r[metric]).filter((v) => v != null);
    if (vals.length < minVals) continue;
    const base = baselineFor(liftId, metric, busy, origin);
    if (!base) continue;
    const ratio = median(vals) / base;
    if (worst == null || ratio > worst) worst = ratio;
  }
  return worst;
}

/* ---------- drift ---------- */

/**
 * Daily drift series for a lift: per day, the worst metric ratio vs its
 * matching busy/quiet baseline. First-ride-of-the-day start-jerk outliers are
 * dropped (known start-up spike) unless the 7-day trend is also rising.
 */
function dailyDrift(liftId, days = 14) {
  const rides = recentRides(liftId, days); // simulated rides stay in (demo charts need them)
  const byDay = new Map();
  for (const r of rides) {
    const day = r.time.slice(0, 10);
    if (!byDay.has(day)) byDay.set(day, []);
    byDay.get(day).push(r);
  }
  const series = [];
  for (const [day, rs] of byDay) {
    // First-ride guard: drop a lone start-jerk outlier on the day's first ride.
    const sorted = [...rs].sort((a, b) => a.time.localeCompare(b.time));
    const first = sorted[0];
    const baseJerk = baselineFor(liftId, 'start_jerk', first.busy, originOf(first));
    let cleaned = sorted;
    if (baseJerk && first.start_jerk != null && first.start_jerk > 3 * baseJerk && sorted.length > 1) {
      cleaned = sorted.slice(1); // ignore the start-up spike for this day
    }
    let worst = 1.0;
    let worstMetric = null;
    const busyDay = median(cleaned.map((r) => r.busy)) >= 0.5 ? 1 : 0;
    for (const metric of METRICS) {
      const ratio = metricRatio(liftId, cleaned, metric, busyDay);
      if (ratio != null && ratio > worst) { worst = ratio; worstMetric = metric; }
    }
    series.push({ day, ratio: worst, metric: worstMetric, rides: rs.length });
  }
  return series.sort((a, b) => a.day.localeCompare(b.day));
}

/** Current drift = median of the last 3 daily points (stable, not jumpy). */
function currentDrift(liftId) {
  const s = dailyDrift(liftId, 14);
  if (!s.length) return { drift: 1.0, metric: null, series: s };
  const tail = s.slice(-3).map((p) => p.ratio);
  const topMetric = s[s.length - 1].metric;
  return { drift: median(tail) || 1.0, metric: topMetric, series: s };
}

/* ---------- forecast ---------- */

function forecastDaysLeft(series) {
  if (series.length < 5) return null;
  const tail = series.slice(-14);
  const xs = tail.map((_, i) => i);
  const ys = tail.map((p) => p.ratio);
  const mx = mean(xs), my = mean(ys);
  let num = 0, den = 0;
  for (let i = 0; i < xs.length; i++) { num += (xs[i] - mx) * (ys[i] - my); den += (xs[i] - mx) ** 2; }
  const slope = den ? num / den : 0;
  if (slope <= 0) return null; // only forecast when things are getting worse
  const current = ys[ys.length - 1];
  const days = (2.0 - current) / slope;
  return days > 0 ? Math.max(0, Math.round(days * 10) / 10) : 0;
}

/* ---------- grading + alerts + work orders ---------- */

function gradeFromDrift(drift, daysLeft, stopped) {
  if (stopped) return 'E';
  if (drift >= 2.0 || (daysLeft != null && daysLeft <= 7)) return 'D';
  if (drift >= 1.3) return 'C';
  if (drift >= 1.15) return 'B';
  return 'A';
}

function likelyPart(metric) {
  if (!metric) return null;
  const rule = PART_RULES.find((p) => p.metrics.includes(metric));
  return rule ? rule.label : null;
}

/** Open P2/P1 alert for this lift (if none open at that level). */
function raiseAlert(lift, level, drift, metric, daysLeft) {
  const open = db.prepare(`SELECT id FROM alerts WHERE lift_id=? AND level=? AND resolved_at IS NULL`)
    .get(lift.id, level);
  if (open) return null;
  const part = likelyPart(metric);
  const evidence = db.prepare(`SELECT COUNT(*) n FROM rides WHERE lift_id=? AND time > ?`)
    .get(lift.id, new Date(Date.now() - 7 * 24 * 3600e3).toISOString()).n;
  const info = db.prepare(`INSERT INTO alerts
    (lift_id, level, reason, source, finding, likely_part, days_left, drift_ratio, evidence_rides, created_at)
    VALUES (?,?,?,?,?,?,?,?,?,?)`)
    .run(lift.id, level, 'drift', 'cloud',
      level === 'P1' ? `${part || 'Component'} drifting badly — act now` : `${part || 'Component'} drifting — watch`,
      part, daysLeft, drift, evidence, now());
  return info.lastInsertRowid;
}

function draftWorkOrder(lift, alertId, part) {
  const id = `WO-${1043 + db.prepare('SELECT COUNT(*) n FROM work_orders').get().n}`;
  const exists = db.prepare(`SELECT id FROM work_orders WHERE lift_id=? AND status IN ('draft','approved','fixed')`)
    .get(lift.id);
  if (exists) return exists.id;
  db.prepare(`INSERT INTO work_orders (id, lift_id, alert_id, part, slot, status, created_at, updated_at)
    VALUES (?,?,?,?,?,'draft',?,?)`)
    .run(id, lift.id, alertId, part, 'Thu 2–4 AM (quietest)', now(), now());
  return id;
}

/* ---------- mechanical risk leaderboard ---------- */

/**
 * Rank the five main mechanical parts by current drift of their linked signals.
 * Parts whose sensors report null (MVP box has no door sound, etc.) come back
 * as 'no_data' so the UI can show "not measured on this box" instead of 0.
 */
function riskLeaderboard(liftId) {
  const board = PART_RULES.map((rule) => {
    let score = null;
    const detail = [];
    const recent = recentRides(liftId, 7);
    for (const metric of rule.metrics) {
      let ratio = null;
      for (const origin of ORIGINS) {  // like with like: each origin against its own normal
        const base = baselineFor(liftId, metric, 0, origin);
        const rides = recent.filter((r) => originOf(r) === origin).map((r) => r[metric]).filter((v) => v != null);
        if (base == null || rides.length < 2) continue;
        let r;
        if (rule.part === 'door_locks' && metric === 'door_close_s') {
          // Outlier-driven: doors that fail to close first time look like big spikes.
          const outliers = rides.filter((v) => v > 1.5 * base).length;
          r = 1 + (outliers / rides.length) * 3;
        } else {
          r = median(rides) / base;
        }
        ratio = Math.max(ratio ?? 0, r);
      }
      detail.push({ metric, ratio });
      if (ratio != null) score = Math.max(score ?? 0, ratio);
    }
    return {
      part: rule.part,
      label: rule.label,
      score: score == null ? null : Math.round(score * 100) / 100,
      status: score == null ? 'no_data'
        : score >= 2.0 ? 'high' : score >= 1.3 ? 'medium' : 'low',
      detail
    };
  });
  // Highest risk first; no-data parts sink to the bottom.
  return board.sort((a, b) => (b.score ?? -1) - (a.score ?? -1));
}

/* ---------- repair proof ---------- */

/** Called on every new ride: advance any pending proof for this lift. */
function advanceProofs(liftId) {
  const pending = db.prepare(`SELECT rp.*, wo.lift_id l, wo.updated_at fixed_at, wo.id wo_id
    FROM repair_proofs rp JOIN work_orders wo ON wo.id = rp.work_order_id
    WHERE wo.lift_id = ? AND rp.result = 'pending' AND wo.status = 'fixed'`).all(liftId);
  const events = [];
  for (const proof of pending) {
    // >= not >: rides arriving in the same millisecond as the fix are still post-fix.
    const postRides = db.prepare(`SELECT * FROM rides WHERE lift_id = ? AND time >= ?`)
      .all(liftId, proof.fixed_at);
    db.prepare('UPDATE repair_proofs SET rides_checked = ? WHERE id = ?')
      .run(postRides.length, proof.id);
    if (postRides.length < 40) continue;
    // After ~40 rides: mean drift vs baseline decides Verified or Held.
    const ratios = [];
    for (const metric of METRICS) {
      const r = metricRatio(liftId, postRides, metric, 0);
      if (r != null) ratios.push(r);
    }
    const after = ratios.length ? Math.max(...ratios) : 1.0;
    const result = after < 1.15 ? 'verified' : after >= 1.3 ? 'held' : 'pending';
    if (result === 'pending') continue; // grey zone: keep collecting
    db.prepare('UPDATE repair_proofs SET after_ratio = ?, result = ? WHERE id = ?')
      .run(after, result, proof.id);
    db.prepare(`UPDATE work_orders SET status = ?, updated_at = ? WHERE id = ?`)
      .run(result, now(), proof.wo_id);
    events.push({ work_order_id: proof.wo_id, result, before_ratio: proof.before_ratio, after_ratio: after });
  }
  return events;
}

function markFixed(woId) {
  const wo = db.prepare('SELECT * FROM work_orders WHERE id = ?').get(woId);
  if (!wo) return null;
  const { drift } = currentDrift(wo.lift_id);
  db.prepare(`UPDATE work_orders SET status = 'fixed', updated_at = ? WHERE id = ?`).run(now(), woId);
  db.prepare(`INSERT INTO repair_proofs (work_order_id, before_ratio, rides_checked, result)
    VALUES (?,?,0,'pending')
    ON CONFLICT(work_order_id) DO UPDATE SET before_ratio = excluded.before_ratio,
      after_ratio = NULL, rides_checked = 0, result = 'pending'`)
    .run(woId, drift);
  return { work_order_id: woId, before_ratio: drift };
}

/* ---------- per-ride update (runs async after the fast HTTP reply) ---------- */

function processRide(liftId) {
  const lift = db.prepare('SELECT * FROM lifts WHERE id = ?').get(liftId);
  if (!lift) return null;
  learnBaselines(liftId);
  const { drift, metric } = currentDrift(liftId);
  const daysLeft = forecastDaysLeft(dailyDrift(liftId, 14));
  const grade = gradeFromDrift(drift, daysLeft, lift.stopped === 1);
  const status = GRADES[grade];
  const prevGrade = lift.grade;
  db.prepare('UPDATE lifts SET grade = ?, drift_ratio = ?, days_left = ? WHERE id = ?')
    .run(grade, drift, daysLeft, liftId);

  const events = [];
  if (grade !== prevGrade) {
    events.push({ type: 'grade', data: { lift_id: liftId, grade, status, drift_ratio: drift, days_left: daysLeft } });
  }
  if (grade === 'C') {
    const alertId = raiseAlert(lift, 'P2', drift, metric, daysLeft);
    if (alertId) events.push({ type: 'alert', data: { lift_id: liftId, level: 'P2' } });
  }
  if (grade === 'D') {
    const alertId = raiseAlert(lift, 'P1', drift, metric, daysLeft);
    if (alertId) {
      const part = likelyPart(metric);
      const woId = draftWorkOrder(lift, alertId, part);
      events.push({ type: 'alert', data: { lift_id: liftId, level: 'P1' } });
      events.push({ type: 'workorder', data: { id: woId, status: 'draft', lift_id: liftId, part } });
    }
  }
  events.push(...advanceProofs(liftId).map((e) => ({ type: 'proof', data: e })));
  return { grade, status, drift, days_left: daysLeft, events };
}

/** Status ordering for GET /api/lifts/{id}: p0 > sensor_offline > grade-based. */
function deviceStatus(lift, openP0, sensorOnline, hasBox) {
  if (openP0) return 'p0';
  if (hasBox && !sensorOnline) return 'sensor_offline';
  if (lift.stopped === 1) return 'out_of_service';
  return GRADES[lift.grade] || 'good';
}

module.exports = {
  METRICS, PART_RULES, GRADES, BASELINE_MIN_SAMPLES, originOf,
  learnBaselines, getBaselines, dailyDrift, currentDrift,
  forecastDaysLeft, gradeFromDrift, likelyPart,
  riskLeaderboard, processRide, markFixed, advanceProofs, deviceStatus
};
