#!/usr/bin/env bash
# One-time setup of the U-Lift Box on a Raspberry Pi 5 (Raspberry Pi OS 64-bit, Bookworm or newer).
# From the repo folder on the Pi:   bash edge/setup_pi.sh
# Without a keyboard (over ssh, or run by an AI agent):   ULIFT_ASSUME_YES=1 bash edge/setup_pi.sh
#   answers yes to every question and never asks for the key (put it in /etc/ulift.env first).
# Safe to run again: it keeps your settings and asks before anything you might not want.
set -euo pipefail

REPO="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
ME="$(id -un)"
VENV="$HOME/ulift"
say() { printf '\n== %s\n' "$*"; }
ask() {
  local a
  if [[ "${ULIFT_ASSUME_YES:-}" == 1 ]]; then echo "$1 [y/N] y  (ULIFT_ASSUME_YES=1)"; return 0; fi
  read -r -p "$1 [y/N] " a; [[ "$a" =~ ^[Yy] ]]
}

if [[ $EUID -eq 0 ]]; then
  echo "Run this as your normal user, not with sudo. It asks for sudo itself when it needs it."; exit 1
fi
if ! grep -qi "raspberry pi" /proc/device-tree/model 2>/dev/null; then
  echo "This does not look like a Raspberry Pi."; ask "Continue anyway?" || exit 1
fi

say "1/6 System packages: Python venv, I2C tools, gpiozero"
sudo apt-get update
sudo apt-get install -y python3-venv python3-pip i2c-tools python3-gpiozero python3-lgpio

say "2/6 Turn I2C on, and put $ME in the i2c and gpio groups"
sudo raspi-config nonint do_i2c 0
sudo usermod -aG i2c,gpio "$ME"

say "3/6 Python environment in $VENV (it also sees the system's gpiozero)"
[[ -d "$VENV" ]] || python3 -m venv --system-site-packages "$VENV"
"$VENV/bin/pip" install --upgrade pip
"$VENV/bin/pip" install -r "$REPO/edge/requirements.txt"

say "4/6 Settings in edge/config.toml"
if [[ -f "$REPO/edge/config.toml" ]]; then
  echo "Kept your edge/config.toml."
else
  cp "$REPO/edge/config.example.toml" "$REPO/edge/config.toml"
  echo "Made edge/config.toml from the example. Set api_base in it to the server's address"
  echo "(and for the kiosk demo: source = \"replay\" and kiosk_url, as edge/README.md shows)."
fi

say "5/6 Device key in /etc/ulift.env (only root can read it; never in git)"
if sudo test -f /etc/ulift.env; then
  echo "Kept /etc/ulift.env."
elif [[ "${ULIFT_ASSUME_YES:-}" == 1 ]]; then
  echo "No /etc/ulift.env yet. Add one line, ULIFT_DEVICE_KEY=<the server's key>, with: sudo nano /etc/ulift.env"
else
  read -r -s -p "Paste the server's ULIFT_DEVICE_KEY (or press Enter to add it later): " KEY; echo
  printf 'ULIFT_DEVICE_KEY=%s\n' "$KEY" | sudo tee /etc/ulift.env >/dev/null
  sudo chmod 600 /etc/ulift.env
fi

say "6/6 Service ulift-box: runs the box in the background (source and lift from edge/config.toml)"
sudo tee /etc/systemd/system/ulift-box.service >/dev/null <<UNIT
[Unit]
Description=U-Lift Box: rides, P0 alerts, heartbeat and status screen
After=network-online.target
Wants=network-online.target

[Service]
User=$ME
WorkingDirectory=$REPO
EnvironmentFile=-/etc/ulift.env
ExecStart=$VENV/bin/python edge/ulift_box.py
Restart=always
RestartSec=3

[Install]
WantedBy=multi-user.target
UNIT
sudo systemctl daemon-reload
if ask "Start the box at every boot? (Say no until sensor_check.py passes; you can run this script again)"; then
  sudo systemctl enable ulift-box
  echo "Enabled. It starts after the reboot. Logs: journalctl -u ulift-box -f"
fi

