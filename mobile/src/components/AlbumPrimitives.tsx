import React, { useMemo } from 'react';
import { StyleSheet, Text, View, type StyleProp, type ViewStyle } from 'react-native';
import Svg, { Path } from 'react-native-svg';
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
 * Rendered with pure native views (zero SVG overhead).
 */
export const ChamferCard = React.memo(function ChamferCard({
  children,
  variant = 'paper',
  showCornerDot = true,
  dotColor,
  style,
}: ChamferCardProps) {
  const isPaper = variant === 'paper';
  const bg = isPaper ? COLORS.paper : COLORS.carbon;
  const border = isPaper ? COLORS.ink : COLORS.carbonBorder;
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

        {/* Bottom-right 45° chamfer cutout (pure Views, no native SVG canvas) */}
        <View style={styles.chamferCutout} pointerEvents="none">
          <View style={styles.chamferTriangle} />
          <View style={[styles.chamferEdge, { backgroundColor: border }]} />
          {showCornerDot && (
            <View style={[styles.chamferDot, { backgroundColor: resolvedDot }]} />
          )}
        </View>
      </View>
    </View>
  );
});

interface GhostMascotProps {
  size?: number;
  inverted?: boolean;
  dotted?: boolean;
}

/**
 * Hand-drawn ink ghost blending the Ghost Map identity with the album cover's ghost.
 */
export const GhostMascot = React.memo(function GhostMascot({
  size = 44,
  inverted = false,
  dotted = false,
}: GhostMascotProps) {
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
});

interface BarcodeStripProps {
  code?: string;
  color?: string;
  width?: number;
  height?: number;
}

const BARCODE_WEIGHTS = [2, 1, 3, 1, 2, 2, 1, 4, 1, 1, 3, 2, 1, 2, 1, 3, 1, 2, 2, 1, 3, 1, 2] as const;

/**
 * Crisp EAN-style barcode referencing the album cover's top-right barcode stamp.
 * Rendered with pure native views instead of SVG rectangles.
 */
export const BarcodeStrip = React.memo(function BarcodeStrip({
  code = '6000980911046',
  color = COLORS.ink,
  width = 110,
  height = 24,
}: BarcodeStripProps) {
  const segments = useMemo(() => {
    const out: Array<{ left: number; barW: number }> = [];
    let cursor = 0;
    for (let idx = 0; idx < BARCODE_WEIGHTS.length; idx++) {
      const w = BARCODE_WEIGHTS[idx];
      if (cursor > width) break;
      out.push({ left: cursor, barW: w * 1.4 });
      cursor += w * 2.1 + 2.2;
    }
    return out;
  }, [width]);

  return (
    <View style={styles.barcodeContainer}>
      <View style={{ width, height, position: 'relative', overflow: 'hidden' }}>
        {segments.map((seg, idx) => (
          <View
            key={idx}
            style={{
              position: 'absolute',
              left: seg.left,
              top: 0,
              width: seg.barW,
              height,
              backgroundColor: color,
            }}
          />
        ))}
      </View>
      <Text style={[styles.barcodeText, { color }]}>{code} &gt;</Text>
    </View>
  );
});

interface RegistrationMarkProps {
  label: string;
  active?: boolean;
  dark?: boolean;
}

export const RegistrationMark = React.memo(function RegistrationMark({
  label,
  active = false,
  dark = false,
}: RegistrationMarkProps) {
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
});

export const DottedDivider = React.memo(function DottedDivider({ dark = false }: { dark?: boolean }) {
  return (
    <View
      style={[
        styles.dottedDivider,
        { borderBottomColor: dark ? COLORS.carbonBorder : COLORS.paperBorder },
      ]}
    />
  );
});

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
    overflow: 'hidden',
  },
  chamferTriangle: {
    width: 0,
    height: 0,
    borderBottomWidth: 28,
    borderLeftWidth: 28,
    borderBottomColor: COLORS.ink,
    borderLeftColor: 'transparent',
  },
  chamferEdge: {
    position: 'absolute',
    width: 40,
    height: 1.3,
    left: -6,
    top: 13.35,
    transform: [{ rotate: '-45deg' }],
  },
  chamferDot: {
    position: 'absolute',
    right: 3,
    bottom: 3,
    width: 8,
    height: 8,
    borderRadius: 4,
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
