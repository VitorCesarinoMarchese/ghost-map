/**
 * Ghost Map BLE Navigation Protocol (v1)
 * Mirrors docs/ble-protocol.md and firmware/src/ble_nav.cpp
 */

export const GHOST_BLE = {
  DEVICE_NAME: 'GhostMap',
  SERVICE_UUID: '6e400001-b5a3-f393-e0a9-e50e24dcca9e',
  NAV_CHAR_UUID: '6e400002-b5a3-f393-e0a9-e50e24dcca9e',
  STATUS_CHAR_UUID: '6e400003-b5a3-f393-e0a9-e50e24dcca9e',
  FRAME_CHAR_UUID: '6e400004-b5a3-f393-e0a9-e50e24dcca9e',
  FRAME_WIDTH: 200,
  FRAME_HEIGHT: 200,
  FRAME_BYTES: 5000, // (200 * 200) / 8
  MAX_CHUNK_BYTES: 480,
} as const;

export type ManeuverCode = 'S' | 'L' | 'R' | 'SL' | 'SR' | 'U' | 'F';
export type GlyphMode = 0 | 1 | 2 | 3; // 0=off, 1=turn soon, 2=turn now, 3=arrived

export interface NavPacket {
  t: ManeuverCode;
  d: number; // distance to next maneuver in meters
  s: number; // speed in km/h
  b: number; // phone battery %
  g: GlyphMode;
  p: Array<[number, number]>; // simplified screen polyline 0..200
}

export interface FrameStreamStats {
  rawBytes: number;
  rleBytes: number;
  compressionRatio: number;
  chunkCount: number;
}

/**
 * Serialize NavPacket to JSON within the 512-byte BLE MTU.
 * Automatically trims polyline points if needed to stay safely <= 500 bytes.
 */
export function serializeNavPacket(pkt: NavPacket): string {
  const sanitized: NavPacket = {
    t: pkt.t,
    d: Math.max(0, Math.round(pkt.d)),
    s: Math.max(0, Math.round(pkt.s)),
    b: Math.max(0, Math.min(100, Math.round(pkt.b))),
    g: pkt.g,
    p: pkt.p.map(([x, y]) => [
      Math.max(0, Math.min(200, Math.round(x))),
      Math.max(0, Math.min(200, Math.round(y))),
    ]),
  };

  let json = JSON.stringify(sanitized);
  while (json.length > 500 && sanitized.p.length > 2) {
    sanitized.p = sanitized.p.filter((_, idx) => idx % 2 === 0 || idx === sanitized.p.length - 1);
    json = JSON.stringify(sanitized);
  }
  return json;
}

/**
 * Byte-level Run-Length Encoding: (count, byteValue) pairs, count in 1..255.
 */
export function rleEncode1Bit(frameBuf: Uint8Array): Uint8Array {
  const out: number[] = [];
  let i = 0;
  while (i < frameBuf.length) {
    const val = frameBuf[i];
    let count = 1;
    while (i + count < frameBuf.length && frameBuf[i + count] === val && count < 255) {
      count++;
    }
    out.push(count, val);
    i += count;
  }
  return new Uint8Array(out);
}

/**
 * Decode byte-level RLE back into a 1-bit framebuffer.
 */
export function rleDecode1Bit(rle: Uint8Array, expectedSize: number = GHOST_BLE.FRAME_BYTES): Uint8Array {
  const out = new Uint8Array(expectedSize);
  let cursor = 0;
  for (let i = 0; i + 1 < rle.length && cursor < expectedSize; i += 2) {
    const count = rle[i];
    const val = rle[i + 1];
    const end = Math.min(expectedSize, cursor + count);
    out.fill(val, cursor, end);
    cursor = end;
  }
  return out;
}

/**
 * Package a 1-bit framebuffer into BLE Write-Without-Response chunks:
 * - 0x01 START: [0x01, w_lo, w_hi, h_lo, h_hi, invert]
 * - 0x02 DATA:  [0x02, count0, val0, ...] (even payload length, <= maxChunkBytes)
 * - 0x03 END:   [0x03]
 */
