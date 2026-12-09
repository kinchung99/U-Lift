# Hardware: the U-Lift Box

The U-Lift Box is a **Raspberry Pi with three cheap sensors** that sits on the lift car's roof. It feels every ride, works out the lift's "fingerprint" itself, and sends a small summary over U Mobile 5G.

[← Back to README](../README.md) · How the box plugs into the AI and website: [hardware-integration.md](hardware-integration.md)

<img src="../assets/ulift-box.svg" alt="Inside the U-Lift Box" width="100%">

---

## 1. What each part does

| Part | What it senses | What it tells us |
|---|---|---|
| **Raspberry Pi** | Nothing itself; it is the brain | Reads the sensors 50 times a second, builds the ride fingerprint, runs the entrapment check (even with no signal) and sends summaries |
| **MPU-6050** motion sensor | Shake, jerks, bumps | Rough starts (brake), hard stops, door jolts, rail shake |
| **BMP390** barometer | Air pressure, which gives height | Which floor, speed, and a stop *between* floors (entrapment) |
| **USB microphone** | Sound | Door squeal and scraping. Only loudness numbers leave the box, never recordings. |
| **5G link** | — | Sends ride summaries and emergency alerts |
| **LED + TEST button** | — | Shows status, and injects a fault for the live demo |
| **UPS HAT + 18650 cells** (pilot) | Mains power on/off | Keeps working in a power cut, which is when people get trapped. "Power lost mid-ride" is itself an alarm. |

## 2. Shopping list

| ✓ | Part | Demo | Pilot | Notes |
|---|---|:-:|:-:|---|
| ☐ | Raspberry Pi 4 or 5 | ● | | Any RAM size. Pilot: **Pi Zero 2 W** (smaller, cheaper). |
| ☐ | microSD card, 32 GB | ● | ● | Raspberry Pi OS (64-bit) |
| ☐ | Official USB-C power supply | ● | ● | Pi 4: 15 W · Pi 5: 27 W |
| ☐ | MPU-6050 board (often sold as "GY-521") | ● | ● | Pilot can move to a newer IMU (e.g. ICM-42688-P); the MPU-6050 is old but easy to buy. |
| ☐ | BMP390 board (BMP280 is fine for the demo) | ● | ● | BMP390 is more precise for floor height |
| ☐ | USB microphone (mini plug-in type) | ● | ● | |
| ☐ | 1 LED + 330 Ω resistor | ● | ● | Pilot: an RGB LED for green / amber / red |
| ☐ | 1 push button | ● | ● | |
| ☐ | Breadboard + female-to-female jumper wires | ● | | Pilot: solder onto a proto HAT |
| ☐ | A U Mobile 5G phone (hotspot) | ● | | Stands in for the modem |
| ☐ | 5G HAT, or a RedCap USB modem (e.g. Quectel RG255C on a USB adapter) + U Mobile SIM | | ● | Check RedCap support with U Mobile first |
| ☐ | UPS HAT + two 18650 cells | | ● | Measure how long it runs |
| ☐ | IP54 box with a breather vent, strong magnets, steel safety tether | | ● | No drilling into the lift |
| ☐ | Heatsink or small fan | ● | ● | The car roof gets hot. A Pi 5 needs its active cooler. |

## 3. Wiring (demo)

Both sensors share the Pi's **I²C bus**, so the sensors need just four wires.

<img src="../assets/wiring.svg" alt="Wiring diagram: Raspberry Pi to MPU-6050, BMP390, LED and button" width="100%">

| Pi pin | Pi name | Goes to |
|---|---|---|
| 1 | 3V3 | VCC on **both** sensors |
| 6 | GND | GND on **both** sensors |
| 5 | GPIO3 (SCL) | SCL on both sensors (on BMP390 boards, also labelled **SCK**) |
| 3 | GPIO2 (SDA) | SDA on both sensors (on BMP390 boards, also labelled **SDI**) |
| 11 | GPIO17 | 330 Ω resistor → LED long leg; LED short leg → **pin 9** (GND) |
| 13 | GPIO27 | Button → **pin 14** (GND). Uses the Pi's built-in pull-up, so no resistor is needed. |
| USB | — | Microphone (and the 5G modem in the pilot) |

**Tips**

- Use **3.3 V**, never 5 V, on the sensor VCC.
- Pin 1 is the square pad at the corner of the header, nearest the SD card end.
- Do not connect anything to the lift's own wiring. Ever.

## 4. Set up the Pi (about 20 minutes)

```bash
# 1. Flash "Raspberry Pi OS (64-bit)" with Raspberry Pi Imager.
#    In Imager settings: set Wi-Fi to your 5G phone's hotspot and turn on SSH.

# 2. Turn on I²C
sudo raspi-config          # Interface Options → I2C → Enable, then reboot

# 3. Check that both sensors are found
sudo apt update && sudo apt install -y i2c-tools python3-venv libportaudio2
i2cdetect -y 1             # expect 68 (motion) and 76 or 77 (barometer)

# 4. Install the Python libraries
python3 -m venv --system-site-packages ~/ulift     # keeps the Pi's gpiozero
source ~/ulift/bin/activate
pip install adafruit-blinka adafruit-circuitpython-mpu6050 \
            adafruit-circuitpython-bmp3xx numpy sounddevice paho-mqtt
# BMP280 instead of BMP390?  pip install adafruit-circuitpython-bmp280
```

