#!/usr/bin/env python3
"""A tiny stand-in for the U-Lift server, with no dependencies, for testing the box with no laptop.

  python3 edge/mock_api.py                     # http://0.0.0.0:8080, like the real server
  ULIFT_DEVICE_KEY=secret python3 edge/mock_api.py   # then X-Device-Key is required, like the real server

The real server is prototype/ (Chan's Node app); its contract is prototype/server/hardware-notes.md.
This mock answers the four hardware endpoints the same way, so a Pi can be tested on its own. It keeps
everything in memory, has no AI (its grade is always A) and its lift status is labelled MOCK.
"""
import argparse, json, os, re, threading, time
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

OFFLINE_AFTER_S = 30
P0_REASONS = ("test", "stopped_between_floors", "sos")
state = {"lifts": set(), "rides": [], "p0": [], "boxes": {}, "seen": {}, "next_id": 1}
lock = threading.Lock()
KEY = os.environ.get("ULIFT_DEVICE_KEY", "") or os.environ.get("MOCK_KEY", "")


def new_id():
    state["next_id"] += 1
    return state["next_id"] - 1


def lift_status(lift_id):
    with lock:
        boxes = [b for b in state["boxes"].values() if b["lift_id"] == lift_id]
        box = max(boxes, key=lambda b: b["received"]) if boxes else None
        open_p0 = next((a for a in reversed(state["p0"]) if a["lift_id"] == lift_id and not a.get("resolved")), None)
        rides = [r for r in state["rides"] if r["lift_id"] == lift_id]
    online = None if box is None else time.time() - box["received"] < OFFLINE_AFTER_S
    status = "p0" if open_p0 else "sensor_offline" if box and not online else "good"
    return {"id": lift_id, "status": status, "grade": "A", "open_p0": bool(open_p0), "sensor_online": online,
            "drift_ratio": 1.0, "days_left": None, "rides": len(rides), "source": "MOCK",
            "server_time": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime())}


class Handler(BaseHTTPRequestHandler):
    def log_message(self, fmt, *args):
        print(time.strftime("%H:%M:%S"), self.command, self.path, flush=True)

    def reply(self, code, body):
        data = json.dumps(body).encode()
        self.send_response(code)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(data)))
        self.end_headers()
        self.wfile.write(data)

    def body(self):
        n = int(self.headers.get("Content-Length") or 0)
        return json.loads(self.rfile.read(n) or b"{}")

    def key_ok(self, b=None):
        if b is not None and b.get("source") == "rider":
            return True                                   # rider phones carry no device key
        return not KEY or self.headers.get("X-Device-Key") == KEY

    def do_GET(self):
        m = re.fullmatch(r"/api/lifts/([\w\-]+)", self.path)
        if m:
            if not self.key_ok():
                return self.reply(401, {"error": "bad device key"})
            with lock:
                known = m.group(1) in state["lifts"]
            return self.reply(200, lift_status(m.group(1))) if known else self.reply(404, {"error": "unknown lift"})
        if self.path == "/api/debug":
            with lock:
                return self.reply(200, {"rides": state["rides"][-20:], "p0": state["p0"][-10:], "boxes": state["boxes"]})
        self.reply(200 if self.path == "/" else 404, {"service": "U-Lift mock API", "real_server": "prototype/"})

    def do_POST(self):
        m = re.fullmatch(r"/api/alerts/p0/(\d+)/resolve", self.path)
        if m:
            with lock:
                for a in state["p0"]:
                    if a["id"] == int(m.group(1)):
                        a["resolved"] = True
            return self.reply(200, {"resolved": True})
        try:
            b = self.body()
        except ValueError:
            return self.reply(400, {"error": "body is not JSON"})
        if not self.key_ok(b):
            return self.reply(401, {"error": "bad device key"})
        if self.path == "/api/heartbeat":
            if not b.get("box_id") or not b.get("lift_id"):
                return self.reply(400, {"error": "box_id and lift_id are required"})
            with lock:
                state["lifts"].add(b["lift_id"])
                state["boxes"][b["box_id"]] = {**b, "received": time.time()}
            return self.reply(200, {"online": True, "server_time": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime())})
        if self.path in ("/api/rides", "/api/alerts/p0"):
            if not b.get("lift_id"):
                return self.reply(400, {"error": "lift_id is required"})
            if self.path == "/api/rides" and b.get("source") not in ("box", "rider"):
                return self.reply(422, {"error": "source must be 'box' or 'rider'"})
            if self.path == "/api/alerts/p0" and b.get("reason") not in P0_REASONS:
                return self.reply(422, {"error": "reason must be 'test' | 'stopped_between_floors' | 'sos'"})
            with lock:
                if b.get("msg_id") in state["seen"]:
                    return self.reply(200, {"id": state["seen"][b["msg_id"]], "duplicate": True})  # a retry
                rid = new_id()
                if b.get("msg_id"):
                    state["seen"][b["msg_id"]] = rid
                state["lifts"].add(b["lift_id"])
                (state["rides"] if self.path == "/api/rides" else state["p0"]).append({**b, "id": rid})
            return self.reply(201, {"id": rid, "grade": "A", "status": "good"} if self.path == "/api/rides" else {"id": rid})
        self.reply(404, {"error": "not found"})


def main():
    ap = argparse.ArgumentParser(description="U-Lift mock API (stand-in for the real server in prototype/)")
    ap.add_argument("--host", default="0.0.0.0")
    ap.add_argument("--port", type=int, default=8080)
    a = ap.parse_args()
    print(f"U-Lift mock API on http://{a.host}:{a.port}/  (key required: {'yes' if KEY else 'no'})", flush=True)
    ThreadingHTTPServer((a.host, a.port), Handler).serve_forever()


if __name__ == "__main__":
    main()
