#!/bin/bash
# Deploy the latest GitHub code to the Pi's running copy.
#
# The Pi keeps two folders:
#   ~/U-Lift-git   the git clone (the source of truth, pulled from GitHub)
#   ~/U-Lift-new   the running copy the services run from
#
# IMPORTANT: edge/config.toml is git-ignored — it holds this Pi's own settings
# (server_url, kiosk_url, lift_id, box_id). Never delete it here, or the kiosk
# falls back to the box's small page on :8081 instead of the website kiosk.
set -e

BRANCH=hardware/pi5-esp32-integration
GIT_DIR=${GIT_DIR:-$HOME/U-Lift-git}
RUN_DIR=${RUN_DIR:-$HOME/U-Lift-new}

echo "=== 1/4 pulling $BRANCH ==="
cd "$GIT_DIR"
git pull --ff-only origin "$BRANCH"
git log --oneline -1

echo
echo "=== 2/4 copying code (keeping config.toml) ==="
rsync -a --delete \
  --exclude='node_modules' --exclude='.git' --exclude='*.db' \
  --exclude='config.toml' \
  "$GIT_DIR/" "$RUN_DIR/"

echo
echo "=== 3/4 npm ci ==="
cd "$RUN_DIR/prototype"
npm ci --omit=dev 2>&1 | tail -2

echo
echo "=== 4/4 restart + verify ==="
sudo systemctl restart ulift-server
sleep 4
echo "server:       $(curl -s http://localhost:8080/api/version)"
echo "ulift-server: $(systemctl is-active ulift-server)"
echo "ulift-box:    $(systemctl is-active ulift-box)"
echo "kiosk url:    $(ps aux | grep '[c]hromium' | head -1 | grep -o 'http[^ ]*' || echo 'chromium not running')"
echo
echo "=== files in sync? ==="
for f in prototype/public/kiosk/kiosk.js prototype/public/kiosk/index.html \
         prototype/public/tech/tech.js prototype/server/index.js prototype/server/ai.js; do
  A=$(md5sum "$RUN_DIR/$f" | cut -d' ' -f1)
  B=$(md5sum "$GIT_DIR/$f" | cut -d' ' -f1)
  [ "$A" = "$B" ] && echo "MATCH    $f" || echo "DIFFERS  $f"
done
echo
echo "=== config.toml survived? ==="
grep -E '^(server_url|kiosk_url)' "$RUN_DIR/edge/config.toml"
