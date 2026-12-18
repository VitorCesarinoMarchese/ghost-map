# Ghost Map — BLE Navigation Protocol (v1)

The companion phone app handles GPS, geocoding, and cycling route calculation, then streams lightweight navigation state to the ESP32 over Bluetooth Low Energy (BLE).

## GATT Service & Characteristics

- **Device Name:** `GhostMap`
- **Service UUID:** `6e400001-b5a3-f393-e0a9-e50e24dcca9e`
- **Nav State Characteristic (Write / Write Without Response):** `6e400002-b5a3-f393-e0a9-e50e24dcca9e`
- **Device Status Characteristic (Read / Notify):** `6e400003-b5a3-f393-e0a9-e50e24dcca9e`
- **1-Bit Frame Stream Characteristic (Write Without Response):** `6e400004-b5a3-f393-e0a9-e50e24dcca9e`

## 1-Bit RLE Frame Streaming (Primary Mode)

A `200 × 200` 1-bit monochrome framebuffer is `5,000` bytes (`8` horizontal pixels per byte, MSB first).
Before sending over BLE, it is compressed with byte-level **Run-Length Encoding (RLE)** as `(count, byteValue)` pairs (`count` in `1..255`), typically shrinking to **1.2–2.5 KB**.

Chunks (up to 480 bytes each) are written to `6e400004-...`:
- `0x01` — **START:** `[0x01, w_lo, w_hi, h_lo, h_hi, invert]` (resets decode cursor to `0`)
- `0x02` — **DATA:** `[0x02, count0, val0, count1, val1, ...]` (appends decoded bytes into `frameBuf[5000]`)
- `0x03` — **END:** `[0x03]` (marks frame ready and triggers immediate LCD/E-Ink blit)

## Payload Format (JSON over BLE, <= 512 bytes MTU)

Sent at ~1 Hz while riding (or whenever the route / turn changes):

```json
{
  "t": "R",
  "d": 120,
  "s": 21,
  "b": 84,
  "g": 1,
  "p": [[100,180],[100,140],[100,100],[135,100],[165,80]]
}
```

### Fields

| Key | Type | Description |
| :--- | :--- | :--- |
| `t` | `string` | Next maneuver icon: `"S"` (straight), `"L"` (left), `"R"` (right), `"SL"` (slight left), `"SR"` (slight right), `"U"` (u-turn), `"F"` (finish/arrived) |
| `d` | `int` | Distance to next maneuver in meters (e.g., `120` -> `120m`, `1400` -> `1.4km`) |
| `s` | `int` | Current speed in km/h |
| `b` | `int` | Phone battery % (optional display) |
| `g` | `int` | Glyph LED alert mode: `0` = off, `1` = turn soon (pulse), `2` = turn now (rapid), `3` = arrived |
| `p` | `int[N][2]` | Simplified route polyline in normalized screen coordinates (`0..200` x `0..200`, rider centered at `[100, 145]`, heading-up) |

## Power Management

- While connected: ESP32 updates the e-paper via **partial refresh** (~0.3s) only when `d`, `t`, or `p` changes meaningfully.
- When disconnected for > 5 minutes: ESP32 renders a static standby screen ("GHOST MAP // STANDBY") and enters **deep sleep**.
