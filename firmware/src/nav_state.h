#pragma once

#include <Arduino.h>

static constexpr size_t MAX_ROUTE_POINTS = 32;
static constexpr uint16_t FRAME_W = 200;
static constexpr uint16_t FRAME_H = 200;
static constexpr size_t FRAME_BYTES = (FRAME_W * FRAME_H) / 8;  // 5000 bytes

struct NavPoint {
  int16_t x;
  int16_t y;
};

struct NavState {
  String maneuver = "S";   // S, L, R, SL, SR, U, F
  int distanceM = 0;       // meters to next turn
  int speedKmh = 0;        // current speed
  int batteryPct = 100;    // battery %
  int glyphMode = 0;       // 0=off, 1=soon, 2=now, 3=arrived
  bool bleConnected = false;
  size_t pointCount = 0;
  NavPoint points[MAX_ROUTE_POINTS];

  // 1-bit streamed framebuffer (200x200 = 5 KB)
  uint8_t frameBuf[FRAME_BYTES] = {0};
  bool frameInvert = true;
  bool hasFrame = false;

  bool dirty = true;
};
