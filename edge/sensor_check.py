#!/usr/bin/env python3
"""First check of the real U-Lift Box on the Pi: the I2C bus, both sensors, the LED and the TEST button.

  ~/ulift/bin/python edge/sensor_check.py             # after bash edge/setup_pi.sh and a reboot
  ~/ulift/bin/python edge/sensor_check.py --no-gpio   # sensors only

Every line says PASS or FAIL, and each FAIL says what to try. It only reads the sensors and blinks the LED.
It reads edge/config.toml (barometer type and address, LED and button pins) if it exists.
"""
import argparse, os, statistics, sys, time, tomllib

HPA_PER_M = 0.12
results = []


def report(ok, name, detail="", fix=""):
    results.append(ok)
    print(f"{'PASS' if ok else 'FAIL'}  {name}" + (f": {detail}" if detail else ""), flush=True)
    if not ok and fix:
        print(f"      -> {fix}", flush=True)


def load_config():
    cfg = {"barometer": "bmp3xx", "barometer_address": 0x77, "led_pin": 17, "button_pin": 27}
    path = os.path.join(os.path.dirname(os.path.abspath(__file__)), "config.toml")
    if os.path.exists(path):
        with open(path, "rb") as f:
            cfg.update({k: v for k, v in tomllib.load(f).items() if k in cfg})
    return cfg


def read_for(seconds, fn, hz=50):
    out, t_end = [], time.monotonic() + seconds
    while time.monotonic() < t_end:
        out.append(fn())
        time.sleep(1 / hz)
    return out


def finish():
    fails = results.count(False)
    print(f"\nsensor check: {results.count(True)} passed, {fails} failed")
    if not fails:
        print("Next: point edge/config.toml at the server, then run  ~/ulift/bin/python edge/ulift_box.py --source i2c")
    return 1 if fails else 0


def main():
    ap = argparse.ArgumentParser(description="Check the U-Lift Box hardware on the Pi")
    ap.add_argument("--no-gpio", action="store_true", help="skip the LED and button checks")
    ap.add_argument("--seconds", type=float, default=3, help="how long to read each sensor (keep the box still)")
    a = ap.parse_args()
    cfg = load_config()
    print("U-Lift Box sensor check. Keep the box still on a table.\n", flush=True)

    if not os.path.exists("/dev/i2c-1"):
        report(False, "I2C bus /dev/i2c-1", "not found",
               "turn I2C on with  sudo raspi-config nonint do_i2c 0  and reboot (setup_pi.sh does this)")
        return finish()
    report(True, "I2C bus /dev/i2c-1")
    try:
        import board
        i2c = board.I2C()
        while not i2c.try_lock():
            time.sleep(0.01)
        try:
            found = set(i2c.scan())
        finally:
            i2c.unlock()
    except Exception as e:                                   # noqa: BLE001 - show any driver problem plainly
        report(False, "Blinka I2C driver", str(e), "run this with ~/ulift/bin/python, or run bash edge/setup_pi.sh again")
        return finish()
    seen = ", ".join(hex(x) for x in sorted(found)) or "nothing"
    report(True, "I2C scan", f"devices at {seen}")

    # Motion sensor
    if 0x68 in found:
        try:
            import adafruit_mpu6050
            mpu = adafruit_mpu6050.MPU6050(i2c)
            acc = read_for(a.seconds, lambda: mpu.acceleration)
            mags = [(x * x + y * y + z * z) ** 0.5 for x, y, z in acc]
            g, noise = statistics.mean(mags), statistics.pstdev(mags)
            report(8.8 < g < 10.8, "MPU-6050 reading", f"|a| = {g:.2f} m/s² (expect about 9.81), noise {noise:.3f} m/s²",
                   "a value far from 9.8 means a faulty board or a different chip")
        except Exception as e:                               # noqa: BLE001
            report(False, "MPU-6050 reading", str(e), "check the wiring, then run the check again")
    else:
        report(False, "MPU-6050 at 0x68", f"not found (I2C devices: {seen})",
               "check SDA to pin 3, SCL to pin 5, VCC to 3.3 V (pin 1), GND; AD0 must be low or unconnected")

    # Barometer
    addr, other = cfg["barometer_address"], 0x76 if cfg["barometer_address"] == 0x77 else 0x77
    if addr not in found:
        if other in found:
            report(False, f"barometer at {hex(addr)}", f"it answers at {hex(other)}",
                   f"set barometer_address = {hex(other)} in edge/config.toml")
        else:
            report(False, f"barometer at {hex(addr)}", f"not found (I2C devices: {seen})",
                   "check its wiring like the MPU-6050 (it shares pins 3 and 5)")
    else:
        try:
            if cfg["barometer"] == "bmp280":
                import adafruit_bmp280
                bmp = adafruit_bmp280.Adafruit_BMP280_I2C(i2c, address=addr)
            else:
                import adafruit_bmp3xx
                bmp = adafruit_bmp3xx.BMP3XX_I2C(i2c, address=addr)
                bmp.pressure_oversampling = 8
            ps = read_for(a.seconds, lambda: bmp.pressure, hz=10)
            p, noise = statistics.mean(ps), statistics.pstdev(ps)
            report(850 < p < 1100, f"barometer ({cfg['barometer']}) reading",
                   f"{p:.2f} hPa, noise {noise:.3f} hPa (about {noise / HPA_PER_M * 100:.0f} cm of height)",
                   "a value outside 850-1100 hPa: set barometer = \"bmp280\" or \"bmp3xx\" to match the chip")
            report(noise / HPA_PER_M < 0.5, "barometer steady enough for rides", f"noise about {noise / HPA_PER_M * 100:.0f} cm",
                   "keep the box out of air flow (fans, vents, open windows) and away from the Pi's cooler")
        except Exception as e:                               # noqa: BLE001
            report(False, "barometer reading", str(e), "check barometer = \"bmp3xx\" or \"bmp280\" in edge/config.toml")

    # LED and TEST button
    if not a.no_gpio:
        try:
            from gpiozero import LED, Button
            led = LED(cfg["led_pin"])
            led.blink(0.3, 0.3, n=3, background=False)
            if sys.stdin.isatty():
                ok = input(f"Did the LED on GPIO{cfg['led_pin']} blink 3 times? [y/n] ").strip().lower().startswith("y")
                report(ok, f"LED on GPIO{cfg['led_pin']}", "", "check the LED's direction and its 330 ohm resistor")
            btn = Button(cfg["button_pin"])
            print(f"Press the TEST button (GPIO{cfg['button_pin']}) within 10 s...", flush=True)
            report(btn.wait_for_press(timeout=10), f"TEST button on GPIO{cfg['button_pin']}", "",
                   "check the button goes from the pin to GND")
        except Exception as e:                               # noqa: BLE001
            report(False, "LED and button", str(e), "run with --no-gpio to skip, and check gpiozero is installed")
    return finish()


if __name__ == "__main__":
    sys.exit(main())
