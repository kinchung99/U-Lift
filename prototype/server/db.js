'use strict';
/**
 * U-Lift prototype — SQLite data layer (node:sqlite, no native deps).
 *
 * Rules enforced here:
 *  - NULL sensor fields stay NULL (never coerced to 0). The MVP Pi box does
 *    not measure door times / sound dB / battery yet, so those arrive as null.
 *  - msg_id dedupe: retries from the Pi are acknowledged cleanly (200),
 *    never double-inserted.
 *  - Unknown lift_id on first ride auto-creates the lift (SAMPLE-B-L2 is
 *    pre-seeded, but any new box can phone home and appear immediately).
 */
const { DatabaseSync } = require('node:sqlite');
const fs = require('node:fs');
const path = require('node:path');

const DB_FILE = process.env.DB_FILE || path.join(__dirname, '..', 'ulift.db');
fs.mkdirSync(path.dirname(DB_FILE), { recursive: true });
const db = new DatabaseSync(DB_FILE);
db.exec('PRAGMA journal_mode = WAL;');
db.exec('PRAGMA foreign_keys = ON;');

db.exec(`
CREATE TABLE IF NOT EXISTS lifts (
  id            TEXT PRIMARY KEY,
  building      TEXT NOT NULL DEFAULT 'PPR Sample Heights',
  block         TEXT NOT NULL DEFAULT '',
  name          TEXT NOT NULL DEFAULT '',
  lift_code     TEXT UNIQUE,
  floors        INTEGER NOT NULL DEFAULT 12,
  grade         TEXT NOT NULL DEFAULT 'A',
  drift_ratio   REAL NOT NULL DEFAULT 1.0,
  days_left     REAL,
  serves_oku    INTEGER NOT NULL DEFAULT 0,
  sibling_id    TEXT,
  stopped       INTEGER NOT NULL DEFAULT 0,   -- 1 => out of service (grade E)
  last_ride_at  TEXT
);

CREATE TABLE IF NOT EXISTS boxes (
  id            TEXT PRIMARY KEY,
  lift_id       TEXT NOT NULL REFERENCES lifts(id),
  fw            TEXT,
  state         TEXT NOT NULL DEFAULT 'idle',   -- idle | riding | alert | offline_buffer
  power         TEXT,                            -- 'mains' | 'battery' | null (MVP: unknown)
  battery_pct   INTEGER,                         -- null on the MVP box
  temp_c        REAL,
  queue_count   INTEGER NOT NULL DEFAULT 0,      -- rides buffered on the box, waiting to send
  last_heartbeat TEXT,
  sensor_online INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS rides (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  msg_id        TEXT UNIQUE,                     -- idempotency key from the Pi / app
  lift_id       TEXT NOT NULL REFERENCES lifts(id),
  source        TEXT NOT NULL CHECK (source IN ('box','rider')),
  time          TEXT NOT NULL,
  from_floor    INTEGER,
  to_floor      INTEGER,
  trip_s        REAL,
  top_speed_mps REAL,
  start_jerk    REAL,
  stop_jolt     REAL,
  shake_rms     REAL,
  door_open_s   REAL,
  door_close_s  REAL,
  door_jolt     REAL,
  door_sound_db REAL,
  busy          INTEGER NOT NULL DEFAULT 0,
  simulated     INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS idx_rides_lift_time ON rides(lift_id, time);
CREATE INDEX IF NOT EXISTS idx_rides_msg ON rides(msg_id);

CREATE TABLE IF NOT EXISTS baselines (
  lift_id   TEXT NOT NULL REFERENCES lifts(id),
  busy      INTEGER NOT NULL,
  metric    TEXT NOT NULL,
  origin    TEXT NOT NULL DEFAULT 'sim',   -- 'sim' (simulated rides) | 'real' (real sensors)
  normal    REAL NOT NULL,
  samples   INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (lift_id, busy, metric, origin)
);

CREATE TABLE IF NOT EXISTS alerts (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  msg_id        TEXT UNIQUE,
  lift_id       TEXT NOT NULL REFERENCES lifts(id),
  level         TEXT NOT NULL CHECK (level IN ('P0','P1','P2')),
  reason        TEXT,            -- P0: 'test' | 'stopped_between_floors' | 'sos'
  source        TEXT,            -- 'box' | 'rider' | 'cloud'
  finding       TEXT,
  likely_part   TEXT,
  days_left     REAL,
  drift_ratio   REAL,
  evidence_rides INTEGER,
  between_floors TEXT,           -- JSON "[11,12]"
  car_power     TEXT,
  phones_in_car INTEGER,
  own_alarm     INTEGER,
  created_at    TEXT NOT NULL,
  resolved_at   TEXT
);
CREATE INDEX IF NOT EXISTS idx_alerts_lift ON alerts(lift_id, resolved_at);
-- SOS metadata (added after the hackathon MVP): safe on older DBs.
`);
try { db.exec(`ALTER TABLE alerts ADD COLUMN sos_type TEXT`); } catch {}
// Baselines keyed by origin (added with the real Pi box): rebuild an older table in place.
if (!db.prepare('PRAGMA table_info(baselines)').all().some((c) => c.name === 'origin')) {
  db.exec(`BEGIN;
    CREATE TABLE baselines_v2 (
      lift_id TEXT NOT NULL REFERENCES lifts(id), busy INTEGER NOT NULL, metric TEXT NOT NULL,
      origin TEXT NOT NULL DEFAULT 'sim', normal REAL NOT NULL, samples INTEGER NOT NULL DEFAULT 0,
      PRIMARY KEY (lift_id, busy, metric, origin));
    INSERT INTO baselines_v2 (lift_id, busy, metric, origin, normal, samples)
      SELECT lift_id, busy, metric, 'sim', normal, samples FROM baselines;
    DROP TABLE baselines;
    ALTER TABLE baselines_v2 RENAME TO baselines;
    COMMIT;`);
}
try { db.exec(`ALTER TABLE alerts ADD COLUMN has_oku INTEGER`); } catch {}
db.exec(`
CREATE TABLE IF NOT EXISTS work_orders (
  id          TEXT PRIMARY KEY,               -- 'WO-1043'
  lift_id     TEXT NOT NULL REFERENCES lifts(id),
  alert_id    INTEGER REFERENCES alerts(id),
  part        TEXT,
  slot        TEXT,
  status      TEXT NOT NULL DEFAULT 'draft',  -- draft|approved|fixed|verified|held
  approved_by TEXT,
  created_at  TEXT NOT NULL,
  updated_at  TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS repair_proofs (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  work_order_id TEXT NOT NULL UNIQUE REFERENCES work_orders(id),
  before_ratio  REAL,
  after_ratio   REAL,
  rides_checked INTEGER NOT NULL DEFAULT 0,
  result        TEXT NOT NULL DEFAULT 'pending'  -- pending|verified|held
);

CREATE TABLE IF NOT EXISTS reports (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  lift_id    TEXT NOT NULL REFERENCES lifts(id),
  lang       TEXT NOT NULL DEFAULT 'en' CHECK (lang IN ('en','ms','zh')),
  text       TEXT,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS notices (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  block         TEXT NOT NULL,
  work_order_id TEXT REFERENCES work_orders(id),
  body_en       TEXT, body_ms TEXT, body_zh TEXT,
  sent_at       TEXT NOT NULL
);
`);

