import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Animated, Image, PanResponder, Pressable, StyleSheet, Text, View } from 'react-native';
import Svg, { Circle, Path, Polyline } from 'react-native-svg';
import { useGhostMapNav } from '../context/GhostMapContext';
import type { CyclingRoute } from '../services/routing';
import { COLORS, FONTS } from '../theme/tokens';

interface MonochromeMapProps {
  route: CyclingRoute;
  isActive?: boolean;
  height?: number;
  onPanActiveChange?: (active: boolean) => void;
}

const TILE_SIZE = 256;
const SVG_PAD = 96;
const DEFAULT_LAT = -23.5874;
const DEFAULT_LNG = -46.6576;

interface ScreenPoint {
  x: number;
  y: number;
}

interface TileItem {
  key: string;
  uri: string;
  left: number;
  top: number;
}

interface TileWindow {
  minTileX: number;
  maxTileX: number;
  minTileY: number;
  maxTileY: number;
}

function lngToNormX(lng: number): number {
  return (lng + 180) / 360;
}

function latToNormY(lat: number): number {
  const clamped = Math.max(-85.0511, Math.min(85.0511, lat));
  const rad = (clamped * Math.PI) / 180;
  return (1 - Math.log(Math.tan(rad) + 1 / Math.cos(rad)) / Math.PI) / 2;
}

function computeTileWindow(
  baseOriginX: number,
  baseOriginY: number,
  panX: number,
  panY: number,
  width: number,
  height: number,
  numTiles: number
): TileWindow {
  const originX = baseOriginX + panX;
  const originY = baseOriginY + panY;
  return {
    minTileX: Math.floor(originX / TILE_SIZE),
    maxTileX: Math.floor((originX + width) / TILE_SIZE),
    minTileY: Math.max(0, Math.floor(originY / TILE_SIZE)),
    maxTileY: Math.min(numTiles - 1, Math.floor((originY + height) / TILE_SIZE)),
  };
}

/**
 * Decimate screen-space points closer than 1.5px so long routes emit minimal SVG vertices.
 */
function buildDecimatedPointsStr(
  pts: ScreenPoint[],
  offsetX: number,
  offsetY: number,
  endIdx: number
): string {
  if (endIdx < 0 || pts.length === 0) return '';
  const last = Math.min(endIdx, pts.length - 1);
  const out: string[] = [];
  let prevX = -1e9;
  let prevY = -1e9;

  for (let i = 0; i <= last; i++) {
    const x = pts[i].x - offsetX;
    const y = pts[i].y - offsetY;
    if (i === 0 || i === last) {
      out.push(`${x.toFixed(1)},${y.toFixed(1)}`);
      prevX = x;
      prevY = y;
    } else {
      const dx = x - prevX;
      const dy = y - prevY;
      if (dx * dx + dy * dy >= 2.25) {
        out.push(`${x.toFixed(1)},${y.toFixed(1)}`);
        prevX = x;
        prevY = y;
      }
    }
  }
  return out.join(' ');
}

const TileLayer = React.memo(function TileLayer({ tiles }: { tiles: TileItem[] }) {
  return (
    <View style={StyleSheet.absoluteFill} pointerEvents="none">
      {tiles.map((t) => (
        <Image
          key={t.key}
          source={{ uri: t.uri }}
          fadeDuration={0}
          style={{
            position: 'absolute',
            left: t.left,
            top: t.top,
            width: TILE_SIZE,
            height: TILE_SIZE,
          }}
          resizeMode="cover"
        />
      ))}
    </View>
  );
});

