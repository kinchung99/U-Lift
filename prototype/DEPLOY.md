# Deploy U-Lift on Tencent Cloud Lighthouse

One Lighthouse instance runs the whole prototype: API + WebSocket + SQLite + the
static frontend. Judges open the public link in a private window — no login.

## 1. Create the instance

- Lighthouse console → create instance: Ubuntu 24.04, 2 GB RAM is plenty.
- Open firewall port **8080** (or 80/443 if you put Caddy/nginx in front).

## 2. Install Node 22 and the app

```bash
# on the Lighthouse instance
curl -fsSL https://deb.nodesource.com/setup_22.x | sudo bash -
sudo apt install -y nodejs

git clone https://github.com/kinchung99/U-Lift.git
cd U-Lift/prototype
npm ci          # only express + ws; node:sqlite is built in, no native deps
```

## 3. Configure (never commit keys)

```bash
cp .env.example .env
nano .env
```

```ini
PORT=8080
ULIFT_DEVICE_KEY=<generate-a-long-random-key>   # e.g. openssl rand -hex 24
DB_FILE=./ulift.db
SEED_ON_START=true
```

`.env` is gitignored. The same `ULIFT_DEVICE_KEY` value goes into the Pi 5 and
ESP32-S3 firmware configs (sent as the `X-Device-Key` header) — nowhere else.

## 4. Run it (systemd)

```ini
# /etc/systemd/system/ulift.service
[Unit]
Description=U-Lift prototype
After=network.target

[Service]
WorkingDirectory=/root/U-Lift/prototype
EnvironmentFile=/root/U-Lift/prototype/.env
ExecStart=/usr/bin/node server/index.js
Restart=always

[Install]
WantedBy=multi-user.target
```

```bash
sudo systemctl enable --now ulift
sudo systemctl status ulift
```

## 5. Smoke it before telling anyone

```bash
# from your laptop — contract checker must report 0 failed
python3 edge/contract_check.py --url http://<PUBLIC_IP>:8080 --key <ULIFT_DEVICE_KEY> --offline-check --p0-test

# optional: point the fake box at the cloud URL for a full end-to-end run
python3 edge/fake_box.py --url http://<PUBLIC_IP>:8080 --key <ULIFT_DEVICE_KEY> --seconds 60
```

## 6. What each person opens

| Who | URL | Notes |
|---|---|---|
| Judges | `http://<PUBLIC_IP>:8080/` | Live dashboard (digital twin, sensors, Pi nodes, AI copilot); no login; test in a private window |
| How it works | `http://<PUBLIC_IP>:8080/about/` | Pitch overview, 6-step demo story, diagrams |
| JMB demo | `http://<PUBLIC_IP>:8080/manager/` | |
| Technician demo | `http://<PUBLIC_IP>:8080/tech/` | |
| Resident demo | `http://<PUBLIC_IP>:8080/resident/` | |
| Lift Passport QR | `http://<PUBLIC_IP>:8080/p/LB-0212` | public, no login, EN/BM/中文 |
| Hardware Studio | `http://<PUBLIC_IP>:8080/simulator/` | play the Pi on any lift; simulated input, real backend |
| Hardware (Pi 5, ESP32-S3) | base URL `http://<PUBLIC_IP>:8080` + `X-Device-Key: <ULIFT_DEVICE_KEY>` | see `prototype/server/hardware-notes.md` for the 4 endpoints |

Notes:
- SQLite lives at `prototype/ulift.db` on the instance; `POST /api/demo/reset` re-seeds.
- HTTPS (recommended for the QR links): put Caddy in front (`caddy reverse-proxy --from your.domain.com --to :8080`)
  — WebSocket `/ws` upgrades through it automatically.
- The seed marks all historical data SIMULATED; live rides from the real box arrive as REAL.
