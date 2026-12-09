#!/bin/sh
# Opens the page set by kiosk_url in edge/config.toml full screen. The default is the box's own
# page; the website's lift-performance kiosk is http://<server>:8080/kiosk/. setup_pi.sh starts this
# script when the desktop starts. It waits until the page answers, however long that takes, so a laptop
# that starts after the Pi doesn't leave an error page on the screen.
#
# If Chromium closes or crashes, the loop restarts it. The screen never blanks
# (DPMS off + screensaver disabled). Pinch zoom and overscroll navigation are
# disabled so touch gestures don't leave the kiosk page.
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

# Keep the screen on: disable DPMS (display power-off) and the screensaver.
xset -dpms 2>/dev/null
xset s off 2>/dev/null
# Under Wayland (labwc) xset may not work; wlr-randr or the compositor config
# handles DPMS there. This is a no-op if xset isn't available.

until curl -s -o /dev/null --max-time 3 "$URL"; do
  sleep 3
done

B=$(command -v chromium || command -v chromium-browser)

# Restart Chromium if it exits (crash, accidental close, OOM kill).
while true; do
  # After a power cut Chromium offers to restore the last pages. Mark the last
  # exit as clean so it doesn't.
  PREFS="$HOME/.config/chromium/Default/Preferences"
  [ -f "$PREFS" ] && sed -i 's/"exited_cleanly":false/"exited_cleanly":true/; s/"exit_type":"[A-Za-z]*"/"exit_type":"Normal"/' "$PREFS"
  "$B" --kiosk --noerrdialogs --disable-infobars --no-first-run \
       --password-store=basic --check-for-update-interval=31536000 \
       --ozone-platform=wayland \
       --disable-pinch --overscroll-history-navigation=0 \
       "$URL"
  echo "[screen_kiosk] Chromium exited (code $?), restarting in 3 s…"
  sleep 3
done