const now = () => new Date().toISOString();

/* ---------- helpers ---------- */

/** Parse "SAMPLE-B-L2" -> { block: 'B', name: 'Lift 2' }. Falls back gracefully. */
function parseLiftId(liftId) {
  const m = /^([A-Za-z]+)-([A-Za-z]+)-L(\d+)$/.exec(liftId || '');
  if (m) return { block: m[2].toUpperCase(), name: `Lift ${m[3]}` };
  return { block: '', name: liftId || 'Unknown lift' };
}

let nextCode = 9000;
function ensureLift(liftId) {
  let lift = db.prepare('SELECT * FROM lifts WHERE id = ?').get(liftId);
  if (lift) return lift;
  // Auto-create on first contact so a brand-new box never gets stuck.
  const { block, name } = parseLiftId(liftId);
  db.prepare(`INSERT INTO lifts (id, block, name, lift_code) VALUES (?,?,?,?)`)
    .run(liftId, block, name, `LB-${String(nextCode++).padStart(4, '0')}`);
  return db.prepare('SELECT * FROM lifts WHERE id = ?').get(liftId);
}

function getLift(liftId) {
  return db.prepare('SELECT * FROM lifts WHERE id = ?').get(liftId);
}

/** Insert a ride. Returns { id, duplicate } — duplicate msg_id retries are clean 200s. */
function insertRide(r) {
  ensureLift(r.lift_id);
  if (r.msg_id) {
    const dup = db.prepare('SELECT id FROM rides WHERE msg_id = ?').get(r.msg_id);
    if (dup) return { id: dup.id, duplicate: true };
  }
  const stmt = db.prepare(`INSERT INTO rides
    (msg_id, lift_id, source, time, from_floor, to_floor, trip_s, top_speed_mps,
     start_jerk, stop_jolt, shake_rms, door_open_s, door_close_s, door_jolt,
     door_sound_db, busy, simulated)
    VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`);
  // One clock for every client: the Pi sends local time with an offset (+08:00), the seed
  // and the apps send UTC. Store UTC so day buckets and "latest ride" sort correctly.
  const time = r.time ? new Date(r.time).toISOString() : now();
  // Simulated rides may say so with `simulated: true` or `label: "SIMULATED"` (the Pi box).
  const simulated = r.simulated != null ? !!r.simulated : r.label === 'SIMULATED';
  // Every nullable sensor field passes through untouched: null stays null.
  const info = stmt.run(
    r.msg_id ?? null, r.lift_id, r.source, time,
    r.from_floor ?? null, r.to_floor ?? null, r.trip_s ?? null, r.top_speed_mps ?? null,
    r.start_jerk ?? null, r.stop_jolt ?? null, r.shake_rms ?? null,
    r.door_open_s ?? null, r.door_close_s ?? null, r.door_jolt ?? null,
    r.door_sound_db ?? null, r.busy ? 1 : 0, simulated ? 1 : 0
  );
  db.prepare('UPDATE lifts SET last_ride_at = ? WHERE id = ?').run(time, r.lift_id);
  return { id: info.lastInsertRowid, duplicate: false };
}