const StaticRouteLayer = React.memo(function StaticRouteLayer({
  svgLeft,
  svgTop,
  svgW,
  svgH,
  pointsStr,
  startPt,
  destPt,
  hasRoute,
}: {
  svgLeft: number;
  svgTop: number;
  svgW: number;
  svgH: number;
  pointsStr: string;
  startPt: ScreenPoint;
  destPt: ScreenPoint;
  hasRoute: boolean;
}) {
  if (!hasRoute || pointsStr.length === 0) return null;

  return (
    <Svg
      width={svgW}
      height={svgH}
      viewBox={`0 0 ${svgW} ${svgH}`}
      style={{ position: 'absolute', left: svgLeft, top: svgTop }}
      pointerEvents="none"
    >
      {/* Dark halo for legibility over street labels */}
      <Polyline
        points={pointsStr}
        fill="none"
        stroke="rgba(10, 10, 11, 0.78)"
        strokeWidth={5.5}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <Polyline
        points={pointsStr}
        fill="none"
        stroke={COLORS.paper}
        strokeWidth={2.8}
        strokeDasharray="6 5"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <Circle
        cx={startPt.x - svgLeft}
        cy={startPt.y - svgTop}
        r={4.5}
        fill={COLORS.ink}
        stroke={COLORS.paper}
        strokeWidth={2}
      />
      <Circle
        cx={destPt.x - svgLeft}
        cy={destPt.y - svgTop}
        r={7}
        fill="rgba(10, 10, 11, 0.7)"
        stroke={COLORS.paper}
        strokeWidth={2}
      />
      <Circle
        cx={destPt.x - svgLeft}
        cy={destPt.y - svgTop}
        r={2.5}
        fill={COLORS.nothingRed}
      />
    </Svg>
  );
});

/**
 * Isolated 1Hz rider progress overlay: only mounted while MapScreen is active so
 * ride ticks never re-render MonochromeMap, tiles, or hidden tabs.
 */
const RiderProgressLayer = React.memo(function RiderProgressLayer({
  hasRoute,
  worldPts,
  defaultPt,
  svgLeft,
  svgTop,
  svgW,
  svgH,
}: {
  hasRoute: boolean;
  worldPts: ScreenPoint[];
  defaultPt: ScreenPoint;
  svgLeft: number;
  svgTop: number;
  svgW: number;
  svgH: number;
}) {
  const { riderIdx } = useGhostMapNav();
  const safeIdx = hasRoute ? Math.min(riderIdx, worldPts.length - 1) : 0;
  const riderPt = hasRoute ? worldPts[safeIdx] : defaultPt;

  const doneStr = useMemo(() => {
    if (!hasRoute || safeIdx <= 0) return '';
    return buildDecimatedPointsStr(worldPts, svgLeft, svgTop, safeIdx);
  }, [hasRoute, worldPts, safeIdx, svgLeft, svgTop]);

  return (
    <>
      {doneStr.length > 0 && (
        <Svg
          width={svgW}
          height={svgH}
          viewBox={`0 0 ${svgW} ${svgH}`}
          style={{ position: 'absolute', left: svgLeft, top: svgTop }}
          pointerEvents="none"
        >
          <Polyline
            points={doneStr}
            fill="none"
            stroke={COLORS.nothingRed}
            strokeWidth={3.5}
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </Svg>
      )}

      <View
        pointerEvents="none"
        style={[
          styles.riderMarkerWrap,
          {
            transform: [{ translateX: riderPt.x - 14 }, { translateY: riderPt.y - 14 }],
          },
        ]}
      >
        <Svg width={28} height={28} viewBox="0 0 28 28">
          <Circle cx={14} cy={14} r={11} fill="rgba(215, 25, 33, 0.28)" />
          <Path
            d="M 14 7 L 8.5 20 L 14 17 L 19.5 20 Z"
            fill={COLORS.paper}
            stroke={COLORS.ink}
            strokeWidth={1.2}
          />
        </Svg>
      </View>
    </>
  );
});

const CoordPill = React.memo(function CoordPill({
  totalWaypoints,
  distanceM,
}: {
  totalWaypoints: number;
  distanceM: number;
}) {
  const { riderIdx } = useGhostMapNav();
  return (
    <View style={styles.coordPill}>
      <Text style={styles.coordText}>
        {totalWaypoints > 0
          ? `WP ${riderIdx + 1}/${totalWaypoints} // ${(distanceM / 1000).toFixed(1)} KM`
          : 'NO ROUTE // FREE ROAM'}
      </Text>
    </View>
  );
});

