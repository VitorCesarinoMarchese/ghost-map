#include <Arduino.h>
#include <SPI.h>
#include <Adafruit_GFX.h>
#include <Adafruit_ILI9341.h>
#include <NimBLEDevice.h>

static constexpr int PIN_CS = 7;
static constexpr int PIN_DC = 3;
static constexpr int PIN_RST = 2;
static constexpr int PIN_MOSI = 6;
static constexpr int PIN_SCK = 4;
static constexpr int PIN_GLYPH = 8;

static constexpr uint16_t FRAME_W = 200;
static constexpr uint16_t FRAME_H = 200;
static constexpr size_t FRAME_BYTES = (FRAME_W * FRAME_H) / 8;  // 5000 bytes

static Adafruit_ILI9341 tft(PIN_CS, PIN_DC, PIN_RST);
static uint8_t frameBuf[FRAME_BYTES];

// Decode byte-level RLE stream (count, val) into 5000-byte 1-bit framebuffer
static size_t decodeRle(const uint8_t* rle, size_t rleLen) {
  size_t cursor = 0;
  for (size_t i = 0; i + 1 < rleLen && cursor < FRAME_BYTES; i += 2) {
    uint8_t count = rle[i];
    uint8_t val = rle[i + 1];
    while (count-- > 0 && cursor < FRAME_BYTES) {
      frameBuf[cursor++] = val;
    }
  }
  return cursor;
}

// Generate a synthetic 200x200 1-bit circular radar + dotted route test frame,
// RLE-encode it, and decode it back to verify the full pipeline!
static void runSelfTestFrame() {
  static uint8_t raw[FRAME_BYTES];
  memset(raw, 0, sizeof(raw));

  auto setPx = [&](int x, int y) {
    if (x < 0 || x >= FRAME_W || y < 0 || y >= FRAME_H) return;
    int idx = y * FRAME_W + x;
    raw[idx >> 3] |= (0x80 >> (idx & 7));
  };

  // Circular radar ring (cx=100, cy=105, r=70)
  for (int deg = 0; deg < 360; deg++) {
    float rad = deg * 0.0174533f;
    setPx(100 + (int)(cosf(rad) * 70), 105 + (int)(sinf(rad) * 70));
  }
  // Dotted active route up the center
  for (int y = 45; y <= 165; y += 8) {
    for (int dx = -2; dx <= 2; dx++) {
      for (int dy = -2; dy <= 2; dy++) {
        setPx(100 + dx, y + dy);
      }
    }
  }

  // RLE encode
  static uint8_t rle[FRAME_BYTES * 2];
  size_t rleLen = 0;
  size_t i = 0;
  while (i < FRAME_BYTES) {
    uint8_t val = raw[i];
    uint8_t run = 1;
    while (i + run < FRAME_BYTES && raw[i + run] == val && run < 255) run++;
    rle[rleLen++] = run;
    rle[rleLen++] = val;
    i += run;
  }

  // Decode via our RLE decoder
  size_t decoded = decodeRle(rle, rleLen);
  bool match = (decoded == FRAME_BYTES) && (memcmp(raw, frameBuf, FRAME_BYTES) == 0);
  Serial.printf("[GHOST] RLE self-test: %u -> %u bytes (%.1f%%), decoded=%u, match=%s\n",
                (unsigned)FRAME_BYTES, (unsigned)rleLen,
                (100.0f * rleLen) / FRAME_BYTES, (unsigned)decoded,
                match ? "PASS" : "FAIL");

  // Blit to SPI LCD (centered on 240x320)
  tft.fillScreen(ILI9341_BLACK);
  tft.drawBitmap(20, 60, frameBuf, FRAME_W, FRAME_H, ILI9341_WHITE, ILI9341_BLACK);
  tft.setTextColor(ILI9341_WHITE);
  tft.setTextSize(2);
  tft.setCursor(24, 24);
  tft.print("GHOST MAP 120m");
  Serial.println("[GHOST] Frame blitted to SPI LCD");
}

void setup() {
  Serial.begin(115200);
  delay(200);
  Serial.println("[GHOST] Boot OK (ESP32-C3)");

  pinMode(PIN_GLYPH, OUTPUT);
  digitalWrite(PIN_GLYPH, HIGH);

  SPI.begin(PIN_SCK, -1, PIN_MOSI, PIN_CS);
  tft.begin();
  tft.setRotation(0);

  NimBLEDevice::init("GhostMap");
  Serial.println("[GHOST] NimBLE initialized (GhostMap)");

  runSelfTestFrame();
  Serial.println("[GHOST] SIM_READY");
}

void loop() {
  digitalWrite(PIN_GLYPH, (millis() / 400) % 2 ? HIGH : LOW);
  delay(50);
}
