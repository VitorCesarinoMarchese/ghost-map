import { describe, expect, it } from 'vitest';
import {
  GHOST_BLE,
  buildFrameStreamChunks,
  computeFrameStreamStats,
  renderNavTo1BitFrame,
  rleDecode1Bit,
  rleEncode1Bit,
  serializeNavPacket,
  type NavPacket,
} from '../bleProtocol';
import {
  bearingDeg,
  decodePolyline as decodeRoutePolyline,
  generateGpxXml,
  haversineM,
  projectPolylineToScreen,
} from '../routing';
import {
  DEMO_STRAVA_ROUTES,
  decodePolyline,
  encodePolyline,
  stravaRouteToCyclingRoute,
} from '../strava';

describe('Ghost Map BLE v1 Protocol', () => {
  it('round-trips 200x200 1-bit framebuffer through RLE encode/decode', () => {
    const pkt: NavPacket = {
      t: 'R',
      d: 120,
      s: 21,
      b: 84,
      g: 1,
      p: [
        [100, 180],
        [100, 140],
        [100, 100],
        [135, 100],
      ],
    };
    const raw = renderNavTo1BitFrame(pkt, 45);
    expect(raw.length).toBe(GHOST_BLE.FRAME_BYTES);

    const encoded = rleEncode1Bit(raw);
    expect(encoded.length).toBeLessThan(raw.length);

    const decoded = rleDecode1Bit(encoded, raw.length);
    expect(decoded).toEqual(raw);
  });

  it('builds valid START / DATA / END BLE chunks within 480-byte limit', () => {
    const raw = new Uint8Array(GHOST_BLE.FRAME_BYTES).fill(0xaa);
    const { chunks, stats } = buildFrameStreamChunks(raw, 200, 200, true, 480);

    expect(chunks[0]).toEqual(new Uint8Array([0x01, 200, 0, 200, 0, 1]));
    expect(chunks[chunks.length - 1]).toEqual(new Uint8Array([0x03]));
    for (let i = 1; i < chunks.length - 1; i++) {
      expect(chunks[i][0]).toBe(0x02);
      expect(chunks[i].length).toBeLessThanOrEqual(480);
      expect((chunks[i].length - 1) % 2).toBe(0); // (count, val) pairs intact
    }
    expect(stats.rawBytes).toBe(5000);
    expect(stats.rleBytes).toBeLessThan(200);
    expect(computeFrameStreamStats(raw, 480)).toEqual(stats);
  });

  it('enforces <= 512 byte MTU when serializing large NavPackets', () => {
    const hugePolyline: Array<[number, number]> = Array.from({ length: 120 }, (_, i) => [
      i % 200,
      (i * 3) % 200,
    ]);
    const json = serializeNavPacket({
      t: 'L',
      d: 340,
      s: 25,
      b: 92,
      g: 0,
      p: hugePolyline,
    });
    expect(json.length).toBeLessThanOrEqual(500);
  });
});

describe('Strava Polyline & Route Conversion', () => {
  it('encodes and decodes Strava polylines accurately', () => {
    const coords = [
      { lat: -23.5874, lng: -46.6576 },
      { lat: -23.5745, lng: -46.6672 },
      { lat: -23.5463, lng: -46.7219 },
    ];
    const encoded = encodePolyline(coords);
    const decoded = decodePolyline(encoded);

    expect(decoded.length).toBe(coords.length);
    for (let i = 0; i < coords.length; i++) {
      expect(decoded[i].lat).toBeCloseTo(coords[i].lat, 4);
      expect(decoded[i].lng).toBeCloseTo(coords[i].lng, 4);
    }

    // Verify precision-6 decoding used by OSRM geometries=polyline6
    const p6Encoded = encodePolyline(coords.map((c) => ({ lat: c.lat * 10, lng: c.lng * 10 })));
    const p6Decoded = decodeRoutePolyline(p6Encoded, 1e6);
    expect(p6Decoded.length).toBe(coords.length);
    for (let i = 0; i < coords.length; i++) {
      expect(p6Decoded[i].lat).toBeCloseTo(coords[i].lat, 4);
      expect(p6Decoded[i].lng).toBeCloseTo(coords[i].lng, 4);
    }
  });

  it('converts a Strava route into a navigable CyclingRoute with steps', () => {
    const route = stravaRouteToCyclingRoute(DEMO_STRAVA_ROUTES[0]);
    expect(route.source).toBe('strava');
    expect(route.coords.length).toBeGreaterThan(2);
    expect(route.steps[route.steps.length - 1]?.maneuver).toBe('F');
  });
});

describe('Routing Math & GPX Export', () => {
  it('computes haversine distance, bearing, and heading-up screen projection', () => {
    const a = { lat: -23.5874, lng: -46.6576 };
    const b = { lat: -23.5864, lng: -46.6576 }; // ~111m due North
    expect(haversineM(a, b)).toBeGreaterThan(100);
    expect(haversineM(a, b)).toBeLessThan(125);
    expect(bearingDeg(a, b)).toBeCloseTo(0, 0);

    const projected = projectPolylineToScreen([a, b], a, 0);
    expect(projected[0]).toEqual([100, 145]);
    expect(projected[1][1]).toBeLessThan(145);

    const projectedWithOffset = projectPolylineToScreen([b, a, b], a, 0, 2.4, 1);
    expect(projectedWithOffset).toEqual(projected);
  });

  it('generates valid Strava GPX XML', () => {
    const xml = generateGpxXml('Ghost Ride', [
      { lat: -23.5874, lng: -46.6576, ele: 760, time: '2026-12-20T12:00:00Z' },
    ]);
    expect(xml).toContain('<gpx version="1.1"');
    expect(xml).toContain('<name>Ghost Ride</name>');
    expect(xml).toContain('lat="-23.587400" lon="-46.657600"');
  });
});