/**
 * High-contrast monochrome cycling map using dark Web Mercator street tiles.
 * Panning translates tiles + route via Animated.ValueXY (0 React renders within tile/SVG buffers),
 * tile bounds derive synchronously from the active projection + pan anchor (no stale zoom frame),
 * and 1Hz rider ticks update only RiderProgressLayer & CoordPill while the Map tab is active.
 */
export const MonochromeMap = React.memo(function MonochromeMap({
  route,
  isActive = true,
  height = 260,
  onPanActiveChange,
}: MonochromeMapProps) {
  const [width, setWidth] = useState(340);
  const [zoomOffset, setZoomOffset] = useState(0);
  const [hasPanned, setHasPanned] = useState(false);
  const [tileAnchorPan, setTileAnchorPan] = useState<ScreenPoint>({ x: 0, y: 0 });
  const [svgAnchor, setSvgAnchor] = useState<ScreenPoint>({ x: 0, y: 0 });

  const translateAnim = useRef(new Animated.ValueXY({ x: 0, y: 0 })).current;
  const panRef = useRef<ScreenPoint>({ x: 0, y: 0 });
  const panStartRef = useRef<ScreenPoint>({ x: 0, y: 0 });
  const svgAnchorRef = useRef<ScreenPoint>({ x: 0, y: 0 });
  const hasPannedRef = useRef(false);
  const zoomOffsetRef = useRef(0);
  const onPanActiveRef = useRef(onPanActiveChange);
  onPanActiveRef.current = onPanActiveChange;

  // Precompute normalized Web Mercator coordinates and bounds once per route
  const routeGeo = useMemo(() => {
    const coords = route.coords;
    if (!coords.length) {
      return { norm: [] as ScreenPoint[], minX: 0, maxX: 0, minY: 0, maxY: 0 };
    }
    let minX = Infinity;
    let maxX = -Infinity;
    let minY = Infinity;
    let maxY = -Infinity;
    const norm = new Array<ScreenPoint>(coords.length);
    for (let i = 0; i < coords.length; i++) {
      const nx = lngToNormX(coords[i].lng);
      const ny = latToNormY(coords[i].lat);
      norm[i] = { x: nx, y: ny };
      if (nx < minX) minX = nx;
      if (nx > maxX) maxX = nx;
      if (ny < minY) minY = ny;
      if (ny > maxY) maxY = ny;
    }
    return { norm, minX, maxX, minY, maxY };
  }, [route.coords]);

  // Base projection depends ONLY on route, container size, and zoom — never on pan or riderIdx
  const baseProj = useMemo(() => {
    const { norm, minX, maxX, minY, maxY } = routeGeo;
    const hasRoute = norm.length > 0;
    const effectiveMinX = hasRoute ? minX : lngToNormX(DEFAULT_LNG);
    const effectiveMaxX = hasRoute ? maxX : lngToNormX(DEFAULT_LNG);
    const effectiveMinY = hasRoute ? minY : latToNormY(DEFAULT_LAT);
    const effectiveMaxY = hasRoute ? maxY : latToNormY(DEFAULT_LAT);

    const pad = 34;
    const availW = Math.max(80, width - pad * 2);
    const availH = Math.max(80, height - pad * 2);
    const spanX = Math.max(1e-6, effectiveMaxX - effectiveMinX);
    const spanY = Math.max(1e-6, effectiveMaxY - effectiveMinY);

    let fitZoom = hasRoute ? 16 : 13;
    if (hasRoute) {
      for (let z = 16; z >= 3; z--) {
        const world = TILE_SIZE * 2 ** z;
        if (spanX * world <= availW && spanY * world <= availH) {
          fitZoom = z;
          break;
        }
        fitZoom = z;
      }
    }

    const z = Math.max(3, Math.min(17, fitZoom + zoomOffset));
    const numTiles = 2 ** z;
    const worldSize = TILE_SIZE * numTiles;

    const baseCenterX = ((effectiveMinX + effectiveMaxX) / 2) * worldSize;
    const baseCenterY = ((effectiveMinY + effectiveMaxY) / 2) * worldSize;
    const baseOriginX = baseCenterX - width / 2;
    const baseOriginY = baseCenterY - height / 2;

    const worldPts: ScreenPoint[] = hasRoute
      ? norm.map((n) => ({
          x: n.x * worldSize - baseOriginX,
          y: n.y * worldSize - baseOriginY,
        }))
      : [];

    const defaultPt: ScreenPoint = {
      x: lngToNormX(DEFAULT_LNG) * worldSize - baseOriginX,
      y: latToNormY(DEFAULT_LAT) * worldSize - baseOriginY,
    };

    return {
      hasRoute,
      zoom: z,
      numTiles,
      baseOriginX,
      baseOriginY,
      worldPts,
      defaultPt,
    };
  }, [height, routeGeo, width, zoomOffset]);

  // Derive tile window synchronously from active projection + tileAnchorPan (never stale on zoom/route switch)
  const tileWindow = useMemo(
    () =>
      computeTileWindow(
        baseProj.baseOriginX,
        baseProj.baseOriginY,
        tileAnchorPan.x,
        tileAnchorPan.y,
        width,
        height,
        baseProj.numTiles
      ),
    [baseProj.baseOriginX, baseProj.baseOriginY, baseProj.numTiles, tileAnchorPan.x, tileAnchorPan.y, width, height]
  );

  const baseProjRef = useRef(baseProj);
  baseProjRef.current = baseProj;
  const dimsRef = useRef({ width, height });
  dimsRef.current = { width, height };
  const tileWindowRef = useRef(tileWindow);
  tileWindowRef.current = tileWindow;

  const commitPan = useCallback(
    (next: ScreenPoint, forceSync = false) => {
      panRef.current = next;
      translateAnim.setValue({ x: -next.x, y: -next.y });

      const moved = next.x !== 0 || next.y !== 0;
      if (moved !== hasPannedRef.current) {
        hasPannedRef.current = moved;
        setHasPanned(moved);
      }

      if (forceSync) {
        setTileAnchorPan(next);
        svgAnchorRef.current = next;
        setSvgAnchor(next);
        return;
      }

      const bp = baseProjRef.current;
      const { width: w, height: h } = dimsRef.current;
      const nextWin = computeTileWindow(bp.baseOriginX, bp.baseOriginY, next.x, next.y, w, h, bp.numTiles);
      const prevWin = tileWindowRef.current;
      if (
        nextWin.minTileX !== prevWin.minTileX ||
        nextWin.maxTileX !== prevWin.maxTileX ||
        nextWin.minTileY !== prevWin.minTileY ||
        nextWin.maxTileY !== prevWin.maxTileY
      ) {
        tileWindowRef.current = nextWin;
        setTileAnchorPan(next);
      }

      const anchor = svgAnchorRef.current;
      if (
        Math.abs(next.x - anchor.x) > SVG_PAD * 0.85 ||
        Math.abs(next.y - anchor.y) > SVG_PAD * 0.85
      ) {
        svgAnchorRef.current = next;
        setSvgAnchor(next);
      }
    },
    [translateAnim]
  );

  // Reset pan, zoom & tile anchor when switching to a different route
  useEffect(() => {
    const zero = { x: 0, y: 0 };
    panRef.current = zero;
    svgAnchorRef.current = zero;
    hasPannedRef.current = false;
    zoomOffsetRef.current = 0;
    translateAnim.setValue(zero);
    setZoomOffset(0);
    setHasPanned(false);
    setTileAnchorPan(zero);
    setSvgAnchor(zero);
  }, [route.id, translateAnim]);

  const panResponder = useMemo(
    () =>
      PanResponder.create({
        onStartShouldSetPanResponder: () => true,
        onMoveShouldSetPanResponder: () => true,
        onPanResponderTerminationRequest: () => false,
        onShouldBlockNativeResponder: () => true,
        onPanResponderGrant: () => {
          panStartRef.current = { ...panRef.current };
          onPanActiveRef.current?.(true);
        },
        onPanResponderMove: (_, g) => {
          commitPan(
            {
              x: panStartRef.current.x - g.dx,
              y: panStartRef.current.y - g.dy,
            },
            false
          );
        },
        onPanResponderRelease: () => {
          commitPan(panRef.current, true);
          onPanActiveRef.current?.(false);
        },
        onPanResponderTerminate: () => {
          commitPan(panRef.current, true);
          onPanActiveRef.current?.(false);
        },
      }),
    [commitPan]
  );

  const tiles = useMemo<TileItem[]>(() => {
    const { zoom, numTiles, baseOriginX, baseOriginY } = baseProj;
    const { minTileX, maxTileX, minTileY, maxTileY } = tileWindow;
    const tileList: TileItem[] = [];
    for (let ty = minTileY; ty <= maxTileY; ty++) {
      for (let tx = minTileX; tx <= maxTileX; tx++) {
        const wrappedX = ((tx % numTiles) + numTiles) % numTiles;
        tileList.push({
          key: `${zoom}-${tx}-${ty}`,
          uri: `https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Dark_Gray_Base/MapServer/tile/${zoom}/${ty}/${wrappedX}`,
          left: tx * TILE_SIZE - baseOriginX,
          top: ty * TILE_SIZE - baseOriginY,
        });
      }
    }
    return tileList;
  }, [baseProj, tileWindow]);

  const svgLeft = svgAnchor.x - SVG_PAD;
  const svgTop = svgAnchor.y - SVG_PAD;
  const svgW = width + SVG_PAD * 2;
  const svgH = height + SVG_PAD * 2;

  const { pointsStr, startPt, destPt } = useMemo(() => {
    if (!baseProj.hasRoute) {
      return { pointsStr: '', startPt: baseProj.defaultPt, destPt: baseProj.defaultPt };
    }
    const pts = baseProj.worldPts;
    return {
      pointsStr: buildDecimatedPointsStr(pts, svgLeft, svgTop, pts.length - 1),
      startPt: pts[0],
      destPt: pts[pts.length - 1],
    };
  }, [baseProj, svgLeft, svgTop]);

  const isMoved = hasPanned || zoomOffset !== 0;

  const handleZoomIn = useCallback(() => {
    if (zoomOffsetRef.current >= 3) return;
    const nextZ = zoomOffsetRef.current + 1;
    zoomOffsetRef.current = nextZ;
    setZoomOffset(nextZ);
    commitPan({ x: panRef.current.x * 2, y: panRef.current.y * 2 }, true);
  }, [commitPan]);

  const handleZoomOut = useCallback(() => {
    if (zoomOffsetRef.current <= -3) return;
    const nextZ = zoomOffsetRef.current - 1;
    zoomOffsetRef.current = nextZ;
    setZoomOffset(nextZ);
    commitPan({ x: panRef.current.x / 2, y: panRef.current.y / 2 }, true);
  }, [commitPan]);

  const handleRecenter = useCallback(() => {
    zoomOffsetRef.current = 0;
    setZoomOffset(0);
    commitPan({ x: 0, y: 0 }, true);
  }, [commitPan]);

  const handleLayout = useCallback((e: { nativeEvent: { layout: { width: number } } }) => {
    const nextW = Math.round(e.nativeEvent.layout.width);
    if (nextW > 0) {
      setWidth((prev) => (prev === nextW ? prev : nextW));
    }
  }, []);

  return (
    <View
      style={[styles.container, { height }]}
      {...panResponder.panHandlers}
      onLayout={handleLayout}
    >
      {/* Translated map world: tiles + route + rider move together without React relayout */}
      <Animated.View
        pointerEvents="none"
        style={[
          StyleSheet.absoluteFill,
          {
            transform: [
              { translateX: translateAnim.x },
              { translateY: translateAnim.y },
            ],
          },
        ]}
      >
        <TileLayer tiles={tiles} />

        <StaticRouteLayer
          svgLeft={svgLeft}
          svgTop={svgTop}
          svgW={svgW}
          svgH={svgH}
          pointsStr={pointsStr}
          startPt={startPt}
          destPt={destPt}
          hasRoute={baseProj.hasRoute}
        />

        {isActive && (
          <RiderProgressLayer
            hasRoute={baseProj.hasRoute}
            worldPts={baseProj.worldPts}
            defaultPt={baseProj.defaultPt}
            svgLeft={svgLeft}
            svgTop={svgTop}
            svgW={svgW}
            svgH={svgH}
          />
        )}
      </Animated.View>

      {/* Top-left route source stamp */}
      <View style={styles.badge}>
        <View
          style={[
            styles.dot,
            { backgroundColor: route.source === 'strava' ? COLORS.stravaAccent : COLORS.nothingRed },
          ]}
        />
        <Text style={styles.badgeText}>
          {route.source === 'strava' ? 'STRAVA ROUTE' : 'OSRM CYCLING'} · Z{baseProj.zoom}
        </Text>
      </View>

      {/* Top-right zoom & recenter controls */}
      <View style={styles.zoomControls}>
        <Pressable style={styles.zoomBtn} onPress={handleZoomIn} accessibilityLabel="Zoom in">
          <Text style={styles.zoomBtnText}>+</Text>
        </Pressable>
        <Pressable style={styles.zoomBtn} onPress={handleZoomOut} accessibilityLabel="Zoom out">
          <Text style={styles.zoomBtnText}>−</Text>
        </Pressable>
        {isMoved && (
          <Pressable style={styles.zoomBtn} onPress={handleRecenter} accessibilityLabel="Recenter map">
            <Text style={styles.recenterText}>◎</Text>
          </Pressable>
        )}
      </View>

      {/* Bottom-left coordinate telemetry */}
      {isActive && (
        <CoordPill totalWaypoints={route.coords.length} distanceM={route.distanceM} />
      )}
    </View>
  );
});

