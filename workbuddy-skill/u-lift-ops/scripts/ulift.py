#!/usr/bin/env python3
"""
U-Lift Ops CLI — thin deterministic wrapper over the U-Lift backend API.
Env: ULIFT_API_URL (default http://localhost:8080), ULIFT_DEVICE_KEY (device endpoints only).

Commands:
  status                  one-line status + grade for every lift
  decisions               lifts needing attention, ranked by impact
  risk <lift_id>          mechanical risk leaderboard for a lift
  full <lift_id>          full lift detail (trend, WO, proof, box, latest ride)
  wos [status]            work orders (+ lift + proof)
  approve <wo_id>         approve a work order (manager already confirmed) + notice generated
  proof <wo_id>           repair proof verdict
  notices <block>         3-language notices for a block
  reports                 resident reports incl. HELP requests
  overview                KPI counts + sample downtime series
  weekly                  JSON bundle for the weekly JMB report (all of the above + per-lift risk)
"""
import json
import os
import sys
import urllib.request
import urllib.error

BASE = os.environ.get('ULIFT_API_URL', 'http://localhost:8080').rstrip('/')
KEY = os.environ.get('ULIFT_DEVICE_KEY', '')


def req(method, path, key=False, body=None):
    data = json.dumps(body).encode() if body is not None else None
    r = urllib.request.Request(BASE + path, data=data, method=method)
    r.add_header('Content-Type', 'application/json')
    if key:
        r.add_header('X-Device-Key', KEY)
    try:
        with urllib.request.urlopen(r, timeout=10) as resp:
            return resp.status, json.loads(resp.read().decode() or '{}')
    except urllib.error.HTTPError as e:
        try:
            return e.code, json.loads(e.read().decode() or '{}')
        except Exception:
            return e.code, {}
    except Exception as e:
        print(f'error: cannot reach U-Lift API at {BASE} ({e})', file=sys.stderr)
        sys.exit(2)


def out(data):
    print(json.dumps(data, indent=2, ensure_ascii=False))


def main():
    cmd = sys.argv[1] if len(sys.argv) > 1 else 'status'
    arg = sys.argv[2] if len(sys.argv) > 2 else None

    if cmd == 'status':
        _, lifts = req('GET', '/api/lifts')
        out([{'id': l['id'], 'grade': l['grade'], 'status': l['status'],
              'drift_ratio': l.get('drift_ratio'), 'days_left': l.get('days_left'),
              'rider_rides_24h': l.get('rider_rides_24h'), 'open_p0': l.get('open_p0')} for l in lifts])
    elif cmd == 'decisions':
        out(req('GET', '/api/decisions')[1])
    elif cmd == 'risk':
        out(req('GET', f'/api/lifts/{arg}/risk')[1])
    elif cmd == 'full':
        out(req('GET', f'/api/lifts/{arg}/full')[1])
    elif cmd == 'wos':
        out(req('GET', '/api/workorders' + (f'?status={arg}' if arg else ''))[1])
    elif cmd == 'approve':
        s, d = req('POST', f'/api/workorders/{arg}/approve', body={'approved_by': 'JMB (WorkBuddy chat)'})
        if s != 200:
            print(f'approve failed: HTTP {s} {d}', file=sys.stderr)
            sys.exit(1)
        out(d)
    elif cmd == 'proof':
        out(req('GET', f'/api/workorders/{arg}/proof')[1])
    elif cmd == 'notices':
        out(req('GET', f'/api/notices?block={arg}')[1])
    elif cmd == 'reports':
        out(req('GET', '/api/reports')[1])
    elif cmd == 'overview':
        out(req('GET', '/api/overview')[1])
    elif cmd == 'weekly':
        lifts = req('GET', '/api/lifts')[1]
        bundle = {
            'lifts': lifts,
            'overview': req('GET', '/api/overview')[1],
            'decisions': req('GET', '/api/decisions')[1],
            'workorders': req('GET', '/api/workorders')[1],
            'reports': req('GET', '/api/reports')[1],
            'risk': {l['id']: req('GET', f"/api/lifts/{l['id']}/risk")[1] for l in lifts},
        }
        out(bundle)
    else:
        print(__doc__)
        sys.exit(1)


if __name__ == '__main__':
    main()
