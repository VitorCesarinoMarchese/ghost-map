import React from 'react';
import { StyleSheet, Text, View, type StyleProp, type ViewStyle } from 'react-native';
import Svg, { Circle, Path, Rect } from 'react-native-svg';
import { COLORS, FONTS } from '../theme/tokens';

interface ChamferCardProps {
  children: React.ReactNode;
  variant?: 'paper' | 'carbon';
  showCornerDot?: boolean;
  dotColor?: string;
  style?: StyleProp<ViewStyle>;
}

/**
 * Signature card inspired by the album cover's chamfered bottom-right frame
 * with the circular registration dot sitting in the negative corner space.
 */
export function ChamferCard({
  children,
  variant = 'paper',
  showCornerDot = true,
  dotColor,
  style,
}: ChamferCardProps) {
  const isPaper = variant === 'paper';
  const bg = isPaper ? COLORS.paper : COLORS.carbon;
  const border = isPaper ? COLORS.ink : COLORS.carbonBorder;
  const cutFill = COLORS.ink;
  const resolvedDot = dotColor ?? (isPaper ? COLORS.paper : COLORS.nothingRed);

  return (
    <View style={[styles.chamferWrapper, style]}>
      <View
        style={[
          styles.chamferBody,
          {
            backgroundColor: bg,
            borderColor: border,
          },
        ]}
      >
        {children}

        {/* Bottom-right 45° chamfer cutout */}
        <View style={styles.chamferCutout} pointerEvents="none">
          <Svg width={28} height={28} viewBox="0 0 28 28">
            <Path d="M28 0 L28 28 L0 28 Z" fill={cutFill} />
            <Path d="M0 28 L28 0" stroke={border} strokeWidth={1.2} />
            {showCornerDot && <Circle cx={21} cy={21} r={4} fill={resolvedDot} />}
          </Svg>
        </View>
      </View>
    </View>
  );
}

interface GhostMascotProps {
  size?: number;
  inverted?: boolean;
  dotted?: boolean;
}

/**
 * Hand-drawn ink ghost blending the Ghost Map identity with the album cover's ghost.
 */
export function GhostMascot({ size = 44, inverted = false, dotted = false }: GhostMascotProps) {
  const fill = inverted ? COLORS.ink : COLORS.paper;
  const stroke = inverted ? COLORS.paper : COLORS.ink;

  return (
    <Svg width={size} height={size * 1.38} viewBox="0 0 100 138">
      <Path
        d="M50 6 C22 6 12 34 12 66 L10 120 C10 128 19 131 26 125 C33 119 41 131 50 128 C59 125 65 117 73 123 C81 129 91 127 90 116 L88 64 C87 30 78 6 50 6 Z"
        fill={fill}
        stroke={stroke}
        strokeWidth={4.5}
        strokeLinecap="round"
        strokeLinejoin="round"
        strokeDasharray={dotted ? '5 4' : undefined}
      />
      {/* Expressive hand-drawn eyes */}
      <Path
        d="M35 42 C33 48 33 54 37 55 C41 55 41 47 39 42 Z"
        fill={stroke}
      />
      <Path
        d="M58 41 C56 47 56 54 61 54 C65 54 65 46 62 41 Z"
        fill={stroke}
      />
    </Svg>
  );
}

interface BarcodeStripProps {
  code?: string;
  color?: string;
  width?: number;
  height?: number;
}

/**
 * Crisp EAN-style barcode referencing the album cover's top-right barcode stamp.
 */
export function BarcodeStrip({
  code = '6000980911046',
  color = COLORS.ink,
  width = 110,
  height = 24,
}: BarcodeStripProps) {
  const bars = [2, 1, 3, 1, 2, 2, 1, 4, 1, 1, 3, 2, 1, 2, 1, 3, 1, 2, 2, 1, 3, 1, 2];
  let cursor = 0;

  return (
    <View style={styles.barcodeContainer}>
      <Svg width={width} height={height} viewBox={`0 0 ${width} ${height}`}>
        {bars.map((w, idx) => {
          const x = cursor;
          cursor += w * 2.1 + 2.2;
          if (x > width) return null;
          return <Rect key={idx} x={x} y={0} width={w * 1.4} height={height} fill={color} />;
        })}
      </Svg>
      <Text style={[styles.barcodeText, { color }]}>{code} &gt;</Text>
    </View>
  );
}

interface RegistrationMarkProps {
  label: string;
  active?: boolean;
  dark?: boolean;
}

export function RegistrationMark({ label, active = false, dark = false }: RegistrationMarkProps) {
  return (
    <View style={styles.regRow}>
      <View
        style={[
          styles.regSquare,
          {
            backgroundColor: active
              ? COLORS.nothingRed
              : dark
                ? COLORS.paper
                : COLORS.ink,
          },
        ]}
      />
      <Text
        style={[
          styles.regLabel,
          { color: dark ? COLORS.paper : COLORS.inkText },
        ]}
      >
        {label}
      </Text>
    </View>
  );
}

export function DottedDivider({ dark = false }: { dark?: boolean }) {
  return (
    <View
      style={[
        styles.dottedDivider,
        { borderBottomColor: dark ? COLORS.carbonBorder : COLORS.paperBorder },
      ]}
    />
  );
}

const styles = StyleSheet.create({
  chamferWrapper: {
    position: 'relative',
  },
  chamferBody: {
    borderWidth: 1.5,
    borderRadius: 2,
    padding: 16,
    position: 'relative',
    overflow: 'hidden',
  },
  chamferCutout: {
    position: 'absolute',
    right: -1,
    bottom: -1,
    width: 28,
    height: 28,
  },
  barcodeContainer: {
    alignItems: 'flex-end',
  },
  barcodeText: {
    fontFamily: FONTS.mono,
    fontSize: 8,
    letterSpacing: 1.4,
    marginTop: 2,
  },
  regRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  regSquare: {
    width: 6,
    height: 6,
  },
  regLabel: {
    fontFamily: FONTS.mono,
    fontSize: 10,
    fontWeight: '700',
    letterSpacing: 1.8,
    textTransform: 'uppercase',
  },
  dottedDivider: {
    borderBottomWidth: 1,
    borderStyle: 'dashed',
    marginVertical: 12,
  },
});