If `board.I2C()` gives an error, follow Adafruit's Blinka guide (*CircuitPython libraries on Raspberry Pi*).

**Quick sensor test**

```python
import board, adafruit_mpu6050, adafruit_bmp3xx

i2c = board.I2C()                        # SCL = GPIO3, SDA = GPIO2
mpu = adafruit_mpu6050.MPU6050(i2c)      # address 0x68
bmp = adafruit_bmp3xx.BMP3XX_I2C(i2c)    # 0x77; add address=0x76 if i2cdetect showed 76
bmp.pressure_oversampling = 8            # smoother height readings

print("acceleration (m/s²):", mpu.acceleration)
print("pressure (hPa):", bmp.pressure)
```

**Desk test (no lift needed):** walk up one flight of stairs holding the box. Pressure drops by about **0.36 hPa per floor** (roughly 0.12 hPa per metre). Tap the box to fake door jolts.

## 5. What the Pi software does

This is the full design. A first working version is in [`edge/`](../edge/README.md), written with Claude (not CodeBuddy). What it does and doesn't do yet: [hardware-integration.md §8](hardware-integration.md#8-for-khaled-the-pi-5-box).

```text
every 20 ms (50 times a second):
    read motion (x, y, z) and pressure; keep the last 60 s in memory

    pressure starts changing steadily   → a ride has started
    pressure steady again               → the ride has ended:
        work out: from floor → to floor, trip time, top speed,
                  start jerk, stop jolt, shake, door open/close time and jolts,
                  door sound level
        save the summary in SQLite, then send it over 5G
        (no signal? keep it and send it later)

    entrapment check (runs on the Pi, works with no signal):
        car stopped between two floors, and no door movement for 60 s,
        or mains power lost during a ride
        → LED fast blink + send a P0 alert first

    TEST button: short press = fake a door fault · hold 3 s = fake an entrapment
LED: slow blink = OK and online · double blink = offline, saving rides · fast blink = alert
```

**One ride summary (about 1 KB, sent over 5G)**

```json
{
  "lift_id": "SAMPLE-B-L2",
  "source": "box",
  "time": "2026-12-08T08:14:03+08:00",
  "from_floor": 0,
  "to_floor": 12,
  "trip_s": 31.4,
  "top_speed_mps": 1.02,
  "start_jerk": 0.84,
  "stop_jolt": 0.61,
  "shake_rms": 0.031,
  "door_open_s": 3.1,
  "door_close_s": 3.4,
  "door_jolt": 0.42,
  "door_sound_db": 4.2,
  "busy": true,
  "box": { "power": "mains", "battery_pct": 100, "temp_c": 41, "fw": "0.3.0" }
}
```

Riders' phones send the same fields with `"source": "rider"` (a phone has no door sound or power data). Field details: [app-and-dashboard.md](app-and-dashboard.md#4-data-model).

## 6. Connecting to 5G

| | How | Why |
|---|---|---|
| **Demo** | The Pi joins a **U Mobile 5G phone's hotspot** over Wi-Fi | Works today, costs nothing extra |
| **Pilot** | A **5G HAT** or **RedCap USB modem** with a U Mobile SIM inside the box | No phone to charge. RedCap is "lighter" 5G made for IoT: cheaper and lower power, but still on the 5G network, so priority slices still work. |
| **Later** | The Pi becomes the building's **IoT gateway** | It can also collect readings from small sensors in pump rooms or the lift motor room and send them over the same 5G link |

**Check on site:** test the 5G signal *on the car roof* along the whole shaft before installing.

## 7. Where it goes and how it is installed

<img src="../assets/placement.svg" alt="Box on the car roof near the door motor" width="90%">

1. The **building's registered lift contractor** fits the box. Residents and our team never go on the car roof.
2. Place it **near the door motor**, so it hears and feels the doors best.
3. Fix it with **magnets plus a steel tether**. Keep it away from ropes, pulleys and the car-top inspection station.
4. Power it from the car-top **service power point**, if there is one, through the official supply. Never wire into the lift controller.
5. The installer scans the **Lift Passport** QR to link the box to the lift.
6. The box learns the lift's normal over the next **1–2 weeks**.

## 8. Safety and privacy

- **It only listens.** No connection to the lift controller, safety circuit or alarm. The lift works exactly as before if the box fails.
- **It is not a certified safety device.** It helps people decide; it does not stop or start the lift.
- **No camera, no recordings.** The microphone signal is turned into loudness numbers on the Pi, then thrown away.
- **Rider mode is opt-in** (PDPA consent). Phones send motion summaries only during rides, and no location outside the lift.

## 9. No Pi? Use a phone

An old Android phone with a barometer, in a box with a power bank, can run the same logic. The Pi box is the main build, because it is cheaper per lift, always on, and can carry a battery and a 5G modem.

## 10. Brief for the hardware poster / thumbnail

Show: the box opened up (Pi, two sensors, mic, modem, battery), where it sits on the car roof, and the flow **Sense »» Send »» Think »» Act**. Use the dark "ULTRA" theme and the recipe in [DESIGN.md §7](../DESIGN.md#7-posters-and-thumbnails-hardware--iot-visuals). Photograph the real build if you can.
