// U-Lift status light for an ESP32-S3.
// Shows one lift's status from the U-Lift API (GET /api/lifts/<id>) and buzzes on a P0 alert.
// It only reads the API. It never connects to the lift.
//
// Arduino IDE: board package "esp32" by Espressif (3.x), board "ESP32S3 Dev Module" (or your board),
// library "ArduinoJson" by Benoit Blanchon (7.x). Full steps: firmware/README.md

#include <WiFi.h>
#include <WiFiMulti.h>
#include <HTTPClient.h>
#include <WiFiClientSecure.h>
#include <ArduinoJson.h>

// Wi-Fi, server address, lift id and device key live in secrets.h, which git ignores.
#if __has_include("secrets.h")
#include "secrets.h"
#else
#error "Copy secrets.example.h to secrets.h in this folder and fill it in."
#endif

// ---------------------------------------------------------------- edit these
const uint32_t POLL_MS = 2000;                    // how often to ask; measure the alert delay, don't assume it

// Outputs. All off by default, so the sketch is safe on any ESP32-S3, watches included:
// the status then shows in Serial Monitor only. Turn on only what your board really has.
const bool USE_RGB_BUILTIN = false;               // true on a dev board with one RGB LED (DevKitC-1: GPIO48)
#ifdef RGB_BUILTIN
const int RGB_PIN = USE_RGB_BUILTIN ? RGB_BUILTIN : -1;
#else
const int RGB_PIN = -1;
#endif
const int RED_PIN = -1, AMBER_PIN = -1, GREEN_PIN = -1;   // three plain LEDs, each with a 330 ohm resistor
const int BUZZER_PIN = -1;                        // active buzzer, or a vibration motor through a transistor
const int SILENCE_PIN = 0;                        // BOOT button: press to silence the buzzer for this alert
// ----------------------------------------------------------------------------

#if ESP_ARDUINO_VERSION_MAJOR >= 3
#define RGB_WRITE rgbLedWrite
#else
#define RGB_WRITE neopixelWrite
#endif

enum Look { L_NODATA, L_GOOD, L_WATCH, L_ACT, L_P0, L_SENSOR_OFF, L_OUT };
const char* LOOK_NAME[] = {"no data", "good", "watch", "act now", "P0 ALERT", "sensor offline", "out of service"};

WiFiMulti wifi;
Look look = L_NODATA;
bool silenced = false;
uint32_t lastPoll = 0;

void show(uint8_t r, uint8_t g, uint8_t b) {
  if (RGB_PIN >= 0) RGB_WRITE(RGB_PIN, r, g, b);
  if (RED_PIN >= 0) digitalWrite(RED_PIN, (r > 0 && g == 0) ? HIGH : LOW);
  if (AMBER_PIN >= 0) digitalWrite(AMBER_PIN, (r > 0 && g > 0 && b == 0) ? HIGH : LOW);
  if (GREEN_PIN >= 0) digitalWrite(GREEN_PIN, (r == 0 && g > 0 && b == 0) ? HIGH : LOW);
}

Look lookFor(const char* status, bool openP0) {
  if (openP0) return L_P0;
  String s(status);
  if (s == "good") return L_GOOD;
  if (s == "watch") return L_WATCH;
  if (s == "act_now" || s == "p0") return L_ACT;
  if (s == "sensor_offline") return L_SENSOR_OFF;
  if (s == "out_of_service") return L_OUT;
  return L_NODATA;
}

bool fetchStatus() {
  String url = String(API_BASE) + "/api/lifts/" + LIFT_ID;
  WiFiClient plain;
  WiFiClientSecure tls;
  HTTPClient http;
  if (url.startsWith("https://")) {
    tls.setInsecure();                            // demo only: no certificate check
    http.begin(tls, url);
  } else {
    http.begin(plain, url);
  }
  http.setTimeout(4000);
  if (strlen(DEVICE_KEY)) http.addHeader("X-Device-Key", DEVICE_KEY);
  int code = http.GET();
  if (code != 200) {
    Serial.printf("GET %s -> %d\n", url.c_str(), code);
    http.end();
    return false;
  }
  String body = http.getString();
  http.end();
  JsonDocument doc;
  if (deserializeJson(doc, body)) {
    Serial.println("reply was not JSON");
    return false;
  }
  Look next = lookFor(doc["status"] | "unknown", doc["open_p0"] | false);
  if (next != look) {
    Serial.printf("lift %s: %s (grade %s)\n", LIFT_ID, LOOK_NAME[next], (const char*)(doc["grade"] | "-"));
    if (next != L_P0) silenced = false;           // a new alert will sound again
    look = next;
  }
  return true;
}

void setup() {
  Serial.begin(115200);
  if (RED_PIN >= 0) pinMode(RED_PIN, OUTPUT);
  if (AMBER_PIN >= 0) pinMode(AMBER_PIN, OUTPUT);
  if (GREEN_PIN >= 0) pinMode(GREEN_PIN, OUTPUT);
  if (BUZZER_PIN >= 0) pinMode(BUZZER_PIN, OUTPUT);
  pinMode(SILENCE_PIN, INPUT_PULLUP);
  WiFi.mode(WIFI_STA);
  wifi.addAP(WIFI1_SSID, WIFI1_PASS);
  if (strlen(WIFI2_SSID)) wifi.addAP(WIFI2_SSID, WIFI2_PASS);
  Serial.println("U-Lift status light starting");
}

void loop() {
  uint32_t now = millis();
  static bool online = false;
  bool up = (wifi.run() == WL_CONNECTED);
  if (up != online) {
    online = up;
    if (up) Serial.printf("Wi-Fi connected to %s, IP %s\n", WiFi.SSID().c_str(), WiFi.localIP().toString().c_str());
    else Serial.println("Wi-Fi lost");
  }
  if (!up) {
    look = L_NODATA;
  } else if (now - lastPoll >= POLL_MS) {
    lastPoll = now;
    if (!fetchStatus()) look = L_NODATA;
  }
  if (digitalRead(SILENCE_PIN) == LOW && look == L_P0) silenced = true;

  bool fast = (now / 100) % 2, slow = (now / 1000) % 2;
  switch (look) {
    case L_GOOD:       show(0, 40, 0); break;                       // steady green
    case L_WATCH:      show(60, 25, 0); break;                      // steady amber
    case L_ACT:        show(70, 0, 0); break;                       // steady red
    case L_P0:         show(fast ? 90 : 0, 0, 0); break;            // fast red blink
    case L_SENSOR_OFF: show(0, 0, slow ? 60 : 0); break;            // slow blue blink
    case L_OUT:        show(25, 25, 25); break;                     // dim white
    default:           show(slow ? 8 : 0, slow ? 8 : 0, slow ? 8 : 0);   // faint white blink: no data
  }
  if (BUZZER_PIN >= 0) {
    bool beep = (look == L_P0) && !silenced && (now % 1000) < 200;
    digitalWrite(BUZZER_PIN, beep ? HIGH : LOW);
  }
  delay(20);
}
