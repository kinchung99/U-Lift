#!/usr/bin/env python3
"""
U-Lift fake box — pretends to be the Pi 5 box so the backend can be tested end to
end before the real hardware is ready. Same payloads, same cadence, same retry
behaviour. The real Pi firmware (edge code) should mirror this client.

Usage:
  python3 edge/fake_box.py --url http://localhost:8080 --key ULIFT_DEVICE_KEY
  python3 edge/fake_box.py --url ... --key ... --mode wear      # inject rising door-jolt rides
  python3 edge/fake_box.py --url ... --key ... --mode rush      # 8 AM busy rides
  python3 edge/fake_box.py --url ... --key ... --p0-test        # one TEST P0, then exit
  python3 edge/fake_box.py --url ... --key ... --seconds 60     # stop after N seconds

Behaviour:
  - Heartbeat every 10 s (queue_count reports buffered rides).
  - One ride every ~15 s; rides are buffered and resent with the same msg_id on
    network failure (server dedupes them, so retries are safe).
  - KeyboardInterrupt stops cleanly.
"""
import argparse
import json
import random
import time
import urllib.request
import urllib.error

RIDE_PERIOD_S = 15
HEARTBEAT_PERIOD_S = 10


def req(method, url, key=None, body=None):
    data = json.dumps(body).encode() if body is not None else None
    r = urllib.request.Request(url, data=data, method=method)
    r.add_header('Content-Type', 'application/json')
    if key:
        r.add_header('X-Device-Key', key)
    try:
        with urllib.request.urlopen(r, timeout=10) as resp:
            return resp.status, json.loads(resp.read().decode() or '{}')
    except Exception:
        return None, None


def make_ride(msg_id, lift, mode, tick):
    jitter = lambda v, s=0.15: round(v * (1 + random.uniform(-s, s)), 3)
    door_mult = 1.0
    if mode == 'wear':
        door_mult = 1.3 + tick * 0.1  # slowly rising door-jolt wear
    return {
        'lift_id': lift, 'source': 'box', 'msg_id': msg_id,
        'time': time.strftime('%Y-%m-%dT%H:%M:%SZ', time.gmtime()),
        'from_floor': 0, 'to_floor': random.randint(2, 12),
        'trip_s': jitter(31.0), 'top_speed_mps': jitter(1.0, 0.08),
        'start_jerk': jitter(0.8), 'stop_jolt': jitter(0.6),
        'shake_rms': jitter(0.031, 0.2),
        # MVP box: door timing / sound not measured yet -> null, never 0
        'door_open_s': None, 'door_close_s': None,
        'door_jolt': jitter(0.42 * door_mult) if mode == 'wear' else None,
        'door_sound_db': None,
        'busy': mode == 'rush',
        'simulated': True,  # made-up rides: the dashboards tag them SIMULATED
    }


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--url', default='http://localhost:8080')
    ap.add_argument('--key', default='')
    ap.add_argument('--box-id', default='box-b-l2')
    ap.add_argument('--lift', default='SAMPLE-B-L2')
    ap.add_argument('--mode', choices=['normal', 'wear', 'rush'], default='normal')
    ap.add_argument('--p0-test', action='store_true')
    ap.add_argument('--seconds', type=int, default=0)  # 0 = run forever
    args = ap.parse_args()
    U, K = args.url.rstrip('/'), args.key
    box, lift = args.box_id, args.lift

    buffered = []  # (msg_id, payload) waiting to resend
    counter = 0
    tick = 0
    started = time.time()
    print(f'[fake_box] {box} on {lift} -> {U} (mode {args.mode})')

    if args.p0_test:
        s, d = req('POST', f'{U}/api/alerts/p0', K, {
            'lift_id': lift, 'source': 'box', 'reason': 'test',
            'msg_id': f'{box}-p0-{int(time.time())}',
            'between_floors': [11, 12], 'car_power': 'on', 'phones_in_car': 1, 'own_alarm': False})
        print(f'[fake_box] P0 TEST sent -> {s} {d}')
        return

    last_hb, last_ride = 0.0, 0.0
    try:
        while True:
            now = time.time()
            if args.seconds and now - started > args.seconds:
                break
            if now - last_hb >= HEARTBEAT_PERIOD_S:
                s, d = req('POST', f'{U}/api/heartbeat', K, {
                    'box_id': box, 'lift_id': lift, 'fw': '0.3.0', 'temp_c': 41,
                    'queue_count': len(buffered), 'state': 'offline_buffer' if buffered else 'idle'})
                last_hb = now
                print(f'[fake_box] heartbeat -> {s} (queue {len(buffered)})')
            # try to flush buffered rides first (same msg_id = server dedupe)
            for msg_id, payload in list(buffered):
                s, d = req('POST', f'{U}/api/rides', K, payload)
                if s in (200, 201):
                    buffered.remove((msg_id, payload))
                    print(f'[fake_box] buffered ride {msg_id} flushed -> {s}')
            if now - last_ride >= RIDE_PERIOD_S:
                msg_id = f'{box}-{counter}'
                counter += 1
                payload = make_ride(msg_id, lift, args.mode, tick)
                tick += 1
                s, d = req('POST', f'{U}/api/rides', K, payload)
                if s in (200, 201):
                    print(f'[fake_box] ride {msg_id} -> {s} grade {d.get("grade") if d else "?"}')
                else:
                    buffered.append((msg_id, payload))
                    print(f'[fake_box] ride {msg_id} buffered (server unreachable)')
                last_ride = now
            time.sleep(0.5)
    except KeyboardInterrupt:
        print('\n[fake_box] stopped')


if __name__ == '__main__':
    main()