/** Insert a P0 alert (dedupe by msg_id). Returns { id, duplicate }. */
function insertP0(a) {
  ensureLift(a.lift_id);
  if (a.msg_id) {
    const dup = db.prepare('SELECT id FROM alerts WHERE msg_id = ?').get(a.msg_id);
    if (dup) return { id: dup.id, duplicate: true };
  }
  const info = db.prepare(`INSERT INTO alerts
    (msg_id, lift_id, level, reason, source, finding, between_floors, car_power,
     phones_in_car, own_alarm, sos_type, has_oku, created_at)
    VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)`)
    .run(a.msg_id ?? null, a.lift_id, 'P0', a.reason || 'stopped_between_floors',
      a.source || 'box', a.finding || 'Possible entrapment',
      a.between_floors ? JSON.stringify(a.between_floors) : null,
      a.car_power ?? null, a.phones_in_car ?? null,
      a.own_alarm == null ? null : (a.own_alarm ? 1 : 0),
      a.sos_type ?? null, a.has_oku == null ? null : (a.has_oku ? 1 : 0), now());
  return { id: info.lastInsertRowid, duplicate: false };
}

function getOpenP0(liftId) {
  return db.prepare(`SELECT * FROM alerts WHERE lift_id = ? AND level = 'P0' AND resolved_at IS NULL
                     ORDER BY id DESC LIMIT 1`).get(liftId);
}

function upsertBox(b) {
  db.prepare(`INSERT INTO boxes (id, lift_id, fw, state, power, battery_pct, temp_c, queue_count, last_heartbeat, sensor_online)
    VALUES (@id, @lift_id, @fw, @state, @power, @battery_pct, @temp_c, @queue_count, @last_heartbeat, 1)
    ON CONFLICT(id) DO UPDATE SET
      lift_id = @lift_id, fw = @fw, state = @state, power = @power,
      battery_pct = @battery_pct, temp_c = @temp_c, queue_count = @queue_count,
      last_heartbeat = @last_heartbeat, sensor_online = 1`)
    .run({
      id: b.box_id, lift_id: b.lift_id,
      fw: b.fw ?? null, state: b.state || 'idle',
      power: b.power ?? null, battery_pct: b.battery_pct ?? null,
      temp_c: b.temp_c ?? null, queue_count: b.queue_count ?? 0,
      last_heartbeat: now()
    });
}

/** Mark boxes silent > 30 s as offline. Returns boxes that just went offline. */
function sweepBoxes() {
  const cutoff = new Date(Date.now() - 30_000).toISOString();
  const stale = db.prepare(`SELECT * FROM boxes WHERE sensor_online = 1 AND last_heartbeat < ?`).all(cutoff);
  for (const box of stale) {
    db.prepare(`UPDATE boxes SET sensor_online = 0, state = 'offline_buffer' WHERE id = ?`).run(box.id);
  }
  return stale;
}

function riderRidesLast24h(liftId) {
  const cutoff = new Date(Date.now() - 24 * 3600e3).toISOString();
  return db.prepare(`SELECT COUNT(*) AS n FROM rides
    WHERE lift_id = ? AND source = 'rider' AND time > ?`).get(liftId, cutoff).n;
}

function recentRides(liftId, days = 30) {
  const cutoff = new Date(Date.now() - days * 24 * 3600e3).toISOString();
  return db.prepare('SELECT * FROM rides WHERE lift_id = ? AND time > ? ORDER BY time')
    .all(liftId, cutoff);
}

module.exports = {
  db, now, ensureLift, getLift, parseLiftId,
  insertRide, insertP0, getOpenP0, upsertBox, sweepBoxes,
  riderRidesLast24h, recentRides
};
