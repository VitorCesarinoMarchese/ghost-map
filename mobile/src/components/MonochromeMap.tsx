import React, { useMemo } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import Svg, { Circle, Line, Path, Polyline } from 'react-native-svg';
import type { CyclingRoute } from '../services/routing';
import { COLORS, FONTS } from '../theme/tokens';

interface MonochromeMapProps {
  route: CyclingRoute;
  riderIdx: number;
  height?: number;
}

/**
 * High-contrast monochrome cycling map styled with Nothing dot-grid & album ink drafting lines.
 */
export function MonochromeMap({ route, riderIdx, height = 250 }: MonochromeMapProps) {
  const { pointsStr, doneStr, riderPt, destPt, startPt } = useMemo(() => {
    const coords = route.coords;
    if (!coords.length) {
      return {
        pointsStr: '',
        doneStr: '',
        riderPt: { x: 160, y: 120 },
        destPt: { x: 160, y: 120 },
        startPt: { x: 160, y: 120 },
      };
    }

    let minLat = Infinity;
    let maxLat = -Infinity;
    let minLng = Infinity;
    let maxLng = -Infinity;
    for (const c of coords) {
      if (c.lat < minLat) minLat = c.lat;
      if (c.lat > maxLat) maxLat = c.lat;
      if (c.lng < minLng) minLng = c.lng;
      if (c.lng > maxLng) maxLng = c.lng;
    }

    const latSpan = Math.max(0.002, maxLat - minLat);
    const lngSpan = Math.max(0.002, maxLng - minLng);
    const W = 320;
    const H = 220;
    const pad = 28;

    const project = (lat: number, lng: number) => ({
      x: pad + ((lng - minLng) / lngSpan) * (W - pad * 2),
      y: H - pad - ((lat - minLat) / latSpan) * (H - pad * 2),
    });

    const pts = coords.map((c) => project(c.lat, c.lng));
    const safeIdx = Math.min(riderIdx, pts.length - 1);

    return {
      pointsStr: pts.map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' '),
      doneStr: pts
        .slice(0, safeIdx + 1)
        .map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`)
        .join(' '),
      riderPt: pts[safeIdx],
      destPt: pts[pts.length - 1],
      startPt: pts[0],
    };
  }, [route.coords, riderIdx]);

  return (
    <View style={[styles.container, { height }]}>
      <Svg width="100%" height="100%" viewBox="0 0 320 220" preserveAspectRatio="xMidYMid meet">
        {/* Subtle technical grid */}
        {[44, 88, 132, 176].map((y) => (
          <Line
            key={`h-${y}`}
            x1={0}
            y1={y}
            x2={320}
            y2={y}
            stroke="#1F2128"
            strokeWidth={0.8}
            strokeDasharray="2 6"
          />
        ))}
        {[64, 128, 192, 256].map((x) => (
          <Line
            key={`v-${x}`}
            x1={x}
            y1={0}
            x2={x}
            y2={220}
            stroke="#1F2128"
            strokeWidth={0.8}
            strokeDasharray="2 6"
          />
        ))}

        {/* Remaining dotted route */}
        {pointsStr.length > 0 && (
          <Polyline
            points={pointsStr}
            fill="none"
            stroke={COLORS.paper}
            strokeWidth={2.5}
            strokeDasharray="5 6"
            strokeLinecap="round"
          />
        )}

        {/* Completed solid trail */}
        {doneStr.length > 0 && (
          <Polyline
            points={doneStr}
            fill="none"
            stroke={COLORS.nothingRed}
            strokeWidth={3}
            strokeLinecap="round"
          />
        )}

        {/* Origin marker */}
        <Circle cx={startPt.x} cy={startPt.y} r={4} fill={COLORS.ink} stroke={COLORS.paper} strokeWidth={1.8} />

        {/* Destination bullseye */}
        <Circle cx={destPt.x} cy={destPt.y} r={6.5} fill="none" stroke={COLORS.paper} strokeWidth={1.8} />
        <Circle cx={destPt.x} cy={destPt.y} r={2.5} fill={COLORS.paper} />

        {/* Rider pulse & chevron */}
        <Circle cx={riderPt.x} cy={riderPt.y} r={10} fill="rgba(215, 25, 33, 0.22)" />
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
          {route.source === 'strava' ? 'STRAVA ROUTE' : 'OSRM CYCLING'}
        </Text>
      </View>

      {/* Bottom-left coordinate telemetry */}
      <Text style={styles.coordText}>
        WP {riderIdx + 1}/{route.coords.length} // {(route.distanceM / 1000).toFixed(1)} KM
      </Text>
    </View>
  );
}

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
    backgroundColor: 'rgba(10, 10, 11, 0.85)',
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
  coordText: {
    position: 'absolute',
    bottom: 8,
    left: 10,
    fontFamily: FONTS.mono,
    fontSize: 9,
    color: COLORS.ash,
    letterSpacing: 1,
  },
});
