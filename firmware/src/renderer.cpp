#include "renderer.h"

#if defined(DISPLAY_ST7789_LCD)
#include <TFT_eSPI.h>

static TFT_eSPI tft;
static bool lastInvert = true;
static bool bgInitialized = false;

void rendererInit() {
  tft.init();
  tft.setRotation(0);
  tft.fillScreen(TFT_BLACK);
}

void rendererDrawSplash() {
  bgInitialized = false;
  tft.fillScreen(TFT_BLACK);
  tft.setTextColor(TFT_WHITE, TFT_BLACK);
  tft.setTextDatum(MC_DATUM);
  tft.drawString("GHOST MAP", tft.width() / 2, tft.height() / 2 - 12, 4);
  tft.drawString("BLE READY...", tft.width() / 2, tft.height() / 2 + 16, 2);
}

void rendererDrawStandby() {
  bgInitialized = false;
  tft.fillScreen(TFT_BLACK);
  tft.setTextColor(TFT_DARKGREY, TFT_BLACK);
  tft.setTextDatum(MC_DATUM);
  tft.drawString("GHOST // SLEEP", tft.width() / 2, tft.height() / 2, 2);
  delay(150);
  // Put ST7789 panel into low-power sleep mode before ESP32 deep sleep
  tft.writecommand(0x10);  // SLPIN
}

void rendererDrawNav(const NavState& state) {
  if (!state.hasFrame) return;
  const int16_t ox = (tft.width() - FRAME_W) / 2;
  const int16_t oy = (tft.height() - FRAME_H) / 2;
  const uint16_t bg = state.frameInvert ? TFT_BLACK : TFT_WHITE;
  const uint16_t fg = state.frameInvert ? TFT_WHITE : TFT_BLACK;

  // Only clear outer border when theme changes -> 100% flicker-free frame updates
  if (!bgInitialized || lastInvert != state.frameInvert) {
    tft.fillScreen(bg);
    lastInvert = state.frameInvert;
    bgInitialized = true;
  }

  tft.drawBitmap(ox, oy, state.frameBuf, FRAME_W, FRAME_H, fg, bg);
}

#else
// E-Paper backend (GxEPD2)
#include <GxEPD2_BW.h>
#include <Fonts/FreeMonoBold9pt7b.h>
#include <Fonts/FreeMonoBold12pt7b.h>

#if defined(BOARD_LILYGO_T5_213)
static GxEPD2_BW<GxEPD2_213_B74, GxEPD2_213_B74::HEIGHT> display(
    GxEPD2_213_B74(EPD_CS, EPD_DC, EPD_RST, EPD_BUSY));
#else
static GxEPD2_BW<GxEPD2_154_D67, GxEPD2_154_D67::HEIGHT> display(
    GxEPD2_154_D67(EPD_CS, EPD_DC, EPD_RST, EPD_BUSY));
#endif

static uint16_t partialCount = 0;

void rendererInit() {
  display.init(115200, true, 2, false);
  display.setRotation(0);
  display.setTextColor(GxEPD_BLACK);
}

void rendererDrawSplash() {
  display.setFullWindow();
  display.firstPage();
  do {
    display.fillScreen(GxEPD_WHITE);
    display.setFont(&FreeMonoBold12pt7b);
    display.setCursor(18, display.height() / 2 - 8);
    display.print("GHOST MAP");
    display.setFont(&FreeMonoBold9pt7b);
    display.setCursor(18, display.height() / 2 + 18);
    display.print("BLE READY...");
  } while (display.nextPage());
}

void rendererDrawStandby() {
  display.setFullWindow();
  display.firstPage();
  do {
    display.fillScreen(GxEPD_WHITE);
    display.setFont(&FreeMonoBold9pt7b);
    display.setCursor(16, display.height() / 2);
    display.print("GHOST // SLEEP");
  } while (display.nextPage());
  // Hibernate E-Paper controller (~1 uA) so image stays on screen with zero power
  display.hibernate();
}

void rendererDrawNav(const NavState& state) {
  if (!state.hasFrame) return;
  const int16_t ox = (display.width() - FRAME_W) / 2;
  const int16_t oy = (display.height() - FRAME_H) / 2;
  const uint16_t bg = state.frameInvert ? GxEPD_BLACK : GxEPD_WHITE;
  const uint16_t fg = state.frameInvert ? GxEPD_WHITE : GxEPD_BLACK;

  // Periodic full refresh every 30 partial updates to clear e-ink ghosting
  if (++partialCount >= 30) {
    partialCount = 0;
    display.setFullWindow();
  } else {
    display.setPartialWindow(0, 0, display.width(), display.height());
  }

  display.firstPage();
  do {
    display.fillScreen(bg);
    display.drawBitmap(ox, oy, state.frameBuf, FRAME_W, FRAME_H, fg);
  } while (display.nextPage());
}
#endif
