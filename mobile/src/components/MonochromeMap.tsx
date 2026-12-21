import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Image, PanResponder, Pressable, StyleSheet, Text, View } from 'react-native';
import Svg, { Circle, Path, Polyline } from 'react-native-svg';
import type { CyclingRoute } from '../services/routing';
import { COLORS, FONTS } from '../theme/tokens';

interface MonochromeMapProps {
  route: CyclingRoute;
  riderIdx: number;
  height?: number;
  onPanActiveChange?: (active: boolean) => void;
}

const TILE_SIZE = 256;

function lngToNormX(lng: number): number {
  return (lng + 180) / 360;
}

function latToNormY(lat: number): number {
  const clamped = Math.max(-85.0511, Math.min(85.0511, lat));
  const rad = (clamped * Math.PI) / 180;
  return (1 - Math.log(Math.tan(rad) + 1 / Math.cos(rad)) / Math.PI) / 2;
}

/**
 * High-contrast monochrome cycling map using CartoDB Dark Matter tiles
 * projected in Web Mercator so the route aligns with real streets.
 */
export const MonochromeMap = React.memo(function MonochromeMap({
  route,
  riderIdx,
  height = 260,
  onPanActiveChange,
}: MonochromeMapProps) {
  const [width, setWidth] = useState(340);
  const [zoomOffset, setZoomOffset] = useState(0);
  const [panOffset, setPanOffset] = useState({ x: 0, y: 0 });
  const panRef = useRef({ x: 0, y: 0 });
  const panStartRef = useRef({ x: 0, y: 0 });
  const rafRef = useRef<number | null>(null);
  const onPanActiveRef = useRef(onPanActiveChange);
  onPanActiveRef.current = onPanActiveChange;

  const updatePan = (next: { x: number; y: number }, immediate = false) => {
    panRef.current = next;
    if (immediate) {
      if (rafRef.current !== null) {
        cancelAnimationFrame(rafRef.current);
        rafRef.current = null;
      }
      setPanOffset(next);
      return;
    }
    if (rafRef.current === null) {
      rafRef.current = requestAnimationFrame(() => {
        rafRef.current = null;
        setPanOffset(panRef.current);
      });
    }
  };

  // Precompute normalized Web Mercator coordinates and bounds once per route
  const routeGeo = useMemo(() => {
    const coords = route.coords;
    if (!coords.length) {
      return { norm: [] as Array<{ x: number; y: number }>, minX: 0, maxX: 0, minY: 0, maxY: 0 };
    }
    let minX = Infinity;
    let maxX = -Infinity;
    let minY = Infinity;
    let maxY = -Infinity;
    const norm = new Array<{ x: number; y: number }>(coords.length);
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

  // Reset pan & zoom when switching to a different route
  useEffect(() => {
    updatePan({ x: 0, y: 0 }, true);
    setZoomOffset(0);
    return () => {
      if (rafRef.current !== null) cancelAnimationFrame(rafRef.current);
    };
  }, [route.id]);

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
          updatePan({
            x: panStartRef.current.x - g.dx,
            y: panStartRef.current.y - g.dy,
          });
        },
        onPanResponderRelease: () => {
          onPanActiveRef.current?.(false);
        },
        onPanResponderTerminate: () => {
          onPanActiveRef.current?.(false);
        },
      }),
    []
  );

  const isMoved = panOffset.x !== 0 || panOffset.y !== 0 || zoomOffset !== 0;

  const { tiles, pointsStr, doneStr, riderPt, destPt, startPt, zoom } = useMemo(() => {
    const { norm, minX, maxX, minY, maxY } = routeGeo;
    const hasRoute = norm.length > 0;
    const defaultLat = -23.5874;
    const defaultLng = -46.6576;
    const effectiveMinX = hasRoute ? minX : lngToNormX(defaultLng);
    const effectiveMaxX = hasRoute ? maxX : lngToNormX(defaultLng);
    const effectiveMinY = hasRoute ? minY : latToNormY(defaultLat);
    const effectiveMaxY = hasRoute ? maxY : latToNormY(defaultLat);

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

    const centerX = ((effectiveMinX + effectiveMaxX) / 2) * worldSize + panOffset.x;
    const centerY = ((effectiveMinY + effectiveMaxY) / 2) * worldSize + panOffset.y;
    const originX = centerX - width / 2;
    const originY = centerY - height / 2;

    const minTileX = Math.floor(originX / TILE_SIZE);
    const maxTileX = Math.floor((originX + width) / TILE_SIZE);
    const minTileY = Math.max(0, Math.floor(originY / TILE_SIZE));
    const maxTileY = Math.min(numTiles - 1, Math.floor((originY + height) / TILE_SIZE));

    const tileList: Array<{ key: string; uri: string; left: number; top: number }> = [];
    for (let ty = minTileY; ty <= maxTileY; ty++) {
      for (let tx = minTileX; tx <= maxTileX; tx++) {
        const wrappedX = ((tx % numTiles) + numTiles) % numTiles;
        tileList.push({
          key: `${z}-${tx}-${ty}`,
          uri: `https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Dark_Gray_Base/MapServer/tile/${z}/${ty}/${wrappedX}`,
          left: tx * TILE_SIZE - originX,
          top: ty * TILE_SIZE - originY,
        });
      }
    }

    if (!hasRoute) {
      const centerPt = {
        x: lngToNormX(defaultLng) * worldSize - originX,
        y: latToNormY(defaultLat) * worldSize - originY,
      };
      return {
        tiles: tileList,
        pointsStr: '',
        doneStr: '',
        riderPt: centerPt,
        destPt: centerPt,
        startPt: centerPt,
        zoom: z,
      };
    }

    const pts = norm.map((n) => ({
      x: n.x * worldSize - originX,
      y: n.y * worldSize - originY,
    }));
    const safeIdx = Math.min(riderIdx, pts.length - 1);

    return {
      tiles: tileList,
      pointsStr: pts.map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' '),
      doneStr: pts
        .slice(0, safeIdx + 1)
        .map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`)
        .join(' '),
      riderPt: pts[safeIdx],
      destPt: pts[pts.length - 1],
      startPt: pts[0],
      zoom: z,
    };
  }, [height, panOffset.x, panOffset.y, riderIdx, routeGeo, width, zoomOffset]);

  return (
    <View
      style={[styles.container, { height }]}
      {...panResponder.panHandlers}
      onLayout={(e) => {
        const nextW = Math.round(e.nativeEvent.layout.width);
        if (nextW > 0 && nextW !== width) setWidth(nextW);
      }}
    >
      {/* Esri Dark Gray Canvas street tiles (keyless, dark monochrome) */}
      <View style={StyleSheet.absoluteFill} pointerEvents="none">
        {tiles.map((t) => (
          <Image
            key={t.key}
            source={{ uri: t.uri }}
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

      {/* Route overlay in exact Web Mercator coordinates */}
      <Svg
        width={width}
        height={height}
        viewBox={`0 0 ${width} ${height}`}
        style={StyleSheet.absoluteFill}
        pointerEvents="none"
      >
        {/* Remaining route with dark halo for legibility over street labels */}
        {pointsStr.length > 0 && (
          <>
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
          </>
        )}

        {/* Completed solid trail */}
        {doneStr.length > 0 && (
          <Polyline
            points={doneStr}
            fill="none"
            stroke={COLORS.nothingRed}
            strokeWidth={3.5}
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        )}

        {/* Origin & destination markers (only when a route is active) */}
        {route.coords.length > 0 && (
          <>
            <Circle cx={startPt.x} cy={startPt.y} r={4.5} fill={COLORS.ink} stroke={COLORS.paper} strokeWidth={2} />
            <Circle cx={destPt.x} cy={destPt.y} r={7} fill="rgba(10, 10, 11, 0.7)" stroke={COLORS.paper} strokeWidth={2} />
            <Circle cx={destPt.x} cy={destPt.y} r={2.5} fill={COLORS.nothingRed} />
          </>
        )}

        {/* Rider pulse & chevron */}
        <Circle cx={riderPt.x} cy={riderPt.y} r={11} fill="rgba(215, 25, 33, 0.28)" />
        <Path
          d={`M ${riderPt.x} ${riderPt.y - 7} L ${riderPt.x - 5.5} ${riderPt.y + 6} L ${riderPt.x} ${riderPt.y + 3} L ${riderPt.x + 5.5} ${riderPt.y + 6} Z`}
          fill={COLORS.paper}
          stroke={COLORS.ink}
          strokeWidth={1.2}
        />
      </Svg>

      {/* Top-left route source stamp */}
      <View style={styles.badge}>
        <View
          style={[
            styles.dot,
            { backgroundColor: route.source === 'strava' ? COLORS.stravaAccent : COLORS.nothingRed },
          ]}
        />
        <Text style={styles.badgeText}>
          {route.source === 'strava' ? 'STRAVA ROUTE' : 'OSRM CYCLING'} · Z{zoom}
        </Text>
      </View>

      {/* Top-right zoom & recenter controls */}
      <View style={styles.zoomControls}>
        <Pressable
          style={styles.zoomBtn}
          onPress={() => {
            setZoomOffset((z) => {
              if (z >= 3) return z;
              updatePan({ x: panRef.current.x * 2, y: panRef.current.y * 2 });
              return z + 1;
            });
          }}
          accessibilityLabel="Zoom in"
        >
          <Text style={styles.zoomBtnText}>+</Text>
        </Pressable>
        <Pressable
          style={styles.zoomBtn}
          onPress={() => {
            setZoomOffset((z) => {
              if (z <= -3) return z;
              updatePan({ x: panRef.current.x / 2, y: panRef.current.y / 2 });
              return z - 1;
            });
          }}
          accessibilityLabel="Zoom out"
        >
          <Text style={styles.zoomBtnText}>−</Text>
        </Pressable>
        {isMoved && (
          <Pressable
            style={styles.zoomBtn}
            onPress={() => {
              updatePan({ x: 0, y: 0 });
              setZoomOffset(0);
            }}
            accessibilityLabel="Recenter map"
          >
            <Text style={styles.recenterText}>◎</Text>
          </Pressable>
        )}
      </View>

      {/* Bottom-left coordinate telemetry */}
      <View style={styles.coordPill}>
        <Text style={styles.coordText}>
          {route.coords.length > 0
            ? `WP ${riderIdx + 1}/${route.coords.length} // ${(route.distanceM / 1000).toFixed(1)} KM`
            : 'NO ROUTE // FREE ROAM'}
        </Text>
      </View>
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
