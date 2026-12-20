import { Platform } from 'react-native';

export const COLORS = {
  // Album cover outer matte black & Nothing dark chassis
  ink: '#0A0A0B',
  carbon: '#131417',
  carbonElevated: '#1A1C20',
  carbonBorder: '#282B32',

  // Album cover aged bone paper sheet
  paper: '#F1EFE9',
  paperMuted: '#E4E1D8',
  paperBorder: '#CBC7BC',

  // Typography & Ink
  inkText: '#111112',
  paperText: '#F1EFE9',
  ash: '#807E77',
  ashDark: '#55544F',

  // Hardware & Integration Accents (used sparingly)
  nothingRed: '#D71921',
  stravaAccent: '#FC4C02',
  glyphWhite: '#FFFFFF',
} as const;

export const FONTS = {
  mono: Platform.select({
    ios: 'Menlo',
    android: 'monospace',
    default: 'ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace',
  }),
  display: Platform.select({
    ios: 'Courier New',
    android: 'monospace',
    default: 'ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace',
  }),
} as const;

export const SPACING = {
  xs: 4,
  sm: 8,
  md: 12,
  lg: 16,
  xl: 22,
} as const;

export const RADII = {
  sharp: 2,
  card: 4,
  pill: 999,
} as const;
