<p align="center">
  <img src="./assets/icon.svg" alt="Ghost Map Logo" width="80" />
</p>

# Ghost Map

A minimalist, Nothing Phone–inspired ESP32 bike mini-map computer with a high-contrast black-and-white dotted-line map, controlled via a companion phone app over BLE.

- **Target Budget:** Under **R$ 250** (BRL)
- **Aesthetic:** Transparent/translucent enclosure exposing internal PCB & battery, matte B&W display, dotted-line navigation, optional white "Glyph" turn-indicator LEDs
- **Interaction:** Non-touch display; routing and GPS handled by the companion phone app over Bluetooth Low Energy (BLE)
- **3D Design Mockup:** Open [`design-3d.html`](./design-3d.html) in a browser for the interactive 3D visualization (front/back/exploded views, Glyph alert, map invert)

---

## Quick Start

### 1. Mobile Companion App (Expo React Native — iOS, Android & Web)
```bash
cd mobile
npm install
npm start        # Scan QR in Expo Go, or press 'w' for Web / 'a' for Android / 'i' for iOS
npm test         # Run BLE RLE, Strava polyline, and routing unit tests
```
- **Design:** Nothing Phone OS monochrome + chamfered paper/ink aesthetic inspired by the album cover (45° corner cut + registration dot, barcode stamp, hand-drawn ghost mascot, dot-matrix monospace HUD).
- **Strava Integration:** Load saved Strava routes directly onto the map & ESP32, view recent activities, and upload recorded rides as GPX (includes built-in Demo Mode + Strava API v3 OAuth config in **CONFIG**).
- **ESP32 BLE v1:** Live 200×200 1-bit E-Ink mirror, RLE frame streaming (`6e400004-...`), panel invert, and Glyph LED test modes.

### 2. Browser E-Ink Simulator (No Hardware Needed)
Open [`app/index.html`](./app/index.html) in Chrome (Android or Desktop):
- Click **Toggle Ride Sim** to preview live 1 Hz dotted-line navigation on the 200×200 1-bit E-Ink simulator.
- Once your ESP32 is flashed, click **Connect GhostMap** to stream navigation over Web Bluetooth.

### 2. Flash the ESP32 Firmware (PlatformIO)
```bash
cd firmware

# For ESP32-C3 SuperMini + 1.54" SPI E-Paper:
pio run -e esp32-c3-epaper -t upload

# For LilyGO T5 2.13" E-Paper (all-in-one, zero soldering):
pio run -e lilygo-t5-213 -t upload
```

See [`docs/ble-protocol.md`](./docs/ble-protocol.md) for the BLE GATT UUIDs and JSON packet format.

---

## Bill of Materials (Brazil — Target < R$ 250)

### Recommended Build (~R$ 175 – R$ 235)

| Component | Recommended Pick | Est. Price (BRL) | Notes |
| :--- | :--- | :--- | :--- |
| **MCU** | **ESP32-C3 SuperMini** | R$ 20 – R$ 35 | Compact, USB-C, BLE 5.0, 400 KB SRAM (1-bit map buffer is ~5 KB). |
| **Display** | **1.54" (200×200)** or **2.13" (250×122) B&W E-Paper SPI** (WeAct / Waveshare) | R$ 45 – R$ 85 *(Ali/Shopee Intl)*<br>R$ 125 – R$ 190 *(ML BR)* | Best sunlight readability (matte paper look) + days of battery. **Must be 2-color B&W only** for fast partial refresh (~0.3s). |
| **Battery** | **LiPo 3.7V 600–1000mAh pouch** (`603040` / `803040`) | R$ 45 – R$ 60 | ~6–12+ hours with BLE + e-paper. |
| **Charger & Switch** | **TP4056 USB-C w/ DW01A** + mini slide switch (`SS12D00`) | R$ 20 – R$ 35 | R$ 0 for charger if using a board with onboard LiPo charging. |
| **GPS / Routing** | **Phone GPS via BLE** | **R$ 0** | Saves R$ 35–90 and avoids high GPS battery drain; phone handles routing & sends polylines/turns. |
| **Enclosure** | Small **IP65 clear-lid polycarbonate box** or 2–3 mm **clear acrylic sandwich** | R$ 15 – R$ 35 | Exposes PCB & LiPo for the Nothing aesthetic. |
| **Bike Mount** | **Garmin quarter-turn handlebar mount + 3M VHB adhesive base** | R$ 28 – R$ 45 | Stick the 3M adapter directly to the back of the case (no drilling). |
| **Optional Glyph LEDs** | **WS2812B 8-LED stick** (or 2–4 plain white LEDs) | R$ 5 – R$ 25 | Subtle white pulse for turn alerts behind frosted tape/acrylic. |

