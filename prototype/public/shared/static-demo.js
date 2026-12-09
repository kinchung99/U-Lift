/* U-Lift static-demo.js — self-contained in-browser demo engine for GitHub Pages.
   Loaded ONLY in the static Pages build (window.UL_STATIC = true) when no live
   Node.js backend (?api=https://...) is configured. Mirrors prototype/server/
   (seed.js, ai.js, sim.js, index.js) faithfully, persists state across page
   navigations & tabs via localStorage, and broadcasts live events via UL.live._emit. */
window.UL = window.UL || {};

UL.staticDemo = (function () {
  const STORAGE_KEY = 'ul:static-db:v1';
  const REV_KEY = 'ul:static-rev:v1';
  const SERVER_VERSION = 'github-pages-demo-v1';

  const BLOCKS = ['A', 'B', 'C', 'D', 'E', 'F'];
  const LIFT_NO = [1, 2];
  const DEMO_BOX_ID = 'box-b-l2';

  const METRICS = [
    'trip_s', 'top_speed_mps', 'start_jerk', 'stop_jolt', 'shake_rms',
    'door_open_s', 'door_close_s', 'door_jolt', 'door_sound_db'
  ];

  const PART_RULES = [
    { part: 'door_rollers_track', label: 'Door rollers / track', metrics: ['door_jolt', 'door_sound_db', 'door_open_s', 'door_close_s'] },
    { part: 'brake',              label: 'Brake / brake switch', metrics: ['start_jerk'] },
    { part: 'door_locks',         label: 'Door locks / contacts', metrics: ['door_close_s'] },
    { part: 'guide_shoes',        label: 'Guide shoes / rail joints', metrics: ['shake_rms'] },
    { part: 'levelling_drive',    label: 'Levelling / drive', metrics: ['stop_jolt', 'trip_s', 'top_speed_mps'] }
  ];

  const GRADES = { A: 'good', B: 'good', C: 'watch', D: 'act_now', E: 'out_of_service' };
  const BASELINE_MIN_SAMPLES = 20;
  const ORIGINS = ['sim', 'real'];

  const NORMAL = {
    trip_s: 30, top_speed_mps: 1.0, start_jerk: 0.8, stop_jolt: 0.6,
    shake_rms: 0.03, door_open_s: 3.1, door_close_s: 3.3, door_jolt: 0.4, door_sound_db: 4.0
  };

  const NOTICE_TEXT = {
    en: (lift, slot) => `Lift maintenance notice: ${lift} will be serviced ${slot}. Please use the other lift in your block during that time. — U-Lift`,
    ms: (lift, slot) => `Notis penyelenggaraan lif: ${lift} akan diselenggara ${slot}. Sila gunakan lif lain di blok anda pada masa itu. — U-Lift`,
    zh: (lift, slot) => `电梯维修通知：${lift} 将于 ${slot} 进行维修。请在此期间使用您楼组的另一部电梯。— U-Lift`
  };

  const now = () => new Date().toISOString();
  const r3 = (v) => (v == null ? null : Math.round(v * 1000) / 1000);
  const originOf = (r) => (r.simulated ? 'sim' : 'real');

  // Deterministic PRNG for clean, consistent initial demo state.
  let rngState = 1337;
  function rand() {
    rngState = (rngState + 0x6d2b79f5) | 0;
    let t = Math.imul(rngState ^ (rngState >>> 15), 1 | rngState);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }
  const rnd = (base, spread, live = false) => base * (1 + ((live ? Math.random() : rand()) - 0.5) * spread);

  const median = (xs) => {
    if (!xs.length) return null;
    const s = [...xs].sort((a, b) => a - b);
    const mid = Math.floor(s.length / 2);
    return s.length % 2 ? s[mid] : (s[mid - 1] + s[mid]) / 2;
  };
  const mean = (xs) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null);

  /* ---------- state + compact persistence ---------- */
  let DB = null;
  let loadedRev = null;

  function packRide(r) {
    return [
      r.id, r.lift_id, r.source === 'rider' ? 1 : 0, r.time,
      r.from_floor, r.to_floor,
      r3(r.trip_s), r3(r.top_speed_mps), r3(r.start_jerk), r3(r.stop_jolt), r3(r.shake_rms),
      r3(r.door_open_s), r3(r.door_close_s), r3(r.door_jolt), r3(r.door_sound_db),
      r.busy ? 1 : 0, r.simulated ? 1 : 0, r.msg_id || null
    ];
  }

  function unpackRide(a) {
    return {
      id: a[0], lift_id: a[1], source: a[2] ? 'rider' : 'box', time: a[3],
      from_floor: a[4], to_floor: a[5],
      trip_s: a[6], top_speed_mps: a[7], start_jerk: a[8], stop_jolt: a[9], shake_rms: a[10],
      door_open_s: a[11], door_close_s: a[12], door_jolt: a[13], door_sound_db: a[14],
      busy: a[15], simulated: a[16], msg_id: a[17]
    };
  }

  function save() {
    const rev = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    loadedRev = rev;
    try {
      // Keep the most recent 2,600 rides to remain compact in localStorage.
      const rides = DB.rides.length > 2600 ? DB.rides.slice(-2600) : DB.rides;
      const payload = {
        seq: DB.seq,
        lifts: DB.lifts,
        boxes: DB.boxes,
        baselines: DB.baselines,
        alerts: DB.alerts,
        work_orders: DB.work_orders,
        repair_proofs: DB.repair_proofs,
        reports: DB.reports,
        notices: DB.notices,
        rides: rides.map(packRide)
      };
      localStorage.setItem(STORAGE_KEY, JSON.stringify(payload));
      localStorage.setItem(REV_KEY, rev);
    } catch {}
  }

  function loadIfChanged() {
    try {
      const rev = localStorage.getItem(REV_KEY);
      if (DB && rev && rev === loadedRev) return;
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        parsed.rides = (parsed.rides || []).map(unpackRide);
        DB = parsed;
        loadedRev = rev;
        return;
      }
    } catch {}
    if (!DB) seed();
  }

  function emit(type, data) {
    if (window.UL && window.UL.live && typeof window.UL.live._emit === 'function') {
      window.UL.live._emit(type, data);
    }
  }

  /* ---------- DB helpers ---------- */
  function parseLiftId(liftId) {
    const m = /^([A-Za-z]+)-([A-Za-z]+)-L(\d+)$/.exec(liftId || '');
    if (m) return { block: m[2].toUpperCase(), name: `Lift ${m[3]}` };
    return { block: '', name: liftId || 'Unknown lift' };
  }

  function getLift(id) {
    return DB.lifts.find((l) => l.id === id) || null;
  }

  function ensureLift(liftId) {
    let lift = getLift(liftId);
    if (lift) return lift;
    const { block, name } = parseLiftId(liftId);
    lift = {
      id: liftId, building: 'PPR Sample Heights', block, name,
      lift_code: `LB-${String(9000 + DB.lifts.length).padStart(4, '0')}`,
      floors: 12, grade: 'A', drift_ratio: 1.0, days_left: null,
      serves_oku: 0, sibling_id: null, stopped: 0, last_ride_at: null
    };
    DB.lifts.push(lift);
    return lift;
  }

  function boxFor(liftId) {
    const list = DB.boxes.filter((b) => b.lift_id === liftId);
    list.sort((a, b) => String(b.last_heartbeat || '').localeCompare(String(a.last_heartbeat || '')));
    return list[0] || null;
  }

  function upsertBox(b) {
    const existing = DB.boxes.find((x) => x.id === b.box_id);
    const ts = now();
    if (existing) {
      existing.lift_id = b.lift_id;
      existing.fw = b.fw ?? existing.fw ?? null;
      existing.state = b.state || 'idle';
      existing.power = b.power ?? existing.power ?? null;
      existing.battery_pct = b.battery_pct ?? existing.battery_pct ?? null;
      existing.temp_c = b.temp_c ?? existing.temp_c ?? null;
      existing.queue_count = b.queue_count ?? 0;
      existing.last_heartbeat = ts;
      existing.sensor_online = 1;
      return existing;
    }
    const row = {
      id: b.box_id, lift_id: b.lift_id, fw: b.fw ?? null, state: b.state || 'idle',
      power: b.power ?? null, battery_pct: b.battery_pct ?? null,
      temp_c: b.temp_c ?? null, queue_count: b.queue_count ?? 0,
      last_heartbeat: ts, sensor_online: 1
    };
    DB.boxes.push(row);
    return row;
  }

  function insertRide(r) {
    const lift = ensureLift(r.lift_id);
    if (r.msg_id) {
      const dup = DB.rides.find((x) => x.msg_id === r.msg_id);
      if (dup) return { id: dup.id, duplicate: true };
    }
    const time = r.time ? new Date(r.time).toISOString() : now();
    const simulated = r.simulated != null ? (r.simulated ? 1 : 0) : (r.label === 'SIMULATED' ? 1 : 0);
    const id = ++DB.seq.ride;
    const row = {
      id, msg_id: r.msg_id ?? null, lift_id: r.lift_id, source: r.source || 'box', time,
      from_floor: r.from_floor ?? null, to_floor: r.to_floor ?? null,
      trip_s: r.trip_s ?? null, top_speed_mps: r.top_speed_mps ?? null,
      start_jerk: r.start_jerk ?? null, stop_jolt: r.stop_jolt ?? null,
      shake_rms: r.shake_rms ?? null, door_open_s: r.door_open_s ?? null,
      door_close_s: r.door_close_s ?? null, door_jolt: r.door_jolt ?? null,
      door_sound_db: r.door_sound_db ?? null,
      busy: r.busy ? 1 : 0, simulated
    };
    DB.rides.push(row);
    if (!lift.last_ride_at || time > lift.last_ride_at) lift.last_ride_at = time;
    return { id, duplicate: false };
  }

  function insertP0(a) {
    ensureLift(a.lift_id);
    if (a.msg_id) {
      const dup = DB.alerts.find((x) => x.msg_id === a.msg_id);
      if (dup) return { id: dup.id, duplicate: true };
    }
    const id = ++DB.seq.alert;
    const row = {
      id, msg_id: a.msg_id ?? null, lift_id: a.lift_id, level: 'P0',
      reason: a.reason || 'stopped_between_floors', source: a.source || 'box',
      finding: a.finding || 'Possible entrapment',
      likely_part: null, days_left: null, drift_ratio: null, evidence_rides: null,
      between_floors: a.between_floors ? JSON.stringify(a.between_floors) : null,
      car_power: a.car_power ?? null, phones_in_car: a.phones_in_car ?? null,
      own_alarm: a.own_alarm == null ? null : (a.own_alarm ? 1 : 0),
      sos_type: a.sos_type ?? null,
      has_oku: a.has_oku == null ? null : (a.has_oku ? 1 : 0),
      created_at: now(), resolved_at: null
    };
    DB.alerts.push(row);
    return { id, duplicate: false };
  }

  function getOpenP0(liftId) {
    const open = DB.alerts.filter((a) => a.lift_id === liftId && a.level === 'P0' && !a.resolved_at);
    return open.length ? open[open.length - 1] : null;
  }

  function riderRidesLast24h(liftId) {
    const cutoff = new Date(Date.now() - 24 * 3600e3).toISOString();
    let n = 0;
    for (const r of DB.rides) if (r.lift_id === liftId && r.source === 'rider' && r.time > cutoff) n++;
    return n;
  }

  function recentRides(liftId, days = 30) {
    const cutoff = new Date(Date.now() - days * 24 * 3600e3).toISOString();
    return DB.rides
      .filter((r) => r.lift_id === liftId && r.time > cutoff)
      .sort((a, b) => a.time.localeCompare(b.time));
  }

  /* ---------- AI engine (mirrors prototype/server/ai.js) ---------- */
  function learnBaselines(liftId) {
    const rides = DB.rides.filter((r) => r.lift_id === liftId);
    for (const origin of ORIGINS) {
      for (const busy of [0, 1]) {
        const bucket = rides.filter((r) => r.busy === busy && originOf(r) === origin);
        for (const metric of METRICS) {
          const vals = bucket.map((r) => r[metric]).filter((v) => v != null);
          if (vals.length < BASELINE_MIN_SAMPLES) continue;
          const exists = DB.baselines.some((b) => b.lift_id === liftId && b.busy === busy && b.metric === metric && b.origin === origin);
          if (exists) continue;
          DB.baselines.push({ lift_id: liftId, busy, metric, origin, normal: median(vals), samples: vals.length });
        }
      }
    }
  }

  function getBaselines(liftId) {
    return DB.baselines.filter((b) => b.lift_id === liftId);
  }

  function baselineFor(liftId, metric, busy, origin = 'sim') {
    const rows = getBaselines(liftId).filter((b) => b.origin === origin);
    const own = rows.find((b) => b.metric === metric && b.busy === busy);
    const other = rows.find((b) => b.metric === metric && b.busy !== busy);
    return (own || other) ? (own || other).normal : null;
  }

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

  function dailyDrift(liftId, days = 14) {
    const rides = recentRides(liftId, days);
    const byDay = new Map();
    for (const r of rides) {
      const day = r.time.slice(0, 10);
      if (!byDay.has(day)) byDay.set(day, []);
      byDay.get(day).push(r);
    }
    const series = [];
    for (const [day, rs] of byDay) {
      const sorted = [...rs].sort((a, b) => a.time.localeCompare(b.time));
      const first = sorted[0];
      const baseJerk = baselineFor(liftId, 'start_jerk', first.busy, originOf(first));
      let cleaned = sorted;
      if (baseJerk && first.start_jerk != null && first.start_jerk > 3 * baseJerk && sorted.length > 1) {
        cleaned = sorted.slice(1);
      }
      let worst = 1.0, worstMetric = null;
      const busyDay = median(cleaned.map((r) => r.busy)) >= 0.5 ? 1 : 0;
      for (const metric of METRICS) {
        const ratio = metricRatio(liftId, cleaned, metric, busyDay);
        if (ratio != null && ratio > worst) { worst = ratio; worstMetric = metric; }
      }
      series.push({ day, ratio: worst, metric: worstMetric, rides: rs.length });
    }
    return series.sort((a, b) => a.day.localeCompare(b.day));
  }

  function currentDrift(liftId) {
    const s = dailyDrift(liftId, 14);
    if (!s.length) return { drift: 1.0, metric: null, series: s };
    const tail = s.slice(-3).map((p) => p.ratio);
    const topMetric = s[s.length - 1].metric;
    return { drift: median(tail) || 1.0, metric: topMetric, series: s };
  }

  function forecastDaysLeft(series) {
    if (series.length < 5) return null;
    const tail = series.slice(-14);
    const xs = tail.map((_, i) => i);
    const ys = tail.map((p) => p.ratio);
    const mx = mean(xs), my = mean(ys);
    let num = 0, den = 0;
    for (let i = 0; i < xs.length; i++) { num += (xs[i] - mx) * (ys[i] - my); den += (xs[i] - mx) ** 2; }
    const slope = den ? num / den : 0;
    if (slope <= 0) return null;
    const current = ys[ys.length - 1];
    const days = (2.0 - current) / slope;
    return days > 0 ? Math.max(0, Math.round(days * 10) / 10) : 0;
  }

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

  function raiseAlert(lift, level, drift, metric, daysLeft) {
    const open = DB.alerts.find((a) => a.lift_id === lift.id && a.level === level && !a.resolved_at);
    if (open) return null;
    const part = likelyPart(metric);
    const cutoff = new Date(Date.now() - 7 * 24 * 3600e3).toISOString();
    const evidence = DB.rides.filter((r) => r.lift_id === lift.id && r.time > cutoff).length;
    const id = ++DB.seq.alert;
    DB.alerts.push({
      id, msg_id: null, lift_id: lift.id, level, reason: 'drift', source: 'cloud',
      finding: level === 'P1' ? `${part || 'Component'} drifting badly — act now` : `${part || 'Component'} drifting — watch`,
      likely_part: part, days_left: daysLeft, drift_ratio: drift, evidence_rides: evidence,
      between_floors: null, car_power: null, phones_in_car: null, own_alarm: null,
      sos_type: null, has_oku: null, created_at: now(), resolved_at: null
    });
    return id;
  }

  function draftWorkOrder(lift, alertId, part) {
    const exists = DB.work_orders.find((w) => w.lift_id === lift.id && ['draft', 'approved', 'fixed'].includes(w.status));
    if (exists) return exists.id;
    const id = `WO-${1043 + DB.work_orders.length}`;
    const ts = now();
    DB.work_orders.push({
      id, lift_id: lift.id, alert_id: alertId, part, slot: 'Thu 2–4 AM (quietest)',
      status: 'draft', approved_by: null, created_at: ts, updated_at: ts
    });
    return id;
  }

  function riskLeaderboard(liftId) {
    const recent = recentRides(liftId, 7);
    const board = PART_RULES.map((rule) => {
      let score = null;
      const detail = [];
      for (const metric of rule.metrics) {
        let ratio = null;
        for (const origin of ORIGINS) {
          const base = baselineFor(liftId, metric, 0, origin);
          const vals = recent.filter((r) => originOf(r) === origin).map((r) => r[metric]).filter((v) => v != null);
          if (base == null || vals.length < 2) continue;
          let r;
          if (rule.part === 'door_locks' && metric === 'door_close_s') {
            const outliers = vals.filter((v) => v > 1.5 * base).length;
            r = 1 + (outliers / vals.length) * 3;
          } else {
            r = median(vals) / base;
          }
          ratio = Math.max(ratio ?? 0, r);
        }
        detail.push({ metric, ratio });
        if (ratio != null) score = Math.max(score ?? 0, ratio);
      }
      return {
        part: rule.part, label: rule.label,
        score: score == null ? null : Math.round(score * 100) / 100,
        status: score == null ? 'no_data' : score >= 2.0 ? 'high' : score >= 1.3 ? 'medium' : 'low',
        detail
      };
    });
    return board.sort((a, b) => (b.score ?? -1) - (a.score ?? -1));
  }

  function advanceProofs(liftId) {
    const events = [];
    for (const proof of DB.repair_proofs) {
      if (proof.result !== 'pending') continue;
      const wo = DB.work_orders.find((w) => w.id === proof.work_order_id);
      if (!wo || wo.lift_id !== liftId || wo.status !== 'fixed') continue;
      const postRides = DB.rides.filter((r) => r.lift_id === liftId && r.time >= wo.updated_at);
      proof.rides_checked = postRides.length;
      if (postRides.length < 40) continue;
      const ratios = [];
      for (const metric of METRICS) {
        const r = metricRatio(liftId, postRides, metric, 0);
        if (r != null) ratios.push(r);
      }
      const after = ratios.length ? Math.max(...ratios) : 1.0;
      const result = after < 1.15 ? 'verified' : after >= 1.3 ? 'held' : 'pending';
      if (result === 'pending') continue;
      proof.after_ratio = after;
      proof.result = result;
      wo.status = result;
      wo.updated_at = now();
      events.push({ work_order_id: wo.id, result, before_ratio: proof.before_ratio, after_ratio: after });
    }
    return events;
  }

  function markFixed(woId) {
    const wo = DB.work_orders.find((w) => w.id === woId);
    if (!wo) return null;
    const { drift } = currentDrift(wo.lift_id);
    wo.status = 'fixed';
    wo.updated_at = now();
    let proof = DB.repair_proofs.find((p) => p.work_order_id === woId);
    if (proof) {
      proof.before_ratio = drift;
      proof.after_ratio = null;
      proof.rides_checked = 0;
      proof.result = 'pending';
    } else {
      proof = { id: ++DB.seq.proof, work_order_id: woId, before_ratio: drift, after_ratio: null, rides_checked: 0, result: 'pending' };
      DB.repair_proofs.push(proof);
    }
    return { work_order_id: woId, before_ratio: drift };
  }

  function processRide(liftId) {
    const lift = getLift(liftId);
    if (!lift) return null;
    learnBaselines(liftId);
    const { drift, metric, series } = currentDrift(liftId);
    const daysLeft = forecastDaysLeft(series);
    const grade = gradeFromDrift(drift, daysLeft, lift.stopped === 1);
    const status = GRADES[grade];
    const prevGrade = lift.grade;
    lift.grade = grade;
    lift.drift_ratio = drift;
    lift.days_left = daysLeft;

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

  function deviceStatus(lift, openP0, sensorOnline, hasBox) {
    if (openP0) return 'p0';
    if (hasBox && !sensorOnline) return 'sensor_offline';
    if (lift.stopped === 1) return 'out_of_service';
    return GRADES[lift.grade] || 'good';
  }

  /* ---------- simulator helpers (mirrors prototype/server/sim.js) ---------- */
  function makeRide(liftId, time, busy, source, mult = {}, live = false) {
    const to = 2 + Math.floor((live ? Math.random() : rand()) * 10);
    return {
      lift_id: liftId, source, time, busy, simulated: 1,
      from_floor: 0, to_floor: to,
      trip_s: rnd(NORMAL.trip_s * (mult.trip_s || 1), 0.12, live),
      top_speed_mps: rnd(NORMAL.top_speed_mps * (mult.top_speed_mps || 1), 0.06, live),
      start_jerk: rnd(NORMAL.start_jerk * (mult.start_jerk || 1), 0.12, live),
      stop_jolt: rnd(NORMAL.stop_jolt * (mult.stop_jolt || 1), 0.12, live),
      shake_rms: rnd(NORMAL.shake_rms * (mult.shake_rms || 1), 0.15, live),
      door_open_s: rnd(NORMAL.door_open_s * (mult.door_open_s || 1), 0.08, live),
      door_close_s: rnd(NORMAL.door_close_s * (mult.door_close_s || 1), 0.08, live),
      door_jolt: rnd(NORMAL.door_jolt * (mult.door_jolt || 1), 0.12, live),
      door_sound_db: rnd(NORMAL.door_sound_db * (mult.door_sound_db || 1), 0.12, live)
    };
  }

  function createNotice(woId) {
    const wo = DB.work_orders.find((w) => w.id === woId);
    if (!wo) return null;
    const lift = getLift(wo.lift_id);
    if (!lift) return null;
    const exists = DB.notices.find((n) => n.work_order_id === woId);
    if (exists) return exists.id;
    const liftName = `Block ${lift.block} ${lift.name}`;
    const id = ++DB.seq.notice;
    DB.notices.push({
      id, block: lift.block, work_order_id: woId,
      body_en: NOTICE_TEXT.en(liftName, wo.slot),
      body_ms: NOTICE_TEXT.ms(liftName, wo.slot),
      body_zh: NOTICE_TEXT.zh(liftName, wo.slot),
      sent_at: now()
    });
    return id;
  }

  /* ---------- seed PPR Sample Heights ---------- */
  function seed() {
    rngState = 1337;
    DB = {
      seq: { ride: 0, alert: 0, proof: 0, report: 0, notice: 0 },
      lifts: [], boxes: [], rides: [], baselines: [],
      alerts: [], work_orders: [], repair_proofs: [], reports: [], notices: []
    };

    const nowMs = Date.now();
    const dayMs = 24 * 3600e3;
    const todayStart = new Date(nowMs);
    todayStart.setUTCHours(0, 0, 0, 0);

    let code = 201;
    for (const block of BLOCKS) {
      for (const n of LIFT_NO) {
        const id = `SAMPLE-${block}-L${n}`;
        let liftCode = `LB-0${code++}`;
        if (id === 'SAMPLE-B-L2') liftCode = 'LB-0212';
        else if (liftCode === 'LB-0212') liftCode = `LB-0${code++}`;
        DB.lifts.push({
          id, building: 'PPR Sample Heights', block, name: `Lift ${n}`, lift_code: liftCode,
          floors: 12 + (block === 'D' ? 8 : 0), grade: 'A', drift_ratio: 1.0, days_left: null,
          serves_oku: id === 'SAMPLE-B-L2' ? 38 : id === 'SAMPLE-D-L2' ? 22 : 4,
          sibling_id: `SAMPLE-${block}-L${n === 1 ? 2 : 1}`,
          stopped: id === 'SAMPLE-F-L1' ? 1 : 0, last_ride_at: null
        });
        DB.boxes.push({
          id: id === 'SAMPLE-B-L2' ? DEMO_BOX_ID : `box-${block.toLowerCase()}-l${n}`,
          lift_id: id, fw: '0.3.0', state: 'idle', power: 'mains',
          battery_pct: null, temp_c: 41, queue_count: 0, last_heartbeat: now(), sensor_online: 1
        });
      }
    }

    function addHistory(liftId, days, offsetDays, multFn, perDayBox, perDayRider) {
      for (let d = days - 1; d >= 0; d--) {
        const mult = multFn ? multFn(days - 1 - d) : {};
        const dayStartMs = todayStart.getTime() - (d + offsetDays) * dayMs;
        const isToday = d === 0 && offsetDays === 0;
        const maxMs = isToday ? nowMs : dayStartMs + dayMs - 60_000;
        const span = Math.max(60_000, maxMs - dayStartMs);
        for (let i = 0; i < perDayBox; i++) {
          const busy = i < Math.ceil(perDayBox / 2);
          const t = new Date(Math.min(dayStartMs + Math.round((span * (i + 0.3)) / perDayBox), nowMs)).toISOString();
          insertRide(makeRide(liftId, t, busy, 'box', mult, false));
        }
        for (let i = 0; i < perDayRider; i++) {
          const t = new Date(Math.min(dayStartMs + Math.round(span * 0.6), nowMs)).toISOString();
          const rr = makeRide(liftId, t, false, 'rider', mult, false);
          rr.door_open_s = rr.door_close_s = rr.door_jolt = rr.door_sound_db = null;
          insertRide(rr);
        }
      }
    }

    for (const block of BLOCKS) {
      for (const n of LIFT_NO) {
        const id = `SAMPLE-${block}-L${n}`;
        if (id === 'SAMPLE-F-L1') {
          addHistory(id, 20, 2, () => ({}), 4, 0);
          learnBaselines(id);
          continue;
        }
        // 14 healthy days × 4 box rides (2 busy + 2 quiet = 28 samples each >= 20).
        addHistory(id, 14, 10, () => ({}), 4, 0);
        learnBaselines(id);

        if (id === 'SAMPLE-B-L2') {
          addHistory(id, 10, 0, (day) => ({ door_jolt: 1 + day * 0.055, door_sound_db: 1 + day * 0.04 }), 4, 1);
        } else if (id === 'SAMPLE-D-L1') {
          addHistory(id, 10, 0, (day) => ({ start_jerk: 1 + day * 0.13 }), 4, 1);
        } else {
          addHistory(id, 10, 0, () => ({}), 4, 0);
        }
      }
    }

    // 37 rider rides on SAMPLE-B-L2 in the last 24 h (dead-box demo evidence).
    for (let i = 0; i < 37; i++) {
      const t = new Date(nowMs - rand() * 23 * 3600e3).toISOString();
      const r = makeRide('SAMPLE-B-L2', t, rand() < 0.3, 'rider', { door_jolt: 1.5 }, false);
      r.door_open_s = r.door_close_s = r.door_jolt = r.door_sound_db = null;
      insertRide(r);
    }

    // Verified repair on A2 (WO-1042).
    DB.work_orders.push({
      id: 'WO-1042', lift_id: 'SAMPLE-A-L2', alert_id: null,
      part: 'Door rollers / track', slot: 'Mon 2–4 AM', status: 'verified',
      approved_by: 'JMB (demo)',
      created_at: new Date(nowMs - 9 * dayMs).toISOString(),
      updated_at: new Date(nowMs - 6 * dayMs).toISOString()
    });
    DB.repair_proofs.push({
      id: ++DB.seq.proof, work_order_id: 'WO-1042',
      before_ratio: 1.55, after_ratio: 1.02, rides_checked: 46, result: 'verified'
    });

    for (const block of BLOCKS) {
      for (const n of LIFT_NO) processRide(`SAMPLE-${block}-L${n}`);
    }
    save();
  }

  /* ---------- REST router (GET & POST) ---------- */
  function parseUrl(path) {
    const u = new URL(path, 'https://ulift.local');
    return { pathname: u.pathname, query: u.searchParams };
  }

  function handleGet(rawPath) {
    loadIfChanged();
    const { pathname, query } = parseUrl(rawPath);

    if (pathname === '/api/version') {
      return { server_version: SERVER_VERSION };
    }

    if (pathname === '/api/lifts') {
      const sorted = [...DB.lifts].sort((a, b) => a.block.localeCompare(b.block) || a.name.localeCompare(b.name));
      return sorted.map((l) => {
        const box = boxFor(l.id);
        const openAlerts = DB.alerts.filter((a) => a.lift_id === l.id && !a.resolved_at).length;
        const openP0 = DB.alerts.filter((a) => a.lift_id === l.id && a.level === 'P0' && !a.resolved_at).length;
        const sensorOnline = box ? (box.sensor_online ? 1 : 0) : null;
        return {
          ...l,
          box_id: box ? box.id : null,
          sensor_online: sensorOnline,
          open_alerts: openAlerts,
          open_p0: openP0,
          status: deviceStatus(l, openP0 > 0, sensorOnline == null ? null : !!sensorOnline, !!box),
          rider_rides_24h: riderRidesLast24h(l.id)
        };
      });
    }

    let m = /^\/api\/lifts\/([^/]+)\/full$/.exec(pathname);
    if (m) {
      const id = decodeURIComponent(m[1]);
      const lift = getLift(id);
      if (!lift) throw new Error('HTTP 404');
      const trend = dailyDrift(id, 30);
      const wos = DB.work_orders.filter((w) => w.lift_id === id).sort((a, b) => b.created_at.localeCompare(a.created_at));
      const woIds = new Set(wos.map((w) => w.id));
      const proofs = DB.repair_proofs.filter((p) => woIds.has(p.work_order_id));
      const box = boxFor(id);
      const liftRides = DB.rides.filter((r) => r.lift_id === id).sort((a, b) => b.time.localeCompare(a.time));
      const p0 = getOpenP0(id);
      return {
        lift: { ...lift, status: deviceStatus(lift, null, true, false) },
        trend, forecast_days_left: lift.days_left,
        work_orders: wos, proofs, box,
        baselines: getBaselines(id),
        latest_ride: liftRides[0] || null,
        risk_leaderboard: riskLeaderboard(id),
        real_rides: DB.rides.filter((r) => r.lift_id === id && r.simulated === 0).length,
        baseline_min_samples: BASELINE_MIN_SAMPLES,
        open_p0: !!p0, p0: p0 || null,
        rider_rides_24h: riderRidesLast24h(id)
      };
    }

    m = /^\/api\/lifts\/([^/]+)\/rides$/.exec(pathname);
    if (m) {
      const id = decodeURIComponent(m[1]);
      const days = Math.min(Number(query.get('days')) || 30, 90);
      return recentRides(id, days);
    }

    m = /^\/api\/lifts\/([^/]+)\/risk$/.exec(pathname);
    if (m) {
      const id = decodeURIComponent(m[1]);
      if (!getLift(id)) throw new Error('HTTP 404');
      return riskLeaderboard(id);
    }

    m = /^\/api\/lifts\/([^/]+)$/.exec(pathname);
    if (m) {
      const id = decodeURIComponent(m[1]);
      const lift = getLift(id);
      if (!lift) throw new Error('HTTP 404');
      const openP0 = getOpenP0(id);
      const box = boxFor(id);
      const sensorOnline = box ? !!box.sensor_online : null;
      return {
        id: lift.id, name: lift.name, block: lift.block,
        status: deviceStatus(lift, openP0, sensorOnline, !!box),
        grade: lift.grade, open_p0: !!openP0, sensor_online: sensorOnline,
        drift_ratio: lift.drift_ratio, days_left: lift.days_left, server_time: now()
      };
    }

    if (pathname === '/api/workorders') {
      const st = query.get('status');
      const rows = (st ? DB.work_orders.filter((w) => w.status === st) : DB.work_orders)
        .slice().sort((a, b) => b.created_at.localeCompare(a.created_at));
      return rows.map((wo) => ({
        ...wo,
        lift: getLift(wo.lift_id),
        proof: DB.repair_proofs.find((p) => p.work_order_id === wo.id) || null
      }));
    }

    m = /^\/api\/workorders\/([^/]+)\/proof$/.exec(pathname);
    if (m) {
      const proof = DB.repair_proofs.find((p) => p.work_order_id === decodeURIComponent(m[1]));
      if (!proof) throw new Error('HTTP 404');
      return proof;
    }

    if (pathname === '/api/reports') {
      return DB.reports.slice().sort((a, b) => b.created_at.localeCompare(a.created_at)).slice(0, 100);
    }

    m = /^\/api\/passport\/([^/]+)$/.exec(pathname);
    if (m) {
      const code = decodeURIComponent(m[1]);
      const lift = DB.lifts.find((l) => l.lift_code === code);
      if (!lift) throw new Error('HTTP 404');
      const wo = DB.work_orders
        .filter((w) => w.lift_id === lift.id && ['approved', 'fixed'].includes(w.status))
        .sort((a, b) => b.updated_at.localeCompare(a.updated_at))[0] || null;
      const liftWoIds = new Set(DB.work_orders.filter((w) => w.lift_id === lift.id).map((w) => w.id));
      const proof = DB.repair_proofs
        .filter((p) => liftWoIds.has(p.work_order_id) && p.result === 'verified')
        .sort((a, b) => b.id - a.id)[0] || null;
      return {
        lift_code: lift.lift_code, name: `${lift.block} · ${lift.name}`, block: lift.block,
        grade: lift.grade, status: GRADES[lift.grade],
        open_p0: !!getOpenP0(lift.id),
        fix_booked: wo ? { part: wo.part, slot: wo.slot, status: wo.status } : null,
        last_repair: proof ? { before_ratio: proof.before_ratio, after_ratio: proof.after_ratio, rides_checked: proof.rides_checked, verified: true } : null,
        rider_rides_24h: riderRidesLast24h(lift.id)
      };
    }

    if (pathname === '/api/overview') {
      const counts = { good: 0, watch: 0, act_now: 0, out_of_service: 0 };
      for (const l of DB.lifts) {
        const s = deviceStatus(l, !!getOpenP0(l.id), null, false);
        counts[s] = (counts[s] || 0) + 1;
      }
      return {
        counts,
        downtime_monthly: [
          { month: 'Jul', hours: 9.5 }, { month: 'Aug', hours: 8.0 }, { month: 'Sep', hours: 7.2 },
          { month: 'Oct', hours: 4.1 }, { month: 'Nov', hours: 2.6 }
        ]
      };
    }

    if (pathname === '/api/decisions') {
      return DB.lifts
        .filter((l) => ['C', 'D'].includes(l.grade))
        .map((l) => {
          const sibling = l.sibling_id ? getLift(l.sibling_id) : null;
          const lastWorking = !!(sibling && sibling.stopped === 1);
          const impact = (1 + l.serves_oku / 50 + (lastWorking ? 2 : 0)) / Math.max(l.days_left || 30, 1);
          const alert = DB.alerts
            .filter((a) => a.lift_id === l.id && !a.resolved_at && ['P1', 'P2'].includes(a.level))
            .sort((a, b) => b.id - a.id)[0] || null;
          const wo = DB.work_orders
            .filter((w) => w.lift_id === l.id)
            .sort((a, b) => b.created_at.localeCompare(a.created_at))[0] || null;
          return {
            lift_id: l.id, block: l.block, name: l.name, grade: l.grade,
            finding: alert ? alert.finding : 'Drift detected',
            likely_part: alert ? alert.likely_part : null,
            days_left: l.days_left, serves_oku: l.serves_oku, last_working_lift: lastWorking,
            impact_score: Math.round(impact * 100) / 100,
            work_order: wo ? { id: wo.id, status: wo.status, part: wo.part, slot: wo.slot } : null
          };
        })
        .sort((a, b) => b.impact_score - a.impact_score);
    }

    if (pathname === '/api/notices') {
      const block = query.get('block');
      const rows = block ? DB.notices.filter((n) => n.block === block) : DB.notices;
      return rows.slice().sort((a, b) => b.sent_at.localeCompare(a.sent_at));
    }

    if (pathname === '/api/kiosk/summary') {
      const piLiftId = query.get('box') || 'TEST-REPLAY-L1';
      const buildingLifts = DB.lifts.filter((l) => l.id !== piLiftId);
      const liftsInService = buildingLifts.filter((l) => l.stopped === 0).length;
      const midnight = new Date();
      midnight.setHours(0, 0, 0, 0);
      const midIso = midnight.toISOString();
      const ridesToday = DB.rides.filter((r) => r.time > midIso).length;
      const openAlerts = DB.alerts.filter((a) => !a.resolved_at).length;
      const openP0 = DB.alerts.filter((a) => a.level === 'P0' && !a.resolved_at).length;
      const fixLifts = buildingLifts.filter((l) => l.days_left != null && l.stopped === 0);
      const nextFix = fixLifts.length ? fixLifts.reduce((min, l) => (l.days_left < min.days_left ? l : min)) : null;
      const piBox = boxFor(piLiftId);
      return {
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
        server_version: SERVER_VERSION,
        generated_at: now()
      };
    }

    if (pathname === '/api/kiosk/events') {
      const limit = Math.min(Number(query.get('limit')) || 20, 50);
      const events = [];
      const rides = DB.rides.slice().sort((a, b) => b.time.localeCompare(a.time)).slice(0, limit);
      for (const r of rides) {
        events.push({ time: r.time, lift_id: r.lift_id, type: 'ride', simulated: !!r.simulated, detail: `${r.from_floor ?? '?'}→${r.to_floor ?? '?'}` });
      }
      const p0s = DB.alerts.filter((a) => a.level === 'P0' && !a.resolved_at).sort((a, b) => b.created_at.localeCompare(a.created_at)).slice(0, limit);
      for (const a of p0s) {
        events.push({ time: a.created_at, lift_id: a.lift_id, type: 'p0', simulated: a.source !== 'rider', detail: a.reason || 'entrapment' });
      }
      const wos = DB.work_orders.slice().sort((a, b) => b.created_at.localeCompare(a.created_at)).slice(0, limit);
      for (const w of wos) {
        events.push({ time: w.created_at, lift_id: w.lift_id, type: 'workorder', simulated: true, detail: `${w.id} ${w.status}` });
      }
      events.sort((a, b) => b.time.localeCompare(a.time));
      return events.slice(0, limit);
    }

    throw new Error(`HTTP 404: ${pathname}`);
  }

  function handlePost(rawPath, body = {}) {
    loadIfChanged();
    const { pathname, query } = parseUrl(rawPath);
    const liftId = (body && body.lift_id) || 'SAMPLE-B-L2';

    if (pathname === '/api/rides') {
      const { id, duplicate } = insertRide(body);
      if (duplicate) return { id, duplicate: true };
      const lift = getLift(body.lift_id);
      const result = processRide(body.lift_id);
      save();
      if (result) {
        emit('ride', {
          id, lift_id: body.lift_id, source: body.source,
          simulated: !!body.simulated, grade: result.grade,
          status: result.status, drift_ratio: result.drift
        });
        for (const ev of result.events) emit(ev.type, ev.data);
      }
      return { id, grade: lift.grade, status: GRADES[lift.grade] };
    }

    if (pathname === '/api/heartbeat') {
      const simulated = body.simulated === true;
      ensureLift(body.lift_id);
      upsertBox(body);
      save();
      emit('heartbeat', { box_id: body.box_id, lift_id: body.lift_id, online: true, simulated });
      return { online: true, simulated, server_time: now() };
    }

    if (pathname === '/api/alerts/p0') {
      const reason = ['test', 'stopped_between_floors', 'sos'].includes(body.reason) ? body.reason : 'sos';
      const { id, duplicate } = insertP0({ ...body, reason });
      if (duplicate) return { id, duplicate: true };
      const alert = DB.alerts.find((a) => a.id === id);
      save();
      emit('p0', {
        alert_id: id, lift_id: alert.lift_id, reason,
        between_floors: alert.between_floors ? JSON.parse(alert.between_floors) : null,
        car_power: alert.car_power, phones_in_car: alert.phones_in_car,
        own_alarm: !!alert.own_alarm, sos_type: alert.sos_type, has_oku: !!alert.has_oku,
        started_at: alert.created_at
      });
      return { id };
    }

    let m = /^\/api\/alerts\/p0\/([^/]+)\/enroute$/.exec(pathname);
    if (m) {
      const id = Number(m[1]);
      emit('p0_update', { alert_id: id, status: 'enroute' });
      return { id, status: 'enroute' };
    }

    m = /^\/api\/alerts\/p0\/([^/]+)\/resolve$/.exec(pathname);
    if (m) {
      const id = Number(m[1]);
      const alert = DB.alerts.find((a) => a.id === id);
      if (alert) alert.resolved_at = now();
      save();
      emit('p0_resolved', { alert_id: id });
      return { id, resolved: true };
    }

    m = /^\/api\/workorders\/([^/]+)\/approve$/.exec(pathname);
    if (m) {
      const wo = DB.work_orders.find((w) => w.id === decodeURIComponent(m[1]));
      if (!wo) throw new Error('HTTP 404');
      wo.status = 'approved';
      wo.approved_by = body.approved_by || 'Technician (demo)';
      wo.updated_at = now();
      const noticeId = createNotice(wo.id);
      save();
      emit('workorder', { id: wo.id, status: 'approved', lift_id: wo.lift_id });
      return { id: wo.id, status: 'approved', notice_id: noticeId };
    }

    m = /^\/api\/workorders\/([^/]+)\/fixed$/.exec(pathname);
    if (m) {
      const id = decodeURIComponent(m[1]);
      const proof = markFixed(id);
      if (!proof) throw new Error('HTTP 404');
      save();
      emit('workorder', { id, status: 'fixed' });
      emit('proof', { work_order_id: id, result: 'pending', before_ratio: proof.before_ratio });
      return proof;
    }

    if (pathname === '/api/reports') {
      const lid = body.lift_id || 'SAMPLE-B-L2';
      ensureLift(lid);
      const id = ++DB.seq.report;
      DB.reports.push({ id, lift_id: lid, lang: body.lang || 'en', text: String(body.text || '').slice(0, 500), created_at: now() });
      save();
      return { id };
    }

    if (pathname === '/api/chat') {
      const q = String(body.message || '').toLowerCase();
      const ranked = DB.lifts
        .map((l) => ({ l, score: (1 + l.serves_oku / 50) / Math.max(l.days_left || 30, 1) }))
        .sort((a, b) => b.score - a.score);
      const top = ranked.find((r) => ['C', 'D'].includes(r.l.grade));
      if (/which lift|attention|this week/.test(q) && top) {
        const { l } = top;
        return {
          reply: `${l.block} ${l.name} needs attention first. Drift is ${l.drift_ratio.toFixed(2)}x ` +
            `(grade ${l.grade})${l.days_left != null ? `, about ${Math.round(l.days_left)} days to fix-now` : ''}. ` +
            `It serves ${l.serves_oku} elderly/OKU units. Shall I draft a work order?`,
          actions: [{ type: 'draft_work_order', lift_id: l.id }]
        };
      }
      const lm = /why|evidence|explain/.test(q) && /SAMPLE-[A-F]-L[12]/i.exec(body.message || '');
      if (lm) {
        const l = getLift(lm[0].toUpperCase());
        if (l) {
          const topPart = riskLeaderboard(l.id)[0];
          return {
            reply: `${l.block} ${l.name}: drift ${l.drift_ratio.toFixed(2)}x, grade ${l.grade}. ` +
              `Top mechanical risk: ${topPart.label} (${topPart.score ?? '—'}x). ` +
              `${riderRidesLast24h(l.id)} rider rides in the last 24 h agree.`,
            actions: [{ type: 'show_lift', lift_id: l.id }]
          };
        }
      }
      if (/approve/.test(q)) {
        const wo = DB.work_orders.filter((w) => w.status === 'draft').sort((a, b) => b.created_at.localeCompare(a.created_at))[0];
        if (wo) return { reply: `Work order ${wo.id} (${wo.part}, ${wo.slot}) is ready. Tap Approve to book it — a person always confirms.`, actions: [{ type: 'approve_work_order', id: wo.id }] };
      }
      return { reply: 'Ask me: "Which lift needs attention this week, and why?" — I can explain, draft a work order, or show evidence. (WorkBuddy demo stub)', actions: [] };
    }

    /* ---------- demo endpoints ---------- */
    if (pathname === '/api/demo/ride') {
      const { id } = insertRide(makeRide(liftId, now(), !!(body && body.busy), 'box', (body && body.mult) || {}, true));
      const result = processRide(liftId);
      save();
      const out = { ride_id: id, lift_id: liftId, source: 'box', busy: !!(body && body.busy), ...result };
      emit('ride', { id: out.ride_id, lift_id: out.lift_id, source: 'box', simulated: true, busy: out.busy, grade: out.grade, status: out.status, drift_ratio: out.drift });
      return out;
    }

    if (pathname === '/api/demo/rush') {
      const id = 'SAMPLE-A-L1';
      for (let i = 0; i < 50; i++) {
        insertRide(makeRide(id, new Date(Date.now() - (50 - i) * 60e3).toISOString(), true, 'box', { shake_rms: 1.08 }, true));
      }
      const result = processRide(id);
      save();
      const ok = ['A', 'B'].includes(result.grade);
      const out = { lift_id: id, rides: 50, grade: result.grade, drift_ratio: result.drift, load_adjusted: true, stayed_good: ok };
      emit('ride', { id: null, lift_id: id, source: 'box', simulated: true, busy: true, rides: 50, grade: result.grade, drift_ratio: result.drift });
      return out;
    }

    if (pathname === '/api/demo/boxoffline') {
      const box = boxFor(liftId);
      if (!box) return { error: 'no box fitted to this lift' };
      box.sensor_online = 0;
      box.state = 'offline_buffer';
      save();
      const out = { box_id: box.id, lift_id: liftId, rider_rides_24h: riderRidesLast24h(liftId) };
      emit('box_offline', out);
      return out;
    }

    if (pathname === '/api/demo/boxonline') {
      const box = boxFor(liftId);
      if (!box) return { error: 'no box fitted to this lift' };
      box.sensor_online = 1;
      box.state = 'idle';
      box.last_heartbeat = now();
      save();
      return { box_id: box.id, lift_id: liftId, online: true };
    }

    if (pathname === '/api/demo/hb') {
      const box = boxFor(liftId);
      const boxId = box ? box.id : `box-studio-${liftId.toLowerCase()}`;
      upsertBox({ box_id: boxId, lift_id: liftId, fw: body.fw || '0.3.0', temp_c: body.temp_c ?? 41, queue_count: body.queue_count ?? 0, state: body.state || 'idle' });
      save();
      emit('heartbeat', { box_id: boxId, lift_id: liftId, online: true, simulated: true });
      return { box_id: boxId, lift_id: liftId, online: true };
    }

    if (pathname === '/api/demo/wear') {
      const grades = [];
      const nowMs = Date.now();
      const todayStart = new Date(nowMs);
      todayStart.setUTCHours(0, 0, 0, 0);
      const WEAR_DAYS = 10, PER_DAY = 8;
      for (let day = 0; day < WEAR_DAYS; day++) {
        const mult = 1.5 + day * 0.09;
        const dayStartMs = todayStart.getTime() - (WEAR_DAYS - 1 - day) * 24 * 3600e3;
        const isToday = day === WEAR_DAYS - 1;
        const to = isToday ? nowMs : dayStartMs + 24 * 3600e3 - 1;
        const span = Math.max(1, to - dayStartMs);
        for (let i = 0; i < PER_DAY; i++) {
          const t = dayStartMs + Math.round((span * i) / PER_DAY);
          insertRide(makeRide(liftId, new Date(Math.min(t, nowMs)).toISOString(), false, 'box', { door_jolt: mult, door_sound_db: mult * 0.95 }, true));
        }
        grades.push(processRide(liftId).grade);
      }
      const lift = getLift(liftId);
      const wo = DB.work_orders.filter((w) => w.lift_id === liftId && ['draft', 'approved', 'fixed'].includes(w.status))
        .sort((a, b) => b.created_at.localeCompare(a.created_at))[0] || null;
      const noticeId = wo ? createNotice(wo.id) : null;
      save();
      emit('grade', { lift_id: liftId, grade: lift.grade, days_left: lift.days_left });
      if (wo) emit('workorder', { id: wo.id, status: wo.status, lift_id: liftId, part: wo.part });
      return { lift_id: liftId, grades, final_grade: lift.grade, days_left: lift.days_left, work_order: wo, notice_id: noticeId };
    }

    if (pathname === '/api/demo/fakefix') {
      const phase = Number((body && body.phase) || query.get('phase') || 1);
      const wo = DB.work_orders.filter((w) => w.lift_id === liftId && ['draft', 'approved', 'fixed', 'held'].includes(w.status))
        .sort((a, b) => b.created_at.localeCompare(a.created_at))[0];
      if (!wo) return { error: 'no open work order — run demo wear (step 4) first' };
      if (phase === 1) {
        const proof = markFixed(wo.id);
        for (let i = 0; i < 40; i++) insertRide(makeRide(liftId, now(), false, 'box', { door_jolt: 2.1, start_jerk: 2.1 }, true));
        const events = advanceProofs(liftId);
        save();
        emit('workorder', { id: wo.id, status: 'fixed' });
        emit('proof', events.length ? events[events.length - 1] : { work_order_id: wo.id, result: 'held' });
        return { phase: 1, lift_id: liftId, work_order: wo.id, before_ratio: proof.before_ratio, result: 'held', events };
      }
      const proofRow = DB.repair_proofs.find((p) => p.work_order_id === wo.id);
      if (proofRow) { proofRow.result = 'pending'; proofRow.after_ratio = null; proofRow.rides_checked = 0; }
      wo.status = 'fixed';
      wo.updated_at = now();
      for (let i = 0; i < 40; i++) insertRide(makeRide(liftId, now(), false, 'box', {}, true));
      const events = advanceProofs(liftId);
      const proof = DB.repair_proofs.find((p) => p.work_order_id === wo.id);
      processRide(liftId);
      save();
      emit('workorder', { id: wo.id, status: 'verified' });
      emit('proof', events.length ? events[events.length - 1] : { work_order_id: wo.id, result: 'verified' });
      return { phase: 2, lift_id: liftId, work_order: wo.id, result: 'verified', proof, payment: 'Released', events };
    }

    if (pathname === '/api/demo/p0') {
      const { id } = insertP0({
        lift_id: liftId, reason: 'test', source: 'box',
        between_floors: [11, 12], car_power: 'on', phones_in_car: 1, own_alarm: false,
        msg_id: `sim-p0-${Date.now()}`
      });
      const alert = DB.alerts.find((a) => a.id === id);
      save();
      emit('p0', {
        alert_id: alert.id, lift_id: alert.lift_id, reason: 'test',
        between_floors: alert.between_floors ? JSON.parse(alert.between_floors) : null,
        car_power: alert.car_power, phones_in_car: alert.phones_in_car,
        own_alarm: !!alert.own_alarm, started_at: alert.created_at
      });
      return { alert };
    }

    if (pathname === '/api/demo/reset') {
      seed();
      emit('reset', {});
      return { reset: true };
    }

    throw new Error(`HTTP 404: ${pathname}`);
  }

  return {
    get: (path) => Promise.resolve(handleGet(path)),
    post: (path, body) => Promise.resolve(handlePost(path, body))
  };
})();