if ask "Open a page full screen when the Pi starts? (kiosk_url in edge/config.toml; desktop auto-login, no blanking)"; then
  chmod +x "$REPO/edge/screen_kiosk.sh"
  # XDG autostart (.desktop) for full desktop environments (XFCE, GNOME, etc.)
  mkdir -p "$HOME/.config/autostart"
  printf '[Desktop Entry]\nType=Application\nName=U-Lift Box screen\nExec="%s"\n' "$REPO/edge/screen_kiosk.sh" \
    > "$HOME/.config/autostart/ulift-screen.desktop"
  # labwc (Raspberry Pi OS's default Wayland compositor) does not read
  # ~/.config/autostart/*.desktop. It uses ~/.config/labwc/autostart instead.
  # Add the line only once, so re-running this script doesn't duplicate it.
  mkdir -p "$HOME/.config/labwc"
  LABWC_AUTO="$HOME/.config/labwc/autostart"
  touch "$LABWC_AUTO"
  if ! grep -q 'screen_kiosk.sh' "$LABWC_AUTO" 2>/dev/null; then
    printf '# labwc autostart — opens the U-Lift kiosk screen when the desktop starts.\n"%s" &\n' \
      "$REPO/edge/screen_kiosk.sh" >> "$LABWC_AUTO"
  fi
  sudo raspi-config nonint do_boot_behaviour B4
  sudo raspi-config nonint do_blanking 1
fi

say "Optional: Run the U-Lift server on this Pi? (standalone kiosk — works with the laptop off)"
if ask "Install Node.js 22, put the server here, and start it as ulift-server?"; then
  # Install Node.js 22 from the official binary (arm64).
  if ! command -v node >/dev/null 2>&1 || [[ "$(node --version 2>/dev/null | cut -dv -f1 | cut -c2-)" -lt 22 ]]; then
    say "Installing Node.js 22 (official arm64 binary)"
    NODE_VER="v22.12.0"
    curl -fsSL "https://nodejs.org/dist/${NODE_VER}/node-${NODE_VER}-linux-arm64.tar.xz" -o /tmp/node22.tar.xz
    sudo tar -xf /tmp/node22.tar.xz -C /usr/local --strip-components=1
    rm /tmp/node22.tar.xz
    echo "Node.js $(node --version), npm $(npm --version)"
  else
    echo "Node.js $(node --version) already installed."
  fi

  # Install production dependencies.
  say "Installing server dependencies (npm ci --omit=dev)"
  (cd "$REPO/prototype" && npm ci --omit=dev)

  # Create the ulift-server systemd service (starts before ulift-box).
  sudo tee /etc/systemd/system/ulift-server.service >/dev/null <<UNIT
[Unit]
Description=U-Lift Server: API, AI engine, kiosk and WebSocket
After=network-online.target
Wants=network-online.target
Before=ulift-box.service

[Service]
User=$ME
WorkingDirectory=$REPO/prototype
Environment=ULIFT_LIVE_SIM=1
Environment=PORT=8080
EnvironmentFile=-/etc/ulift.env
ExecStart=/usr/local/bin/node --experimental-sqlite server/index.js
Restart=always
RestartSec=3

[Install]
WantedBy=multi-user.target
UNIT

  # Point the box and the kiosk at the local server.
  if [[ -f "$REPO/edge/config.toml" ]]; then
    sed -i 's|^server_url *=.*|server_url = "http://127.0.0.1:8080"|' "$REPO/edge/config.toml"
    sed -i 's|^kiosk_url *=.*|kiosk_url = "http://127.0.0.1:8080/kiosk/?lift=SAMPLE-B-L2\&box=TEST-REPLAY-L1"|' "$REPO/edge/config.toml"
    echo "Updated edge/config.toml: server_url and kiosk_url now point to http://127.0.0.1:8080"
  fi

  sudo systemctl daemon-reload
  if ask "Start ulift-server at every boot?"; then
    sudo systemctl enable ulift-server
    echo "Enabled. It starts before ulift-box. Logs: journalctl -u ulift-server -f"
  fi
  echo "The Pi now runs its own U-Lift server — the kiosk works with the laptop off."
fi

say "Done. Reboot now, so I2C and the new groups take effect:  sudo reboot"
echo "After the reboot:  $VENV/bin/python $REPO/edge/sensor_check.py"
