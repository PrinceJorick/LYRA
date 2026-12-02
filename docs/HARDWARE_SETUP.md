# LYRA pod hardware setup

EXPERIMENTAL research prototype, not a medical device.

> **Pending hardware verification.** No wiring diagram for the LYRA pod exists in this repository, and firmware 0.2 has
> not yet run on an assembled board. Pin numbers below are the firmware **defaults**, chosen because they are free GPIOs
> on the ESP32-S3-DevKitC-1. Match them to your wiring with `idf.py menuconfig` → *LYRA pod*, or rewire to match them.

## Parts

| Part | Role | Used by firmware 0.2 |
|---|---|---|
| ESP32-S3-DevKitC-1-N8R8 (8 MB flash, 8 MB PSRAM) | MCU, BLE 5 | Yes |
| Bosch BMI270 breakout | 3-axis accelerometer + 3-axis gyroscope | Yes, I2C |
| MAX17048 | Fuel gauge (battery %) | Yes, I2C, optional |
| MyoWare 2.0 Muscle Sensor | sEMG (ENV output) | **No** (not sampled yet) |
| 3.7 V 500 mAh protected LiPo | Battery | Indirectly (gauge) |
| TI BQ24074 | USB charger / power path | No firmware involvement |
| TI TPS63031 | 3.3 V buck-boost | No firmware involvement |

## Connections (defaults, pending verification)

I2C bus 0, 400 kHz, shared by the BMI270 and the MAX17048.

| Signal | ESP32-S3 | BMI270 breakout | MAX17048 |
|---|---|---|---|
| 3.3 V | 3V3 (from TPS63031 on the pod; DevKit 3V3 pin on the bench) | VDD and VDDIO | VDD (per breakout) |
| GND | GND | GND | GND |
| SDA | **GPIO8** (`CONFIG_LYRA_I2C_SDA_GPIO`) | SDA (SDx) | SDA |
| SCL | **GPIO9** (`CONFIG_LYRA_I2C_SCL_GPIO`) | SCL (SCx) | SCL |
| Address select | — | SDO → GND = **0x68** (default), SDO → VDDIO = 0x69 | fixed 0x36 |
| Interface select | — | CSB → VDDIO (I2C mode) | — |
| Battery sense | — | — | CELL+ to the LiPo positive, per breakout |

- The firmware enables the ESP32's internal pull-ups. They are weak (~45 kΩ); use 2.2–4.7 kΩ external pull-ups to
  3.3 V unless the breakouts already have them.
- Do not use GPIO0, GPIO3, GPIO45, GPIO46 (strapping), GPIO19/20 (USB) or GPIO35–37 (used by the octal PSRAM on N8R8).
- The BMI270 SPI mode is not supported by the driver used.

## Power

- Bench: power the DevKit from its USB port; the breakouts from its 3V3 pin.
- Pod: LiPo → BQ24074 (charging, power path) → TPS63031 (3.3 V) → ESP32-S3 and sensors. The ESP32-S3 can draw ~350 mA
  peaks during radio bursts; the regulator must supply that.
- Battery level appears in the app only when the MAX17048 answers. Otherwise the app says "No fuel gauge reading" and
  never shows a made-up percentage.

## Firmware

Dependencies, build, flash and the log you should see: [`firmware/README.md`](../firmware/README.md#build-and-flash).
In short: ESP-IDF v6.1.1, `cd firmware/lyra_pod_fw && idf.py set-target esp32s3 && idf.py build flash monitor`.

## Physical connection test

Each step needs the board; record the result in `PROGRESS.md`.

1. Flash, open `idf.py monitor`. Expect `BMI270 ready: 25 Hz, +-8 g, +-1000 deg/s` and `advertising as LYRA-XXXX`.
2. In nRF Connect (phone), the scanner lists `LYRA-XXXX` with service `28b70001-…`.
3. Install the LYRA APK. Device screen → **Scan for LYRA Pod** → **Connect**. State goes Connecting → Discovering
   services → Connected; Device ID `LYRA-…`, firmware `0.2.0`, BMI270 `OK`.
4. **Start streaming**. The badge reads LIVE DEVICE; "Last measurement" updates; Home → Live preview shows GYRO and ACCEL.
5. Lay the pod flat: accel ≈ (0, 0, +1) g, |a| trace ≈ 1 g, gyro ≈ 0 °/s.
6. Rotate it 90° about each axis: the matching accel axis moves to ±1 g; shake: the gyro trace rises.
7. Switch the pod off: within ~2 s the preview says **Interrupted** and the state becomes Reconnecting. Switch it on:
   the app reconnects and the stream resumes.
8. **Disconnect**: the state goes to Not connected and stays there (no reconnect).

## Troubleshooting

See [`docs/TROUBLESHOOTING.md`](TROUBLESHOOTING.md#ble-and-hardware).
