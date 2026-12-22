import React from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import {
  ChamferCard,
  DottedDivider,
  RegistrationMark,
} from '../components/AlbumPrimitives';
import { EInkPreview } from '../components/EInkPreview';
import {
  useFrameStreamStats,
  useGhostMapActions,
  useGhostMapBle,
  useGhostMapNav,
} from '../context/GhostMapContext';
import type { GlyphMode } from '../services/bleProtocol';
import { COLORS, FONTS } from '../theme/tokens';

const GLYPH_MODES: Array<{ label: string; value: GlyphMode | null }> = [
  { label: 'AUTO', value: null },
  { label: 'OFF', value: 0 },
  { label: 'PULSE', value: 1 },
  { label: 'RAPID', value: 2 },
  { label: 'DONE', value: 3 },
];

export const DeviceScreen = React.memo(function DeviceScreen() {
  const { bleState, invertDisplay, glyphOverride, bleLogs } = useGhostMapBle();
  const { navPacket, headingDeg } = useGhostMapNav();
  const {
    connectBle,
    disconnectBle,
    toggleInvertDisplay,
    triggerGlyphTest,
    streamCurrentFrame,
  } = useGhostMapActions();
  const lastFrameStats = useFrameStreamStats();

  return (
    <ScrollView
      style={styles.screen}
      contentContainerStyle={styles.content}
      showsVerticalScrollIndicator={false}
    >
      {/* Live 200x200 1-Bit E-Ink Hardware Mirror */}
      <ChamferCard variant="carbon" dotColor={bleState === 'disconnected' ? COLORS.ash : COLORS.nothingRed}>
        <View style={styles.headerRow}>
          <RegistrationMark
            label={`ESP32-C3 // ${bleState.toUpperCase()}`}
            dark
            active={bleState !== 'disconnected'}
          />
          <Text style={styles.hwSpec}>200×200 1-BIT</Text>
        </View>

        <View style={styles.previewWrap}>
          <EInkPreview pkt={navPacket} headingDeg={headingDeg} invert={invertDisplay} size={200} />
        </View>

        {/* BLE Connection Controls */}
        <View style={styles.btnRow}>
          {bleState === 'disconnected' ? (
            <>
              <Pressable style={styles.primaryBtn} onPress={() => connectBle(false)}>
                <Text style={styles.primaryBtnText}>SCAN BLE</Text>
              </Pressable>
              <Pressable style={styles.ghostBtn} onPress={() => connectBle(true)}>
                <Text style={styles.ghostBtnText}>SIMULATE</Text>
              </Pressable>
            </>
          ) : (
            <>
              <Pressable style={styles.primaryBtn} onPress={streamCurrentFrame}>
                <Text style={styles.primaryBtnText}>PUSH 1-BIT FRAME</Text>
              </Pressable>
              <Pressable style={styles.ghostBtn} onPress={disconnectBle}>
                <Text style={styles.ghostBtnText}>DISCONNECT</Text>
              </Pressable>
            </>
          )}
        </View>
      </ChamferCard>

      {/* Display & Glyph LED Controls */}
      <ChamferCard variant="paper" dotColor={COLORS.ink}>
        <RegistrationMark label="DISPLAY & GLYPH LED" />

        <View style={styles.settingRow}>
          <View>
            <Text style={styles.settingTitle}>PANEL POLARITY</Text>
            <Text style={styles.settingSub}>
              {invertDisplay ? '2.0" IPS LCD (DARK INVERT)' : '1.54" E-PAPER (MATTE LIGHT)'}
            </Text>
          </View>
          <Pressable style={styles.inkPill} onPress={toggleInvertDisplay}>
            <Text style={styles.inkPillText}>INVERT</Text>
          </Pressable>
        </View>

        <DottedDivider />

        <Text style={styles.settingTitle}>GLYPH LED TEST MODE</Text>
        <View style={styles.glyphRow}>
          {GLYPH_MODES.map((m) => {
            const active = glyphOverride === m.value;
            return (
              <Pressable
                key={m.label}
                style={[styles.glyphChip, active && styles.glyphChipActive]}
                onPress={() => triggerGlyphTest(m.value)}
              >
                <Text style={[styles.glyphChipText, active && styles.glyphChipTextActive]}>
                  {m.label}
                </Text>
              </Pressable>
            );
          })}
        </View>
      </ChamferCard>

      {/* RLE Frame Diagnostics & Console */}
      <ChamferCard variant="carbon" showCornerDot={false}>
        <RegistrationMark label="RLE FRAME STREAMER" dark />
        <View style={styles.statsGrid}>
          <View style={styles.statBox}>
            <Text style={styles.statLabel}>RAW</Text>
            <Text style={styles.statVal}>{lastFrameStats.rawBytes}B</Text>
          </View>
          <View style={styles.statBox}>
            <Text style={styles.statLabel}>RLE</Text>
            <Text style={styles.statVal}>{lastFrameStats.rleBytes}B</Text>
          </View>
          <View style={styles.statBox}>
            <Text style={styles.statLabel}>RATIO</Text>
            <Text style={styles.statVal}>{Math.round(lastFrameStats.compressionRatio * 100)}%</Text>
          </View>
          <View style={styles.statBox}>
            <Text style={styles.statLabel}>CHUNKS</Text>
            <Text style={styles.statVal}>{lastFrameStats.chunkCount}</Text>
          </View>
        </View>

        <DottedDivider dark />

        <View style={styles.console}>
          {bleLogs.map((line, i) => (
            <Text key={i} style={styles.consoleLine}>
              {line}
            </Text>
          ))}
        </View>
      </ChamferCard>
    </ScrollView>
  );
});

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: COLORS.ink,
  },
  content: {
    padding: 16,
    gap: 14,
    paddingBottom: 32,
  },
  headerRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  hwSpec: {
    fontFamily: FONTS.mono,
    fontSize: 10,
    color: COLORS.ash,
  },
  previewWrap: {
    alignItems: 'center',
    marginVertical: 16,
  },
  btnRow: {
    flexDirection: 'row',
    gap: 8,
  },
  primaryBtn: {
    flex: 1.3,
    backgroundColor: COLORS.paper,
    paddingVertical: 11,
    borderRadius: 999,
    alignItems: 'center',
  },
  primaryBtnText: {
    fontFamily: FONTS.mono,
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: 1.2,
    color: COLORS.inkText,
  },
  ghostBtn: {
    flex: 1,
    borderWidth: 1,
    borderColor: COLORS.carbonBorder,
    paddingVertical: 11,
    borderRadius: 999,
    alignItems: 'center',
    backgroundColor: COLORS.ink,
  },
  ghostBtnText: {
    fontFamily: FONTS.mono,
    fontSize: 10,
    fontWeight: '700',
    letterSpacing: 1,
    color: COLORS.paperText,
  },
  settingRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginTop: 12,
  },
  settingTitle: {
    fontFamily: FONTS.mono,
    fontSize: 11,
    fontWeight: '700',
    color: COLORS.inkText,
    letterSpacing: 1,
  },
  settingSub: {
    fontFamily: FONTS.mono,
    fontSize: 10,
    color: COLORS.ashDark,
    marginTop: 2,
  },
  inkPill: {
    backgroundColor: COLORS.ink,
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 999,
  },
  inkPillText: {
    fontFamily: FONTS.mono,
    fontSize: 10,
    fontWeight: '700',
    color: COLORS.paper,
    letterSpacing: 1.2,
  },
  glyphRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
    marginTop: 10,
  },
  glyphChip: {
    borderWidth: 1,
    borderColor: COLORS.ink,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 999,
  },
  glyphChipActive: {
    backgroundColor: COLORS.ink,
  },
  glyphChipText: {
    fontFamily: FONTS.mono,
    fontSize: 10,
    fontWeight: '700',
    color: COLORS.inkText,
  },
  glyphChipTextActive: {
    color: COLORS.paper,
  },
  statsGrid: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginTop: 12,
  },
  statBox: {
    alignItems: 'flex-start',
  },
  statLabel: {
    fontFamily: FONTS.mono,
    fontSize: 8,
    color: COLORS.ash,
    letterSpacing: 1.2,
  },
  statVal: {
    fontFamily: FONTS.mono,
    fontSize: 13,
    fontWeight: '700',
    color: COLORS.paperText,
    marginTop: 2,
  },
  console: {
    backgroundColor: COLORS.ink,
    padding: 10,
    borderWidth: 1,
    borderColor: COLORS.carbonBorder,
    gap: 4,
  },
  consoleLine: {
    fontFamily: FONTS.mono,
    fontSize: 9,
    color: COLORS.ash,
  },
});
