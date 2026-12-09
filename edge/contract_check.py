#!/usr/bin/env python3
"""
U-Lift hardware contract checker — run this against any U-Lift backend to prove
the Pi 5 box / ESP32-S3 integration works before pointing the real hardware at it.

Usage:
  python3 edge/contract_check.py --url http://localhost:8080 --key ULIFT_DEVICE_KEY
  python3 edge/contract_check.py --url ... --key ... --offline-check --mode wear --p0-test

Flags:
  --offline-check   also verify the 30 s heartbeat-silence => sensor_offline rule
  --mode wear|rush  also run the named simulator check
  --p0-test         also run the P0 entrapment + resident SOS checks

Exits 0 only when every check passes. Prints "N failed" at the end.
"""
import argparse
import json
import time
import urllib.request
import urllib.error

passed = 0
failed = 0


def req(method, url, key=None, body=None):
    data = json.dumps(body).encode() if body is not None else None
    r = urllib.request.Request(url, data=data, method=method)
    r.add_header('Content-Type', 'application/json')
    if key:
        r.add_header('X-Device-Key', key)
    try:
        with urllib.request.urlopen(r, timeout=10) as resp:
            return resp.status, json.loads(resp.read().decode() or '{}')
    except urllib.error.HTTPError as e:
        try:
            return e.code, json.loads(e.read().decode() or '{}')
        except Exception:
            return e.code, {}


