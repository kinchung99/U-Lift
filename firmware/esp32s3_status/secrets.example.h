// Copy this file to secrets.h (same folder) and fill it in. secrets.h is git-ignored: never commit it.
#define WIFI1_SSID "your-phone-hotspot"           // ESP32-S3 Wi-Fi is 2.4 GHz only: turn the hotspot's 2.4 GHz on
#define WIFI1_PASS "hotspot-password"
#define WIFI2_SSID ""                             // optional second network, e.g. venue Wi-Fi
#define WIFI2_PASS ""
#define API_BASE   "http://192.168.43.10:8080"    // the laptop or Lighthouse running prototype/ (port 8080)
#define LIFT_ID    "SAMPLE-B-L2"
#define DEVICE_KEY ""                             // the server's ULIFT_DEVICE_KEY: the server asks for it on reads too
