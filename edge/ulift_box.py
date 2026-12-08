#!/usr/bin/env python3
"""U-Lift Box: the Raspberry Pi program that rides in the lift car.

It reads the motion sensor and barometer, cuts the stream into rides, and sends one small JSON summary per ride
to the U-Lift API. It also sends a heartbeat every 10 s, keeps rides in a local SQLite queue when there is no
signal, raises a P0 entrapment alert by itself, and serves a status page for the Pi's screen.

Run on the Pi with real sensors:      python3 edge/ulift_box.py --source i2c
Run anywhere with a made-up lift:     python3 edge/ulift_box.py --source replay --speed 10
Settings live in edge/config.toml (copy edge/config.example.toml). The API key comes from ULIFT_DEVICE_KEY.

The box only listens. It never connects to the lift's controller, safety circuit or alarm.
"""
import argparse, collections, datetime as dt, json, math, os, random, sqlite3, statistics, threading, time
import tomllib, urllib.error, urllib.request, uuid
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

FW = "0.1.0"
HPA_PER_M = 0.12          # air pressure falls about 0.12 hPa per metre near sea level (docs/hardware.md)
G = 9.81

DEFAULTS = {
    "lift_id": "SAMPLE-B-L2", "box_id": "box-b-l2", "api_base": "http://127.0.0.1:8080",
    "source": "replay", "label": "", "sample_hz": 50, "floor_height_m": 3.0, "start_floor": 0,
    "ride_start_hpa_s": 0.03, "ride_stop_hpa_s": 0.012, "door_window_s": 6.0, "between_floors_m": 0.8,
    "floor_snap_m": 0.5, "entrapment_s": 60, "heartbeat_s": 10, "status_poll_s": 10,
    "queue_db": "edge/ulift_queue.db", "screen_bind": "127.0.0.1", "screen_port": 8081,
    "barometer": "bmp3xx", "barometer_address": 0x77, "gpio": False, "led_pin": 17, "button_pin": 27,
    "replay_speed": 1.0, "replay_scenario": "normal",
}


def now_iso():
    return dt.datetime.now().astimezone().isoformat(timespec="seconds")


def load_config(args):
    cfg = dict(DEFAULTS)
    path = args.config or os.path.join(os.path.dirname(os.path.abspath(__file__)), "config.toml")
    if os.path.exists(path):
        with open(path, "rb") as f:
            cfg.update(tomllib.load(f))
    for k in ("source", "api_base", "lift_id", "box_id", "label", "screen_port"):
        v = getattr(args, k, None)
        if v not in (None, ""):
            cfg[k] = v
    if cfg["source"] == "replay":
        # A made-up lift never writes into the demo lift's history or claims its box,
        # unless you ask for that on the command line.
        if not getattr(args, "lift_id", None):
            cfg["lift_id"] = "TEST-REPLAY-L1"
        if not getattr(args, "box_id", None):
            cfg["box_id"] = "replay-box"
    if args.speed:
        cfg["replay_speed"] = args.speed
    if args.scenario:
        cfg["replay_scenario"] = args.scenario
    if not cfg["label"]:
        cfg["label"] = "REAL" if cfg["source"] == "i2c" else "SIMULATED"
    cfg["device_key"] = os.environ.get("ULIFT_DEVICE_KEY", "")
    return cfg


