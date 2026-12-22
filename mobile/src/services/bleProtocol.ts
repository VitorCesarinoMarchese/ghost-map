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
 * Pre-allocates worst-case typed buffer to avoid JS array boxing & resizing.
 */
export function rleEncode1Bit(frameBuf: Uint8Array): Uint8Array {
  const len = frameBuf.length;
  const out = new Uint8Array(len * 2);
  let outIdx = 0;
  let i = 0;
  while (i < len) {
    const val = frameBuf[i];
    let count = 1;
    const maxCount = len - i < 255 ? len - i : 255;
    while (count < maxCount && frameBuf[i + count] === val) {
      count++;
    }
    out[outIdx++] = count;
    out[outIdx++] = val;
    i += count;
  }
  return out.subarray(0, outIdx);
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
 * Compute RLE and BLE chunk stats in a single pass without allocating chunk buffers.
 */
export function computeFrameStreamStats(
  frameBuf: Uint8Array,
  maxChunkBytes: number = GHOST_BLE.MAX_CHUNK_BYTES
): FrameStreamStats {
  const len = frameBuf.length;
  let rleBytes = 0;
  let i = 0;
  while (i < len) {
    const val = frameBuf[i];
    let count = 1;
    const maxCount = len - i < 255 ? len - i : 255;
    while (count < maxCount && frameBuf[i + count] === val) {
      count++;
    }
    rleBytes += 2;
    i += count;
  }
  const maxPayload = Math.max(2, (maxChunkBytes - 1) & ~1);
  const dataChunks = rleBytes > 0 ? Math.ceil(rleBytes / maxPayload) : 0;
  return {
    rawBytes: len,
    rleBytes,
    compressionRatio: len > 0 ? Number((rleBytes / len).toFixed(2)) : 1,
    chunkCount: 2 + dataChunks,
  };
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
 * Uses integer midpoint circle & Bresenham-style line stepping (no Math.hypot).
 */
export function renderNavTo1BitFrame(pkt: NavPacket, headingDeg: number): Uint8Array {
  const W = GHOST_BLE.FRAME_WIDTH;
  const H = GHOST_BLE.FRAME_HEIGHT;
  const ROW_BYTES = W >> 3;
  const buf = new Uint8Array(GHOST_BLE.FRAME_BYTES);

  const setPx = (x: number, y: number) => {
    const ix = x | 0;
    const iy = y | 0;
    if (ix < 0 || ix >= W || iy < 0 || iy >= H) return;
    buf[iy * ROW_BYTES + (ix >> 3)] |= 0x80 >> (ix & 7);
  };

  const drawCircleOutline = (cx: number, cy: number, r: number) => {
    const icx = Math.round(cx);
    const icy = Math.round(cy);
    let x = Math.round(r);
    let y = 0;
    let err = 1 - x;
    while (x >= y) {
      setPx(icx + x, icy + y);
      setPx(icx + y, icy + x);
      setPx(icx - y, icy + x);
      setPx(icx - x, icy + y);
      setPx(icx - x, icy - y);
      setPx(icx - y, icy - x);
      setPx(icx + y, icy - x);
      setPx(icx + x, icy - y);
      y++;
      if (err < 0) {
        err += 2 * y + 1;
      } else {
        x--;
        err += 2 * (y - x + 1);
      }
    }
  };

  const drawFilledCircle = (cx: number, cy: number, r: number) => {
    const icx = Math.round(cx);
    const icy = Math.round(cy);
    const ir = Math.ceil(r);
    const r2 = r * r;
    for (let dy = -ir; dy <= ir; dy++) {
      const dy2 = dy * dy;
      for (let dx = -ir; dx <= ir; dx++) {
        if (dx * dx + dy2 <= r2) {
          setPx(icx + dx, icy + dy);
        }
      }
    }
  };

  const drawDottedLine = (x0: number, y0: number, x1: number, y1: number) => {
    const dx = x1 - x0;
    const dy = y1 - y0;
    const steps = Math.max(Math.abs(dx), Math.abs(dy)) | 0;
    if (steps === 0) return;
    const stepX = dx / steps;
    const stepY = dy / steps;
    let x = x0;
    let y = y0;
    for (let i = 0; i <= steps; i++) {
      if ((i & 4) === 0) {
        const ix = Math.round(x);
        const iy = Math.round(y);
        setPx(ix, iy);
        setPx(ix + 1, iy);
        setPx(ix, iy + 1);
      }
      x += stepX;
      y += stepY;
    }
  };

  // Radar outer ring (center 100, 112, r=74)
  drawCircleOutline(100, 112, 74);

  // North indicator dot on radar rim
  const rad = (headingDeg * Math.PI) / 180;
  const northAngle = -Math.PI / 2 - rad;
  const nx = 100 + Math.cos(northAngle) * 74;
  const ny = 112 + Math.sin(northAngle) * 74;
  drawFilledCircle(nx, ny, 5);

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
    if (i < bars) drawFilledCircle(164 + i * 9, 192, 2.5);
    else drawCircleOutline(164 + i * 9, 192, 2.5);
  }

  return buf;
}