const styles = StyleSheet.create({
  container: {
    backgroundColor: '#0E0F12',
    borderWidth: 1.5,
    borderColor: COLORS.carbonBorder,
    borderRadius: 2,
    overflow: 'hidden',
    position: 'relative',
  },
  riderMarkerWrap: {
    position: 'absolute',
    left: 0,
    top: 0,
    width: 28,
    height: 28,
  },
  badge: {
    position: 'absolute',
    top: 10,
    left: 10,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: 'rgba(10, 10, 11, 0.88)',
    borderWidth: 1,
    borderColor: COLORS.carbonBorder,
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 999,
  },
  dot: {
    width: 6,
    height: 6,
    borderRadius: 3,
  },
  badgeText: {
    fontFamily: FONTS.mono,
    fontSize: 9,
    fontWeight: '700',
    letterSpacing: 1.2,
    color: COLORS.paper,
  },
  zoomControls: {
    position: 'absolute',
    top: 10,
    right: 10,
    gap: 4,
  },
  zoomBtn: {
    width: 28,
    height: 28,
    backgroundColor: 'rgba(10, 10, 11, 0.88)',
    borderWidth: 1,
    borderColor: COLORS.carbonBorder,
    alignItems: 'center',
    justifyContent: 'center',
  },
  zoomBtnText: {
    fontFamily: FONTS.mono,
    fontSize: 15,
    fontWeight: '700',
    color: COLORS.paper,
    lineHeight: 17,
  },
  recenterText: {
    fontFamily: FONTS.mono,
    fontSize: 13,
    fontWeight: '700',
    color: COLORS.nothingRed,
    lineHeight: 15,
  },
  coordPill: {
    position: 'absolute',
    bottom: 8,
    left: 10,
    backgroundColor: 'rgba(10, 10, 11, 0.82)',
    paddingHorizontal: 6,
    paddingVertical: 2,
  },
  coordText: {
    fontFamily: FONTS.mono,
    fontSize: 9,
    color: COLORS.paperMuted,
    letterSpacing: 1,
  },
});