# ----------------------------------------------------------------------------------------------- sensor sources
class I2CSource:
    """MPU-6050 + BMP390/BMP280 on the Pi's I2C bus (wiring: docs/hardware.md section 3)."""

    def __init__(self, cfg):
        import board, adafruit_mpu6050                       # imported here so replay mode needs no Pi libraries
        i2c = board.I2C()
        self.mpu = adafruit_mpu6050.MPU6050(i2c)
        try:                                                  # smooth above ~21 Hz, so 50 Hz sampling doesn't alias
            self.mpu.filter_bandwidth = adafruit_mpu6050.Bandwidth.BAND_21_HZ
        except AttributeError:
            pass
        if cfg["barometer"] == "bmp280":
            import adafruit_bmp280
            self.bmp = adafruit_bmp280.Adafruit_BMP280_I2C(i2c, address=cfg["barometer_address"])
        else:
            import adafruit_bmp3xx
            self.bmp = adafruit_bmp3xx.BMP3XX_I2C(i2c, address=cfg["barometer_address"])
            self.bmp.pressure_oversampling = 8
        self.dt = 1.0 / cfg["sample_hz"]
        self.p, self.n = self.bmp.pressure, 0

    def samples(self):
        t0, next_t = time.monotonic(), time.monotonic()
        while True:
            ax, ay, az = self.mpu.acceleration
            if self.n % 5 == 0:                               # the barometer is slower: read it at a fifth of the rate
                self.p = self.bmp.pressure
            self.n += 1
            yield time.monotonic() - t0, ax, ay, az, self.p
            next_t += self.dt
            time.sleep(max(0.0, next_t - time.monotonic()))


class ReplaySource:
    """A made-up lift for testing without hardware. Everything it produces is labelled SIMULATED."""

    def __init__(self, cfg):
        self.hz, self.speed, self.fh = cfg["sample_hz"], float(cfg["replay_speed"]), cfg["floor_height_m"]
        self.scenario = cfg["replay_scenario"]
        self.rng = random.Random(7)

    def _ride(self, floors, stop_fraction=1.0):
        """Vertical acceleration and height for one trip: speed up, cruise at about 1 m/s, slow down."""
        dist = floors * self.fh * stop_fraction
        a, vmax = 0.8, 1.0
        t_acc = vmax / a
        d_acc = 0.5 * a * t_acc ** 2
        cruise = max(0.0, (abs(dist) - 2 * d_acc) / vmax)
        sign = 1 if dist >= 0 else -1
        out, h, v, t = [], 0.0, 0.0, 0.0
        total = 2 * t_acc + cruise
        while t < total:
            acc = a if t < t_acc else (0.0 if t < t_acc + cruise else -a)
            v = max(0.0, v + acc / self.hz)
            h += v / self.hz
            out.append((sign * acc, sign * h))
            t += 1.0 / self.hz
        return out

    def _plan(self):
        if self.scenario == "stuck":
            return [("idle", 6), ("ride", 3, 1.0), ("idle", 8), ("door",), ("idle", 6), ("ride", 2, 0.75), ("idle", 90)]
        return [("idle", 6), ("ride", 3, 1.0), ("door",), ("idle", 10), ("ride", -2, 1.0), ("door",), ("idle", 10),
                ("ride", 4, 1.0), ("door",), ("idle", 10), ("ride", -5, 1.0), ("door",), ("idle", 15)]

    def samples(self):
        p0, h, t, step = 1008.0, 0.0, 0.0, 1.0 / self.hz
        r = self.rng
        while True:
            for item in self._plan():
                if item[0] == "idle" or item[0] == "door":
                    n = int((item[1] if item[0] == "idle" else 9) * self.hz)
                    for i in range(n):
                        jolt = 0.0
                        if item[0] == "door" and (int(2 * self.hz) <= i < int(2.1 * self.hz) or
                                                  int(7 * self.hz) <= i < int(7.1 * self.hz)):
                            jolt = 0.9
                        yield (t, r.gauss(0, 0.03) + jolt, r.gauss(0, 0.03), G + r.gauss(0, 0.02),
                               p0 - HPA_PER_M * h + r.gauss(0, 0.01))
                        t += step
                        time.sleep(step / self.speed)
                else:
                    base = h
                    for acc, dh in self._ride(item[1], item[2]):
                        shake = r.gauss(0, 0.06)
                        yield (t, r.gauss(0, 0.03) + shake, r.gauss(0, 0.03) + shake, G + acc + r.gauss(0, 0.02),
                               p0 - HPA_PER_M * (base + dh) + r.gauss(0, 0.01))
                        h = base + dh
                        t += step
                        time.sleep(step / self.speed)