def check(name, cond, extra=''):
    global passed, failed
    if cond:
        passed += 1
        print(f'  ok  {name}')
    else:
        failed += 1
        print(f'FAIL  {name} {extra}')


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--url', default='http://localhost:8080')
    ap.add_argument('--key', default='')
    ap.add_argument('--lift', default='SAMPLE-B-L2')
    ap.add_argument('--offline-check', action='store_true')
    ap.add_argument('--mode', choices=['wear', 'rush'], default=None)
    ap.add_argument('--p0-test', action='store_true')
    args = ap.parse_args()
    U, K, LIFT = args.url.rstrip('/'), args.key, args.lift

    print(f'[contract] checking {U} (lift {LIFT})')

    # --- device key enforcement ---
    s, _ = req('GET', f'{U}/api/lifts/{LIFT}')
    check('device view without key -> 401', s == 401, f'got {s}')
    s, _ = req('GET', f'{U}/api/lifts/{LIFT}', 'wrong-key')
    check('device view with wrong key -> 401', s == 401, f'got {s}')
    s, d = req('GET', f'{U}/api/lifts/{LIFT}', K)
    check('device view with key -> 200', s == 200, f'got {s}')
    check('device view always reports grade', isinstance(d.get('grade'), str))
    check('device view reports sensor_online flag', 'sensor_online' in d)
    check('device view reports open_p0 flag', 'open_p0' in d)

    # --- heartbeat (on C-L1 so the extra box never shadows the demo box) ---
    s, d = req('POST', f'{U}/api/heartbeat', None,
               {'box_id': 'contract-box', 'lift_id': 'SAMPLE-C-L1', 'fw': '0.3.0', 'temp_c': 41})
    check('heartbeat without key -> 401', s == 401, f'got {s}')
    s, d = req('POST', f'{U}/api/heartbeat', K,
               {'box_id': 'contract-box', 'lift_id': 'SAMPLE-C-L1', 'fw': '0.3.0', 'temp_c': 41, 'queue_count': 0, 'state': 'idle'})
    check('heartbeat accepted -> online true', s == 200 and d.get('online') is True)

    # --- rides: validation, null preservation, msg_id dedupe ---
    s, _ = req('POST', f'{U}/api/rides', K, {'source': 'box'})
    check('ride missing lift_id -> 400', s == 400, f'got {s}')
    s, _ = req('POST', f'{U}/api/rides', K, {'lift_id': LIFT, 'source': 'box', 'trip_s': 'fast'})
    check('ride wrong type -> 422', s == 422, f'got {s}')
    ride = {'lift_id': LIFT, 'source': 'box', 'msg_id': f'contract-{int(time.time())}',
            'trip_s': 31.4, 'top_speed_mps': 1.02, 'start_jerk': 0.84, 'stop_jolt': 0.61,
            'shake_rms': 0.031, 'door_open_s': None, 'door_close_s': None,
            'door_jolt': None, 'door_sound_db': None, 'busy': False,
            'simulated': True}  # a test ride: tagged SIMULATED, never part of a real box's normal
    s, d = req('POST', f'{U}/api/rides', K, ride)
    check('ride with null sensor fields -> 201', s == 201, f'got {s}')
    s, d2 = req('POST', f'{U}/api/rides', K, ride)  # retry with same msg_id
    check('duplicate msg_id retry -> 200 duplicate', s == 200 and d2.get('duplicate') is True)
    s, rows = req('GET', f'{U}/api/lifts/{LIFT}/rides?days=1')
    mine = [x for x in rows if x.get('msg_id') == ride['msg_id']]
    check('exactly one row for the msg_id', len(mine) == 1, f'rows={len(mine)}')
    if mine:
        check('null fields preserved (never coerced to 0)',
              mine[0].get('door_jolt') is None and mine[0].get('door_sound_db') is None)
    # A box ride WITHOUT the key must be refused — unless it explicitly says simulated:true
    # (Hardware Studio). Your real Pi never sends that flag, so it always needs the key.
    s, _ = req('POST', f'{U}/api/rides', None,
               {'lift_id': LIFT, 'source': 'box', 'msg_id': f'contract-nokey-{int(time.time())}', 'trip_s': 30})
    check('box ride without key -> 401 (real box data always needs X-Device-Key)', s == 401, f'got {s}')
    s, _ = req('POST', f'{U}/api/rides', None,
               {'lift_id': LIFT, 'source': 'box', 'simulated': True, 'msg_id': f'contract-sim-{int(time.time())}', 'trip_s': 30})
    check('simulated box ride without key -> 201 (flagged SIMULATED)', s == 201, f'got {s}')

    # --- mode checks ---
    if args.mode == 'rush':
        s, d = req('POST', f'{U}/api/demo/rush', None, {})
        check('rush replay stays grade A/B (load-adjusted)',
              s == 200 and d.get('grade') in ('A', 'B') and d.get('stayed_good'), str(d.get('grade')))
    if args.mode == 'wear':
        s, d = req('POST', f'{U}/api/demo/wear', None, {})
        check('wear replay reaches grade D with days-left forecast',
              s == 200 and d.get('final_grade') == 'D' and isinstance(d.get('days_left'), (int, float)),
              str(d.get('final_grade')))
        check('wear drafts a work order', bool(d.get('work_order')))

    # --- offline check ---
    if args.offline_check:
        s, d = req('POST', f'{U}/api/demo/boxoffline', None, {})
        check('boxoffline sim returns rider confirmation', s == 200 and d.get('rider_rides_24h', 0) >= 5,
              f"n={d.get('rider_rides_24h')}")
        s, d = req('GET', f'{U}/api/lifts/{LIFT}', K)
        check('sensor_offline after heartbeat silence', d.get('status') == 'sensor_offline', d.get('status'))
        check('grade still reported during sensor_offline', isinstance(d.get('grade'), str))
        check('sensor_online false during sensor_offline', d.get('sensor_online') is False)
        # heartbeat restores
        req('POST', f'{U}/api/heartbeat', K,
            {'box_id': 'box-b-l2', 'lift_id': LIFT, 'fw': '0.3.0'})
        s, d = req('GET', f'{U}/api/lifts/{LIFT}', K)
        check('heartbeat restores sensor_online', d.get('sensor_online') is True)

    # --- P0 checks ---
    if args.p0_test:
        p0 = {'lift_id': LIFT, 'source': 'box', 'reason': 'stopped_between_floors',
              'msg_id': f'contract-p0-{int(time.time())}', 'between_floors': [11, 12],
              'car_power': 'on', 'phones_in_car': 1, 'own_alarm': False}
        s, d = req('POST', f'{U}/api/alerts/p0', K, p0)
        check('box P0 accepted -> 201', s == 201, f'got {s}')
        pid = d.get('id')
        s, d2 = req('POST', f'{U}/api/alerts/p0', K, p0)
        check('duplicate P0 msg_id -> 200 same id', s == 200 and d2.get('id') == pid)
        s, d = req('GET', f'{U}/api/lifts/{LIFT}', K)
        check('P0 takes precedence in device view', d.get('status') == 'p0' and d.get('open_p0') is True)
        check('grade still reported during P0', isinstance(d.get('grade'), str))
        # resident SOS without key
        sos = {'lift_id': LIFT, 'source': 'rider', 'reason': 'sos', 'sos_type': 'trapped',
               'phones_in_car': 3, 'has_oku': True, 'msg_id': f'contract-sos-{int(time.time())}'}
        s, d = req('POST', f'{U}/api/alerts/p0', None, sos)
        check('resident SOS (no key) -> 201', s == 201, f'got {s}')
        sid = d.get('id')
        s, d = req('POST', f'{U}/api/alerts/p0/{sid}/enroute')
        check('technician enroute endpoint', s == 200 and d.get('status') == 'enroute')
        s, d = req('POST', f'{U}/api/alerts/p0/{sid}/resolve')
        check('clear P0 endpoint', s == 200 and d.get('resolved') is True)
        if pid:
            req('POST', f'{U}/api/alerts/p0/{pid}/resolve')
        s, d = req('GET', f'{U}/api/lifts/{LIFT}', K)
        check('device view clears after resolve', d.get('open_p0') is False and d.get('status') != 'p0')

    print(f'\n{passed} passed, {failed} failed')
    raise SystemExit(1 if failed else 0)


if __name__ == '__main__':
    main()
