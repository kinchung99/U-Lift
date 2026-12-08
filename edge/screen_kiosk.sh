#!/bin/sh
# Opens the U-Lift Box status page full screen. setup_pi.sh starts it when the desktop starts.
sleep 10                                     # give the box program time to start its page
B=$(command -v chromium || command -v chromium-browser)
exec "$B" --kiosk --noerrdialogs --disable-infobars --password-store=basic http://127.0.0.1:8081/