# --------------------------------------------------------------------------------------------- ride detection
class RideDetector:
    """Turns 50 Hz samples into ride summaries (the fields in docs/hardware.md section 5) and watches for P0."""

    def __init__(self, cfg, emit_ride, emit_p0, status):
        self.cfg, self.emit_ride, self.emit_p0, self.status = cfg, emit_ride, emit_p0, status
        hz = cfg["sample_hz"]
        self.hz = hz
        self.p_win = collections.deque(maxlen=max(1, hz // 2))      # 0.5 s moving average of pressure
        self.p_hist = collections.deque(maxlen=hz + 1)              # 1 s of smoothed pressure, for the slope
        self.dyn_win = collections.deque(maxlen=5)
        self.p_ref, self.calib = None, []
        self.g_vec = (0.0, 0.0, G)
        self.state, self.cnt = "idle", 0
        self.ride, self.post_until, self.between_since, self.p0_sent = None, None, None, False

    def height(self, p):
        return (self.p_ref - p) / HPA_PER_M

    def floor_of(self, h):
        return int(round(h / self.cfg["floor_height_m"])) + self.cfg["start_floor"]

    def offset(self, h):
        fh = self.cfg["floor_height_m"]
        return h - round(h / fh) * fh

    def push(self, t, ax, ay, az, p):
        if self.p_ref is None:                                       # first 2 s: the car is still, at start_floor
            self.calib.append((p, ax, ay, az))
            if len(self.calib) >= 2 * self.hz:
                self.p_ref = statistics.median(c[0] for c in self.calib)
                self.g_vec = tuple(statistics.median(c[i] for c in self.calib) for i in (1, 2, 3))
                self.status["calibrated"] = True
            return
        self.p_win.append(p)
        ps = sum(self.p_win) / len(self.p_win)
        self.p_hist.append(ps)
        slope = (self.p_hist[-1] - self.p_hist[0]) * self.hz / max(1, len(self.p_hist) - 1)   # hPa per second
        gx, gy, gz = self.g_vec
        dyn = math.sqrt((ax - gx) ** 2 + (ay - gy) ** 2 + (az - gz) ** 2)   # m/s^2 away from rest
        self.dyn_win.append(dyn)
        dyn_s = sum(self.dyn_win) / len(self.dyn_win)
        h = self.height(ps)
        self.status["height_m"], self.status["floor"] = round(h, 2), self.floor_of(h)
        c = self.cfg

        if self.state == "idle":
            if abs(slope) > c["ride_start_hpa_s"]:
                self.cnt += 1
                if self.cnt >= int(0.6 * self.hz):
                    self.state, self.cnt = "riding", 0
                    self.between_since, self.p0_sent = None, False
                    self.ride = {"t0": t - 0.6, "h0": h, "speeds": [], "dyn": [], "jerk": [], "last_dyn": dyn_s}
                    self.status["state"] = "riding"
            else:
                self.cnt = 0
                self.g_vec = tuple(0.999 * g + 0.001 * a for g, a in zip(self.g_vec, (ax, ay, az)))  # slow drift
                off = self.offset(h)
                if abs(off) <= c["floor_snap_m"]:                         # re-anchor to the floor level we are at
                    self.p_ref -= 0.002 * off * HPA_PER_M
                    self.between_since, self.p0_sent = None, False
                elif abs(off) >= c["between_floors_m"]:
                    self.between_since = self.between_since or t
                    if not self.p0_sent and t - self.between_since >= c["entrapment_s"]:
                        self.p0_sent = True
                        near = self.floor_of(h - off)
                        self.emit_p0("stopped_between_floors",
                                     {"height_m": round(h, 2), "between": sorted([near, near + (1 if off > 0 else -1)])})
        elif self.state == "riding":
            r = self.ride
            r["speeds"].append(abs(slope) / HPA_PER_M)
            r["dyn"].append((t, dyn_s))
            r["jerk"].append((t, (dyn_s - r["last_dyn"]) * self.hz))
            r["last_dyn"] = dyn_s
            if abs(slope) < c["ride_stop_hpa_s"]:
                self.cnt += 1
                if self.cnt >= int(1.5 * self.hz):
                    r["t1"], r["h1"] = t - 1.5, h
                    self.state, self.cnt = "doors", 0
                    self.post_until, r["door"] = t + c["door_window_s"], []
                    self.status["state"] = "doors"
            else:
                self.cnt = 0
        elif self.state == "doors":
            self.ride["door"].append(abs(dyn_s))
            if t >= self.post_until:
                self.emit_ride(self.summary(self.ride))
                self.state, self.ride = "idle", None
                self.status["state"] = "idle"

    def summary(self, r):
        trip = r["t1"] - r["t0"]
        mid = [d for (tt, d) in r["dyn"] if r["t0"] + 2 < tt < r["t1"] - 2]
        start = [abs(j) for (tt, j) in r["jerk"] if tt < r["t0"] + 2.6]
        stop = [abs(d) for (tt, d) in r["dyn"] if tt > r["t1"] - 1.5]
        hour = dt.datetime.now().hour
        return {
            "lift_id": self.cfg["lift_id"], "source": "box", "time": now_iso(),
            "from_floor": self.floor_of(r["h0"]), "to_floor": self.floor_of(r["h1"]),
            "trip_s": round(trip, 1),
            "top_speed_mps": round(max(r["speeds"]) if r["speeds"] else 0.0, 2),
            "start_jerk": round(max(start) if start else 0.0, 2),                  # m/s^3, first seconds of the trip
            "stop_jolt": round(max(stop) if stop else 0.0, 2),                     # m/s^2, last 1.5 s of the trip
            "shake_rms": round(math.sqrt(sum(x * x for x in mid) / len(mid)), 3) if mid else None,  # m/s^2
            "door_open_s": None, "door_close_s": None,                             # not measured in the MVP
            "door_jolt": round(max(r["door"]), 2) if r["door"] else None,          # m/s^2, after the stop
            "door_sound_db": None,                                                 # microphone not used in the MVP
            "busy": hour in (7, 8, 17, 18),
        }


# ------------------------------------------------------------------------------------------------ the queue
class Outbox:
    """Every ride and P0 alert is saved before it is sent, so nothing is lost when the signal drops."""

    def __init__(self, path):
        os.makedirs(os.path.dirname(os.path.abspath(path)), exist_ok=True)
        self.db = sqlite3.connect(path, check_same_thread=False)
        self.lock = threading.Lock()
        self.db.execute("CREATE TABLE IF NOT EXISTS outbox (id INTEGER PRIMARY KEY, kind TEXT, path TEXT, payload TEXT,"
                        " created REAL, attempts INTEGER DEFAULT 0, sent REAL)")
        self.db.commit()

    def put(self, kind, path, payload):
        with self.lock:
            self.db.execute("INSERT INTO outbox (kind, path, payload, created) VALUES (?,?,?,?)",
                            (kind, path, json.dumps(payload), time.time()))
            self.db.commit()

    def next(self):
        with self.lock:
            return self.db.execute("SELECT id, kind, path, payload FROM outbox WHERE sent IS NULL "
                                   "ORDER BY (kind = 'p0') DESC, id LIMIT 1").fetchone()

    def done(self, row_id):
        with self.lock:
            self.db.execute("UPDATE outbox SET sent = ? WHERE id = ?", (time.time(), row_id))
            self.db.commit()

    def failed(self, row_id):
        with self.lock:
            self.db.execute("UPDATE outbox SET attempts = attempts + 1 WHERE id = ?", (row_id,))
            self.db.commit()

    def pending(self):
        with self.lock:
            return self.db.execute("SELECT COUNT(*) FROM outbox WHERE sent IS NULL").fetchone()[0]


def http_json(cfg, method, path, payload=None, timeout=5):
    req = urllib.request.Request(cfg["api_base"].rstrip("/") + path, method=method,
                                 data=json.dumps(payload).encode() if payload is not None else None,
                                 headers={"Content-Type": "application/json"})
    if cfg["device_key"]:
        req.add_header("X-Device-Key", cfg["device_key"])
    with urllib.request.urlopen(req, timeout=timeout) as resp:
        body = resp.read()
        return resp.status, (json.loads(body) if body else None)


# --------------------------------------------------------------------------------------------- the box itself
class Box:
    def __init__(self, cfg):
        self.cfg = cfg
        self.outbox = Outbox(cfg["queue_db"])
        self.status = {"lift_id": cfg["lift_id"], "box_id": cfg["box_id"], "label": cfg["label"], "fw": FW,
                       "source": cfg["source"], "state": "starting", "calibrated": False, "online": False,
                       "last_ok": None, "queued": 0, "last_ride": None, "rides_sent": 0, "p0": None,
                       "cloud": None, "floor": None, "height_m": None, "api_error": None}
        self.slock = threading.Lock()
        self.noted = {}
        self.stop = threading.Event()
        self.wake = threading.Event()            # set when there is a reason to try sending now
        self.detector = RideDetector(cfg, self.on_ride, self.on_p0, self.status)
        self.led = None

    def note(self, msg):
        if time.monotonic() - self.noted.get(msg, -1e9) > 60:      # a repeated problem: once a minute, not every retry
            self.noted[msg] = time.monotonic()
            print(f"{now_iso()} {msg}", flush=True)

    # events -------------------------------------------------------------------------------------------------
    def stamp(self, payload):
        payload.update({"msg_id": str(uuid.uuid4()), "box_id": self.cfg["box_id"], "label": self.cfg["label"],
                        "simulated": self.cfg["label"] == "SIMULATED",     # the server's REAL/SIMULATED flag
                        "box": {"power": "unknown", "battery_pct": None, "temp_c": cpu_temp(), "fw": FW}})
        return payload

    def on_ride(self, ride):
        ride = self.stamp(ride)
        self.outbox.put("ride", "/api/rides", ride)
        with self.slock:
            self.status["last_ride"] = ride
        print(f"{now_iso()} ride {ride['from_floor']}->{ride['to_floor']} {ride['trip_s']} s, "
              f"top {ride['top_speed_mps']} m/s, door jolt {ride['door_jolt']}  [{ride['label']}]", flush=True)

    def on_p0(self, reason, detail=None, label=None):
        alert = self.stamp({"lift_id": self.cfg["lift_id"], "source": "box", "time": now_iso(), "reason": reason,
                            "between_floors": (detail or {}).get("between"), "detail": detail or {}})
        if label:
            alert["label"], alert["simulated"] = label, label == "SIMULATED"
        self.outbox.put("p0", "/api/alerts/p0", alert)
        self.wake.set()                                              # P0 goes out first, right away
        with self.slock:
            self.status["p0"] = alert
        print(f"{now_iso()} P0 {reason} {detail or ''}  [{alert['label']}]", flush=True)

    def fake_door_fault(self):
        """TEST short press: one ride with a large door jolt, always labelled SIMULATED."""
        last = dict(self.status["last_ride"] or {"from_floor": 0, "to_floor": 3, "trip_s": 9.0, "top_speed_mps": 1.0,
                                                  "start_jerk": 1.0, "stop_jolt": 0.8, "shake_rms": 0.05})
        for k in ("msg_id", "box_id", "label", "box"):
            last.pop(k, None)
        last.update({"lift_id": self.cfg["lift_id"], "source": "box", "time": now_iso(), "door_jolt": 2.5,
                     "door_open_s": None, "door_close_s": None, "door_sound_db": None})
        ride = self.stamp(last)
        ride["label"], ride["simulated"] = "SIMULATED", True
        self.outbox.put("ride", "/api/rides", ride)
        print(f"{now_iso()} injected door fault ride [SIMULATED]", flush=True)

    # threads ------------------------------------------------------------------------------------------------
    def sender(self):
        backoff = 1.0
        while not self.stop.is_set():
            row = self.outbox.next()
            if not row:
                self.wake.wait(0.3)
                self.wake.clear()
                continue
            row_id, kind, path, payload = row
            try:
                code, _ = http_json(self.cfg, "POST", path, json.loads(payload))
                ok = 200 <= code < 300
            except urllib.error.HTTPError as e:
                ok = e.code == 409                                    # 409 = the server already has it
                if e.code in (400, 422):                              # bad data: drop it, never block the queue
                    self.note(f"API refused a {kind} as bad data ({e.code}): dropped")
                    ok = True
                elif not ok:                                          # key, URL, unknown lift or server error:
                    self.note(f"API answered {e.code} to a {kind}: kept, will retry. "   # keep it, lose nothing
                              "Check the URL, the key and the lift id")
            except (urllib.error.URLError, OSError, TimeoutError):
                ok = False
            if ok:
                self.outbox.done(row_id)
                backoff = 1.0
                with self.slock:
                    if kind == "ride":
                        self.status["rides_sent"] += 1
            else:
                self.outbox.failed(row_id)
                self.wake.wait(backoff)                             # a heartbeat that gets through wakes us early
                self.wake.clear()
                backoff = min(backoff * 2, 5.0)

    def heartbeat(self):
        while not self.stop.is_set():
            with self.slock:                   # the server's states: idle | riding | alert (it sets offline_buffer)
                state = "alert" if self.status["p0"] else "riding" if self.status["state"] == "riding" else "idle"
            hb = {"lift_id": self.cfg["lift_id"], "box_id": self.cfg["box_id"], "time": now_iso(),
                  "queue_count": self.outbox.pending(), "state": state, "fw": FW, "temp_c": cpu_temp(),
                  "power": None, "battery_pct": None, "label": self.cfg["label"]}
            api_error = None
            try:
                code, _ = http_json(self.cfg, "POST", "/api/heartbeat", hb)
                ok = 200 <= code < 300
            except urllib.error.HTTPError as e:                       # the API is reachable but said no
                ok, api_error = False, e.code
                self.note(f"API answered {e.code} to the heartbeat. Check the URL, the key and the lift id")
            except (urllib.error.URLError, OSError, TimeoutError):
                ok = False
            with self.slock:
                came_back = ok and not self.status["online"]
                self.status["online"] = ok
                self.status["api_error"] = api_error
                if ok:
                    self.status["last_ok"] = now_iso()
            if came_back:
                self.wake.set()
            self.stop.wait(self.cfg["heartbeat_s"])

    def cloud_status(self):
        while not self.stop.is_set():
            try:
                _, body = http_json(self.cfg, "GET", f"/api/lifts/{self.cfg['lift_id']}")
                with self.slock:
                    self.status["cloud"] = body
            except (urllib.error.URLError, OSError, TimeoutError, ValueError):
                pass
            self.stop.wait(self.cfg["status_poll_s"])

    def gpio(self):
        """LED on GPIO17, TEST button on GPIO27 (docs/hardware.md wiring). Only when gpio = true in config."""
        from gpiozero import LED, Button
        self.led = LED(self.cfg["led_pin"])
        btn = Button(self.cfg["button_pin"], hold_time=3)
        held = {"v": False}
        btn.when_held = lambda: (held.update(v=True), self.on_p0("test", {"via": "button"}))
        btn.when_released = lambda: (None if held["v"] else self.fake_door_fault(), held.update(v=False))
        while not self.stop.is_set():
            with self.slock:
                p0, online = self.status["p0"], self.status["online"]
            if p0:
                self.led.blink(0.1, 0.1)
            elif online:
                self.led.blink(0.2, 1.8)
            else:
                self.led.blink(0.2, 0.3, n=2)
            self.stop.wait(2.0)

    def run(self, duration=None, test_p0_at=None):
        src = I2CSource(self.cfg) if self.cfg["source"] == "i2c" else ReplaySource(self.cfg)
        for fn in (self.sender, self.heartbeat, self.cloud_status):
            threading.Thread(target=fn, daemon=True).start()
        if self.cfg["gpio"]:
            threading.Thread(target=self.gpio, daemon=True).start()
        start_server(self)
        t_start = time.monotonic()
        print(f"{now_iso()} U-Lift Box {FW}: lift {self.cfg['lift_id']}, source {self.cfg['source']} "
              f"({self.cfg['label']}), API {self.cfg['api_base']}, screen http://{self.cfg['screen_bind']}:"
              f"{self.cfg['screen_port']}/", flush=True)
        with self.slock:
            self.status["state"] = "calibrating"
        try:
            for sample in src.samples():
                self.detector.push(*sample)
                with self.slock:
                    self.status["queued"] = self.outbox.pending()
                if test_p0_at is not None and time.monotonic() - t_start >= test_p0_at:
                    test_p0_at = None
                    self.on_p0("test", {"via": "command line"})
                if duration and time.monotonic() - t_start >= duration:
                    break
        except KeyboardInterrupt:
            pass
        finally:
            self.stop.set()


def cpu_temp():
    try:
        with open("/sys/class/thermal/thermal_zone0/temp") as f:
            return round(int(f.read().strip()) / 1000, 1)
    except (OSError, ValueError):
        return None


# ------------------------------------------------------------------------------------------ the screen page
PAGE = """<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>U-Lift Box</title><style>
:root{--o:#FF7300;--od:#D35F00;--ink:#2B2B2B;--body:#4D4D4D;--line:#E6E6E6;--page:#F5F5F7;--good:#087F1C;--watch:#FBB315;--act:#C62F30;--out:#2B2B2B}
body{margin:0;font-family:Poppins,"Helvetica Neue",Arial,sans-serif;background:var(--page);color:var(--body)}
header{background:#0B0B0B;color:#fff;padding:10px 16px;display:flex;justify-content:space-between;align-items:center}
header b{color:var(--o)} .tag{border:1px solid #fff;border-radius:32px;padding:2px 10px;font-size:12px}
main{padding:10px;display:grid;gap:10px;grid-template-columns:1fr 1fr} .card{background:#fff;border:1px solid var(--line);border-radius:16px;padding:12px}
.wide{grid-column:1/-1} @media (max-width:600px){main{grid-template-columns:1fr}}
.big{font-size:26px;font-weight:700;color:var(--ink)} .pill{display:inline-block;border-radius:32px;padding:4px 14px;color:#fff;font-weight:600}
.good{background:var(--good)} .watch{background:var(--watch);color:#2B2B2B} .act{background:var(--act)} .out{background:var(--out)} .unk{background:#757575}
.p0{background:var(--act);color:#fff;border-radius:16px;padding:12px;font-size:20px;font-weight:700;display:none;grid-column:1/-1}
button{background:var(--od);color:#fff;border:0;border-radius:32px;padding:10px 16px;font-size:15px;font-weight:600;margin:2px}
button.sec{background:#fff;color:var(--od);border:2px solid var(--od)} small{color:#757575}
</style></head><body><header><span><b>U-Lift</b> Box · <span id="lift"></span></span><span class="tag" id="label"></span></header>
<main><div class="p0" id="p0"></div>
<div class="card"><small>Lift status from the U-Lift AI</small><div class="big"><span class="pill unk" id="pill">waiting</span> <span id="grade"></span></div></div>
<div class="card"><small>This box</small><div id="box"></div></div>
<div class="card"><small>Last ride</small><div id="ride">none yet</div></div>
<div class="card wide"><button onclick="act('/test-p0')">TEST entrapment alert</button> <button class="sec" onclick="act('/fake-door')">Fake door fault (simulated)</button>
<button class="sec" onclick="act('/clear')">Clear local alert</button></div>
<small class="wide">Demo hardware. It only listens and never connects to the lift's controls. Not a certified safety device.</small></main>
<script>
const P={good:["good","✓ Good"],watch:["watch","▲ Watch"],act_now:["act","● Act now"],out_of_service:["out","✕ Out of service"],p0:["act","● P0 alert"],sensor_offline:["unk","Sensor offline"]};
async function act(p){await fetch(p,{method:'POST'});tick()}
async function tick(){const s=await (await fetch('/status.json')).json();
lift.textContent=s.lift_id;label.textContent=s.label;
const c=s.cloud||{};const m=P[c.status]||["unk",c.status?c.status:"no cloud yet"];pill.className="pill "+m[0];pill.textContent=m[1];grade.textContent=c.grade?("Grade "+c.grade):"";
const hm=x=>x?x.slice(11,19):"";box.innerHTML=(s.online?"✓ Online":(s.api_error?"✕ API says "+s.api_error+": check key and URL":"✕ Offline, saving rides"))+" · queue "+s.queued+"<br>floor "+(s.floor??"?")+" · "+s.state+" · rides sent "+s.rides_sent+(s.last_ok?"<br><small>last contact "+hm(s.last_ok)+"</small>":"");
const r=s.last_ride;ride.innerHTML=r?("Floor "+r.from_floor+" → "+r.to_floor+" · "+r.trip_s+" s · top "+r.top_speed_mps+" m/s · door jolt "+(r.door_jolt??"–")+" · "+r.label):"none yet";
if(s.p0){p0.style.display="block";p0.textContent="P0 "+(s.p0.reason==="test"?"TEST alert":"possible entrapment")+" · "+hm(s.p0.time)+" · "+(s.queued?"queued, sending":"sent")}else{p0.style.display="none"}}
setInterval(tick,1000);tick();
</script></body></html>"""


def start_server(box):
    class H(BaseHTTPRequestHandler):
        def log_message(self, *a):
            pass

        def send(self, code, body, ctype="application/json"):
            data = body if isinstance(body, bytes) else body.encode()
            self.send_response(code)
            self.send_header("Content-Type", ctype)
            self.send_header("Content-Length", str(len(data)))
            self.end_headers()
            self.wfile.write(data)

        def do_GET(self):
            if self.path == "/":
                return self.send(200, PAGE, "text/html; charset=utf-8")
            if self.path == "/status.json":
                with box.slock:
                    return self.send(200, json.dumps(box.status))
            self.send(404, '{"error":"not found"}')

        def do_POST(self):
            if self.path == "/test-p0":
                box.on_p0("test", {"via": "screen"})
            elif self.path == "/fake-door":
                box.fake_door_fault()
            elif self.path == "/clear":
                with box.slock:
                    box.status["p0"] = None
            else:
                return self.send(404, '{"error":"not found"}')
            self.send(200, '{"ok":true}')

    srv = ThreadingHTTPServer((box.cfg["screen_bind"], int(box.cfg["screen_port"])), H)
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    return srv


def main():
    ap = argparse.ArgumentParser(description="U-Lift Box (Raspberry Pi)")
    ap.add_argument("--config")
    ap.add_argument("--source", choices=["i2c", "replay"])
    ap.add_argument("--api", dest="api_base")
    ap.add_argument("--lift", dest="lift_id")
    ap.add_argument("--box", dest="box_id")
    ap.add_argument("--label", choices=["REAL", "SIMULATED"])
    ap.add_argument("--port", dest="screen_port", type=int)
    ap.add_argument("--speed", type=float, help="replay only: play the made-up lift this many times faster")
    ap.add_argument("--scenario", choices=["normal", "stuck"], help="replay only")
    ap.add_argument("--duration", type=float, help="stop after this many seconds (for tests)")
    ap.add_argument("--test-p0-at", type=float, help="send a TEST P0 alert after this many seconds")
    args = ap.parse_args()
    cfg = load_config(args)
    Box(cfg).run(duration=args.duration, test_p0_at=args.test_p0_at)


if __name__ == "__main__":
    main()