### Display Alternatives

| Display | Est. Price (BRL) | Sunlight | Refresh | Trade-off |
| :--- | :--- | :--- | :--- | :--- |
| **B&W E-Paper SPI (1.54" / 2.13" / 2.9")** | R$ 45 – R$ 190 | **10/10** | ~0.3s partial | Best overall match for cycling & battery life. |
| **2.0" ST7789 IPS SPI (240×320)** | R$ 40 – R$ 85 | **6/10** | 30–60 FPS | Smooth panning/rotation & local BR availability; shorter battery (~50–80 mA backlight). |
| **1.3" SH1106 / 2.42" SSD1309 White OLED** | R$ 34 – R$ 175 | **3/10** | 60 FPS | Great contrast at night, washes out in direct sun, low-res (128×64). |

### Search Terms (Shopee / Mercado Livre / AliExpress)
- `ESP32-C3 SuperMini` (or `ESP32-S3 SuperMini`)
- `Display E-Paper 1.54 SPI 200x200 WeAct` / `Display E-Paper 2.13 SPI 250x122`
- `LilyGO T5 2.13 e-paper ESP32` *(all-in-one ESP32 + E-Ink + LiPo charger)*
- `Display TFT IPS 2.0 ST7789 SPI 240x320`
- `Suporte guidão Garmin adaptador 3M`

---

## Prototyping Without a Soldering Iron

- **100% Zero Soldering (Prototype & Bike Build):** Use an all-in-one board like the **LilyGO T5 2.13" E-Paper** (R$ 130–220). ESP32, e-ink screen, USB-C, and LiPo JST charger are already soldered on one PCB — just plug in a 3.7V LiPo with a **JST-PH 2.0mm** connector *(always verify `+`/`-` polarity against the board silkscreen first)*.
- **Separate ESP32 + Display:** Use female-to-female **DuPont jumper wires** (~R$ 10) for the bench prototype (buy an ESP32 listed as *"com pinos soldados"*). For permanent handlebar mounting, solder the wires so vibrations don't shake them loose.

---

## Rainproofing (IP54 – IP65)

Because the screen is **non-touch**, it can sit completely behind a solid clear window with no screen cutouts.

1. **Enclosure:** Use an **IP65 clear-lid polycarbonate box** (built-in rubber O-ring gasket + corner screws).
2. **USB-C Charging Port (3 options):**
   - **Zero-hole (most waterproof):** Keep USB-C inside the sealed box and open the lid at home to charge (e-ink lasts days/weeks).
   - **Silicone cover (Garmin-style, ~R$ 5–10):** Mount the USB-C port on the **bottom edge** (facing downward), seal the gap around the metal shell with clear silicone glue, and use a **tethered silicone USB-C dust plug**.
   - **Smartphone-style IP67/IP68 port (~R$ 15–30):** Use a potted **waterproof panel-mount USB-C female connector** (`USB-C fêmea impermeável IP67 painel`) with an internal seal and rubber O-ring.
3. **No External Switch:** Use ESP32 **deep sleep** triggered automatically after BLE disconnect.
4. **Mount & Fogging:** Attach the Garmin adapter with waterproof **3M VHB tape** (no screw holes) and place a small **silica gel packet** inside to prevent condensation on the clear lid.
