import React, { useMemo } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import Svg, { Circle, Path, Polyline } from 'react-native-svg';
import type { NavPacket } from '../services/bleProtocol';
import { COLORS, FONTS } from '../theme/tokens';

interface EInkPreviewProps {
  pkt: NavPacket;
  headingDeg: number;
  invert?: boolean;
  size?: number;
}

const BATTERY_SLOTS = [0, 1, 2, 3] as const;

/**
 * Live 200x200 1-Bit E-Ink / IPS Display Simulator mirroring the ESP32 screen.
 */
export const EInkPreview = React.memo(function EInkPreview({
  pkt,
  headingDeg,
  invert = false,
  size = 200,
}: EInkPreviewProps) {
  const bg = invert ? '#0D0E11' : COLORS.paper;
  const fg = invert ? COLORS.paper : COLORS.ink;
  const glyphActive = pkt.g > 0;

  const rad = (headingDeg * Math.PI) / 180;
  const northAngle = -Math.PI / 2 - rad;
  const nx = 100 + Math.cos(northAngle) * 72;
  const ny = 112 + Math.sin(northAngle) * 72;

  const polylinePoints = useMemo(() => {
    if (pkt.p.length < 2) return '';
    return pkt.p.map(([x, y]) => `${x},${y}`).join(' ');
  }, [pkt.p]);

  const distText = pkt.d >= 1000 ? `${(pkt.d / 1000).toFixed(1)}KM` : `${pkt.d}M`;
  const bars = Math.max(0, Math.min(4, Math.floor(pkt.b / 25)));

  const renderTurnArrow = () => {
    if (pkt.t === 'R' || pkt.t === 'SR') {
      return <Path d="M16 28 L16 14 L26 14 M22 9 L28 14 L22 19" stroke={fg} strokeWidth={3} fill="none" strokeLinecap="square" />;
    }
    if (pkt.t === 'L' || pkt.t === 'SL') {
      return <Path d="M24 28 L24 14 L14 14 M18 9 L12 14 L18 19" stroke={fg} strokeWidth={3} fill="none" strokeLinecap="square" />;
    }
    if (pkt.t === 'F') {
      return (
        <>
          <Circle cx={20} cy={18} r={7} stroke={fg} strokeWidth={2.5} fill="none" />
          <Circle cx={20} cy={18} r={3} fill={fg} />
        </>
      );
    }
    return <Path d="M20 28 L20 11 M15 16 L20 10 L25 16" stroke={fg} strokeWidth={3} fill="none" strokeLinecap="square" />;
  };

  return (
    <View style={[styles.chassis, glyphActive && styles.glyphGlow]}>
      <View style={[styles.bezel, { width: size + 16, height: size + 16 }]}>
        <View style={[styles.screen, { width: size, height: size, backgroundColor: bg }]}>
          <Svg width={size} height={size} viewBox="0 0 200 200">
            {/* Radar outer ring */}
            <Circle
              cx={100}
              cy={112}
              r={72}
              stroke={fg}
              strokeWidth={1.5}
              strokeDasharray="3 3"
              fill="none"
            />

            {/* Dotted route polyline */}
            {polylinePoints.length > 0 && (
              <Polyline
                points={polylinePoints}
                fill="none"
                stroke={fg}
                strokeWidth={3.5}
                strokeDasharray="5 5"
                strokeLinecap="round"
              />
            )}

            {/* North badge on rim */}
            <Circle cx={nx} cy={ny} r={8} fill={fg} />

            {/* Rider chevron */}
            <Path
              d="M100 104 L91 124 L100 119 L109 124 Z"
              fill={fg}
              stroke={bg}
              strokeWidth={2}
            />

            {/* Turn icon */}
            {renderTurnArrow()}

            {/* Battery dots bottom right */}
            {BATTERY_SLOTS.map((i) => (
              <Circle
                key={i}
                cx={162 + i * 9}
                cy={190}
                r={2.6}
                stroke={fg}
                strokeWidth={1.5}
                fill={i < bars ? fg : 'none'}
              />
            ))}
          </Svg>

          {/* Crisp monospace HUD overlays */}
          <Text style={[styles.distLabel, { color: fg }]}>{distText}</Text>
          <Text style={[styles.speedLabel, { color: fg }]}>{pkt.s} KM/H</Text>
          <Text style={[styles.modeTag, { color: fg }]}>
            {pkt.g > 0 ? `GLYPH:${pkt.g}` : '1-BIT'}
          </Text>
        </View>
      </View>
    </View>
  );
});

const styles = StyleSheet.create({
  chassis: {
    padding: 8,
    borderRadius: 18,
    backgroundColor: COLORS.carbonElevated,
    borderWidth: 1.5,
    borderColor: COLORS.carbonBorder,
    alignItems: 'center',
    justifyContent: 'center',
  },
  glyphGlow: {
    borderColor: COLORS.glyphWhite,
    shadowColor: COLORS.glyphWhite,
    shadowOpacity: 0.55,
    shadowRadius: 14,
    elevation: 8,
  },
  bezel: {
    backgroundColor: '#050506',
    borderRadius: 10,
    padding: 8,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: '#25272E',
  },
  screen: {
    borderRadius: 4,
    overflow: 'hidden',
    position: 'relative',
  },
  distLabel: {
    position: 'absolute',
    top: 10,
    left: 38,
    fontFamily: FONTS.mono,
    fontSize: 16,
    fontWeight: '700',
    letterSpacing: 1,
  },
  speedLabel: {
    position: 'absolute',
    bottom: 6,
    left: 8,
    fontFamily: FONTS.mono,
    fontSize: 10,
    fontWeight: '700',
  },
  modeTag: {
    position: 'absolute',
    top: 12,
    right: 8,
    fontFamily: FONTS.mono,
    fontSize: 9,
    fontWeight: '700',
    letterSpacing: 1,
  },
});
