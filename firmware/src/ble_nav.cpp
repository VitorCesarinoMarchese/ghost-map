#include "ble_nav.h"

#include <ArduinoJson.h>
#include <NimBLEDevice.h>

static constexpr const char* SERVICE_UUID = "6e400001-b5a3-f393-e0a9-e50e24dcca9e";
static constexpr const char* NAV_CHAR_UUID = "6e400002-b5a3-f393-e0a9-e50e24dcca9e";
static constexpr const char* FRAME_CHAR_UUID = "6e400004-b5a3-f393-e0a9-e50e24dcca9e";

static NavState* gState = nullptr;
static unsigned long gLastActivity = 0;
static size_t gFrameCursor = 0;

class ServerCallbacks : public NimBLEServerCallbacks {
  void onConnect(NimBLEServer* pServer) override {
    if (gState) {
      gState->bleConnected = true;
      gState->dirty = true;
    }
    gLastActivity = millis();
  }

  void onDisconnect(NimBLEServer* pServer) override {
    if (gState) {
      gState->bleConnected = false;
      gState->dirty = true;
    }
    gLastActivity = millis();
    NimBLEDevice::startAdvertising();
  }
};

class NavCharCallbacks : public NimBLECharacteristicCallbacks {
  void onWrite(NimBLECharacteristic* pCharacteristic) override {
    if (!gState) return;
    std::string raw = pCharacteristic->getValue();
    if (raw.empty()) return;

    JsonDocument doc;
    DeserializationError err = deserializeJson(doc, raw);
    if (err) return;

    if (doc["t"].is<const char*>()) gState->maneuver = doc["t"].as<const char*>();
    if (doc["d"].is<int>()) gState->distanceM = doc["d"].as<int>();
    if (doc["s"].is<int>()) gState->speedKmh = doc["s"].as<int>();
    if (doc["b"].is<int>()) gState->batteryPct = doc["b"].as<int>();
    if (doc["g"].is<int>()) gState->glyphMode = doc["g"].as<int>();

    if (doc["p"].is<JsonArray>()) {
      JsonArray pts = doc["p"].as<JsonArray>();
      size_t count = 0;
      for (JsonVariant v : pts) {
        if (count >= MAX_ROUTE_POINTS) break;
        if (v.is<JsonArray>() && v.size() >= 2) {
          gState->points[count].x = v[0].as<int16_t>();
          gState->points[count].y = v[1].as<int16_t>();
          count++;
        }
      }
      gState->pointCount = count;
    }

    gState->dirty = true;
    gLastActivity = millis();
  }
};

class FrameCharCallbacks : public NimBLECharacteristicCallbacks {
  void onWrite(NimBLECharacteristic* pCharacteristic) override {
    if (!gState) return;
    std::string raw = pCharacteristic->getValue();
    if (raw.empty()) return;

    const uint8_t* data = reinterpret_cast<const uint8_t*>(raw.data());
    const size_t len = raw.size();
    const uint8_t cmd = data[0];

    if (cmd == 0x01) {
      // START: [0x01, w_lo, w_hi, h_lo, h_hi, invert]
      gFrameCursor = 0;
      if (len >= 6) {
        gState->frameInvert = (data[5] != 0);
      }
    } else if (cmd == 0x02) {
      // RLE DATA: [0x02, count, val, count, val, ...]
      for (size_t i = 1; i + 1 < len; i += 2) {
        uint8_t count = data[i];
        uint8_t val = data[i + 1];
        while (count-- > 0 && gFrameCursor < FRAME_BYTES) {
          gState->frameBuf[gFrameCursor++] = val;
        }
      }
    } else if (cmd == 0x03) {
      // END: trigger immediate display blit
      gState->hasFrame = true;
      gState->dirty = true;
    }

    gLastActivity = millis();
  }
};

void bleNavInit(NavState* state) {
  gState = state;
  gLastActivity = millis();

  NimBLEDevice::init("GhostMap");
  NimBLEDevice::setMTU(512);

  NimBLEServer* server = NimBLEDevice::createServer();
  server->setCallbacks(new ServerCallbacks());

  NimBLEService* service = server->createService(SERVICE_UUID);
  NimBLECharacteristic* navChar = service->createCharacteristic(
      NAV_CHAR_UUID,
      NIMBLE_PROPERTY::WRITE | NIMBLE_PROPERTY::WRITE_NR);
  navChar->setCallbacks(new NavCharCallbacks());

  NimBLECharacteristic* frameChar = service->createCharacteristic(
      FRAME_CHAR_UUID,
      NIMBLE_PROPERTY::WRITE_NR);
  frameChar->setCallbacks(new FrameCharCallbacks());

  service->start();

  NimBLEAdvertising* advertising = NimBLEDevice::getAdvertising();
  advertising->addServiceUUID(SERVICE_UUID);
  advertising->setScanResponse(true);
  advertising->start();
}

unsigned long bleLastActivityMs() {
  return gLastActivity;
}
