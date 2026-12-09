# ESP32-S3 status light

`esp32s3_status/esp32s3_status.ino` turns an ESP32-S3 into a small lift-status light for the room or the technician's wrist. It asks the U-Lift API for one lift's status every 2 s:

| Light | Meaning |
|---|---|
| Steady green | ✓ Good |
| Steady amber | ▲ Watch |
| Steady red | ● Act now |
| Fast red blink, buzzer | P0 alert. Press BOOT to silence it |
| Slow blue blink | Sensor offline |
| Dim white | Out of service |
| Faint white blink | No Wi-Fi, or no answer from the server |

It only reads the server and never touches the lift. The server is Chan's app in [`prototype/`](../prototype/); its side of the contract is in [prototype/server/hardware-notes.md](../prototype/server/hardware-notes.md).

## Flash it (about 20 minutes)
1. **Back up the board first,** if it already has firmware you want to keep, such as a watch:
   ```bash
   pip install esptool
   python -m esptool --chip esp32s3 --port COM5 flash_id
   python -m esptool --chip esp32s3 --port COM5 read_flash 0 0x800000 backup.bin
   ```
   - `flash_id` shows the flash size.
   - Use `0x800000` for 8 MB or `0x1000000` for 16 MB.
   - To restore later: `write_flash 0 backup.bin`.
2. **Set up the Arduino IDE.**
   - Install Arduino IDE 2.
   - In Preferences, add the board URL `https://espressif.github.io/arduino-esp32/package_esp32_index.json`.
   - In Boards Manager, install **esp32 by Espressif Systems** (3.x).
   - In Library Manager, install **ArduinoJson** by Benoit Blanchon (7.x).
3. **Fill in `secrets.h`.** In the sketch folder, copy `secrets.example.h` to `secrets.h`; git ignores it, so the key never reaches GitHub. Then fill it in:
   - **Hotspot name and password.** The ESP32-S3 is **2.4 GHz only**, so turn on the hotspot's 2.4 GHz or "maximise compatibility" option.
   - **`API_BASE`:** the laptop or Lighthouse running the server, port 8080, e.g. `http://192.168.43.10:8080`.
   - **`LIFT_ID`:** usually `SAMPLE-B-L2`.
   - **`DEVICE_KEY`:** the server's `ULIFT_DEVICE_KEY`. The server asks for it even for reading a lift's status.
4. **Set the outputs** in the sketch's "edit these" block. They are all off by default, so the sketch is safe on any board:
     - Dev board with one RGB LED (e.g. DevKitC-1): set `USE_RGB_BUILTIN = true`. Nothing to wire.
     - Or set three plain LED pins.
     - For a buzzer, set `BUZZER_PIN`. Drive a vibration motor through a transistor, never straight from a pin.
     - **Watch:** leave them all off (see below).
5. **Upload.** Choose the board (**ESP32S3 Dev Module** if unsure) and its port, then upload. Open Serial Monitor at 115200 to see each status change.

## On a watch-style ESP32-S3
- **Flashing replaces the watch's own firmware.** Do step 1 first and keep `backup.bin` safe. `write_flash 0 backup.bin` puts the watch back exactly as it was.
- **Serial Monitor blank?** Most watches have one USB-C port and no serial chip. Set **Tools → USB CDC On Boot → Enabled** and upload again.
- **Upload can't connect?** Put the watch in download mode as its maker's guide says.
- **Screen and vibration:** leave every output off. The status shows in Serial Monitor (`Wi-Fi connected…`, then `lift SAMPLE-B-L2: good`). The watch's screen and vibration motor need its maker's library and pin map, so that code is added once the exact model is known.
- **For Thursday:** a plain ESP32-S3 dev board shows the colour with no extra code. Use it as the light in the room if the watch screen isn't ready.

## Test it with the server
On a laptop on the same hotspot, start the server: `cd prototype && npm start`, or the stand-in `python3 edge/mock_api.py`. Both use port 8080. Then:

```bash
python3 edge/fake_box.py --url http://127.0.0.1:8080 --key <key> --p0-test
```

- The light should blink red within about 2 s of the P0.
- Resolve the P0 on the technician page (`http://<laptop-ip>:8080/tech/`, P0 Rescue) and the light goes back to the lift's colour.

**Status:**
- **Not compiled or flashed:** the session that wrote this sketch couldn't download an ESP32 toolchain. Compile it once in the Arduino IDE and report any error.
- **Checked:** it was type-checked on a PC with `g++ -Wall -Wextra` against stand-in headers for the ESP32 core and the real ArduinoJson 7.4.2, with no errors or warnings. Without `secrets.h` it stops with a message saying what to copy. That catches typos and ArduinoJson mistakes, not ESP32-specific ones.
