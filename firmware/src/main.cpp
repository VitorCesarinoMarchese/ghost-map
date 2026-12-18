#include <Arduino.h>
#include <esp_sleep.h>
#include <NimBLEDevice.h>

#include "ble_nav.h"
#include "nav_state.h"
#include "renderer.h"

// 2 minutes disconnected -> deep sleep (~20-40 uA = weeks/months of standby)
static constexpr unsigned long IDLE_SLEEP_MS = 2UL * 60UL * 1000UL;

#if defined(DISPLAY_ST7789_LCD)
// IPS LCD: up to ~16 FPS smooth updates
static constexpr unsigned long MIN_REFRESH_MS = 60UL;
#else
// E-Paper: partial refresh ~1.4 Hz
static constexpr unsigned long MIN_REFRESH_MS = 700UL;
#endif

static NavState navState;
static unsigned long lastRenderMs = 0;

static void updateGlyphLed() {
#ifdef GLYPH_LED_PIN
  if (navState.glyphMode == 0) {
    digitalWrite(GLYPH_LED_PIN, LOW);
  } else if (navState.glyphMode == 1) {
    digitalWrite(GLYPH_LED_PIN, (millis() / 500) % 2 ? HIGH : LOW);
  } else if (navState.glyphMode == 2) {
    digitalWrite(GLYPH_LED_PIN, (millis() / 160) % 2 ? HIGH : LOW);
  } else {
    digitalWrite(GLYPH_LED_PIN, HIGH);
  }
#endif
}

void setup() {
  // Drop CPU from 160 MHz -> 80 MHz (~40% lower active power, still <2 ms RLE decode)
  setCpuFrequencyMhz(80);

  Serial.begin(115200);
#ifdef GLYPH_LED_PIN
  pinMode(GLYPH_LED_PIN, OUTPUT);
  digitalWrite(GLYPH_LED_PIN, LOW);
#endif

  rendererInit();
  rendererDrawSplash();
  bleNavInit(&navState);
}

void loop() {
  updateGlyphLed();

  const unsigned long now = millis();
  if (navState.dirty && navState.bleConnected && (now - lastRenderMs >= MIN_REFRESH_MS)) {
    navState.dirty = false;
    lastRenderMs = now;
    rendererDrawNav(navState);
  }

  // Auto deep sleep when disconnected and idle
  if (!navState.bleConnected && (now - bleLastActivityMs() > IDLE_SLEEP_MS)) {
    rendererDrawStandby();
    NimBLEDevice::deinit(true);
    esp_deep_sleep_start();
  }

  // Lightly yield to RTOS idle task so CPU sleeps between BLE events
  delay(15);
}
