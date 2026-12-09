#!/bin/sh
# Opens the page set by kiosk_url in edge/config.toml full screen. The default is the box's own
# page; the website's lift-performance kiosk is http://<server>:8080/kiosk/. setup_pi.sh starts this
# script when the desktop starts. It waits until the page answers, however long that takes, so a laptop
# that starts after the Pi doesn't leave an error page on the screen.
DIR=$(cd "$(dirname "$0")" && pwd)
URL=$(python3 - "$DIR/config.toml" <<'PY'
import sys, tomllib
try:
    with open(sys.argv[1], "rb") as f:
        print(tomllib.load(f).get("kiosk_url", "http://127.0.0.1:8081/"))
except (OSError, tomllib.TOMLDecodeError):
    print("http://127.0.0.1:8081/")
PY
)
until curl -s -o /dev/null --max-time 3 "$URL"; do
  sleep 3
done
# After a power cut Chromium offers to restore the last pages. Mark the last exit as clean so it doesn't.
PREFS="$HOME/.config/chromium/Default/Preferences"
[ -f "$PREFS" ] && sed -i 's/"exited_cleanly":false/"exited_cleanly":true/; s/"exit_type":"[A-Za-z]*"/"exit_type":"Normal"/' "$PREFS"
B=$(command -v chromium || command -v chromium-browser)
exec "$B" --kiosk --noerrdialogs --disable-infobars --no-first-run --password-store=basic --check-for-update-interval=31536000 --ozone-platform=wayland "$URL"