export function buildFrameStreamChunks(
  frameBuf: Uint8Array,
  width: number = GHOST_BLE.FRAME_WIDTH,
  height: number = GHOST_BLE.FRAME_HEIGHT,
  invert = false,
  maxChunkBytes: number = GHOST_BLE.MAX_CHUNK_BYTES
): { chunks: Uint8Array[]; stats: FrameStreamStats } {
  const rle = rleEncode1Bit(frameBuf);
  const chunks: Uint8Array[] = [];

  // 0x01 START
  chunks.push(
    new Uint8Array([
      0x01,
      width & 0xff,
      (width >> 8) & 0xff,
      height & 0xff,
      (height >> 8) & 0xff,
      invert ? 1 : 0,
    ])
  );

  // 0x02 DATA — keep pairs intact (even payload size)
  const maxPayload = Math.max(2, (maxChunkBytes - 1) & ~1);
  for (let offset = 0; offset < rle.length; offset += maxPayload) {
    const slice = rle.subarray(offset, Math.min(rle.length, offset + maxPayload));
    const packet = new Uint8Array(1 + slice.length);
    packet[0] = 0x02;
    packet.set(slice, 1);
    chunks.push(packet);
  }

  // 0x03 END
  chunks.push(new Uint8Array([0x03]));

  return {
    chunks,
    stats: {
      rawBytes: frameBuf.length,
      rleBytes: rle.length,
      compressionRatio: frameBuf.length > 0 ? Number((rle.length / frameBuf.length).toFixed(2)) : 1,
      chunkCount: chunks.length,
    },
  };
}

/**
 * Pure TypeScript 200x200 1-bit monochrome framebuffer renderer.
 * Bit 1 = ink (black on light E-Ink, white on inverted IPS), MSB first.
 */
export function renderNavTo1BitFrame(pkt: NavPacket, headingDeg: number): Uint8Array {
  const W = GHOST_BLE.FRAME_WIDTH;
  const H = GHOST_BLE.FRAME_HEIGHT;
  const buf = new Uint8Array(GHOST_BLE.FRAME_BYTES);

  const setPx = (x: number, y: number, on = true) => {
    const ix = Math.round(x);
    const iy = Math.round(y);
    if (ix < 0 || ix >= W || iy < 0 || iy >= H) return;
    const byteIdx = iy * (W / 8) + (ix >> 3);
    const bitMask = 0x80 >> (ix & 7);
    if (on) buf[byteIdx] |= bitMask;
    else buf[byteIdx] &= ~bitMask;
  };

  const drawCircle = (cx: number, cy: number, r: number, filled = false) => {
    for (let dy = -r; dy <= r; dy++) {
      for (let dx = -r; dx <= r; dx++) {
        const dist = Math.hypot(dx, dy);
        if (filled ? dist <= r : Math.abs(dist - r) <= 0.7) {
          setPx(cx + dx, cy + dy, true);
        }
      }
    }
  };

  const drawDottedLine = (x0: number, y0: number, x1: number, y1: number) => {
    const steps = Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0));
    if (steps === 0) return;
    for (let i = 0; i <= steps; i++) {
      if (Math.floor(i / 4) % 2 === 0) {
        const t = i / steps;
        const x = x0 + (x1 - x0) * t;
        const y = y0 + (y1 - y0) * t;
        setPx(x, y, true);
        setPx(x + 1, y, true);
        setPx(x, y + 1, true);
      }
    }
  };

  // Radar outer ring (center 100, 112, r=74)
  drawCircle(100, 112, 74, false);

  // North indicator dot on radar rim
  const rad = (headingDeg * Math.PI) / 180;
  const northAngle = -Math.PI / 2 - rad;
  const nx = 100 + Math.cos(northAngle) * 74;
  const ny = 112 + Math.sin(northAngle) * 74;
  drawCircle(nx, ny, 5, true);

  // Dotted route polyline
  for (let i = 0; i + 1 < pkt.p.length; i++) {
    drawDottedLine(pkt.p[i][0], pkt.p[i][1], pkt.p[i + 1][0], pkt.p[i + 1][1]);
  }

  // Rider chevron at [100, 122]
  drawDottedLine(100, 110, 92, 128);
  drawDottedLine(100, 110, 108, 128);
  drawDottedLine(92, 128, 100, 123);
  drawDottedLine(108, 128, 100, 123);

  // Battery dots bottom-right
  const bars = Math.max(0, Math.min(4, Math.floor(pkt.b / 25)));
  for (let i = 0; i < 4; i++) {
    drawCircle(164 + i * 9, 192, 2.5, i < bars);
  }

  return buf;
}
