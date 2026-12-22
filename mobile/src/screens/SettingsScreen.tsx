import React from 'react';
import { Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import {
  BarcodeStrip,
  ChamferCard,
  DottedDivider,
  GhostMascot,
  RegistrationMark,
} from '../components/AlbumPrimitives';
import { useGhostMapActions, useGhostMapSettings } from '../context/GhostMapContext';
import { COLORS, FONTS } from '../theme/tokens';

export const SettingsScreen = React.memo(function SettingsScreen() {
  const settings = useGhostMapSettings();
  const { updateSettings } = useGhostMapActions();

  return (
    <ScrollView
      style={styles.screen}
      contentContainerStyle={styles.content}
      showsVerticalScrollIndicator={false}
    >
      {/* Strava API Credentials */}
      <ChamferCard variant="paper" dotColor={COLORS.stravaAccent}>
        <RegistrationMark label="STRAVA API V3 OAUTH" active />
        <Text style={styles.hint}>
          Create an app at strava.com/settings/api and set callback domain to ghostmap.
        </Text>

        <Text style={styles.inputLabel}>CLIENT ID</Text>
        <TextInput
          value={settings.clientId}
          onChangeText={(clientId) => updateSettings({ clientId })}
          placeholder="e.g. 123456"
          placeholderTextColor={COLORS.ash}
          style={styles.input}
        />

        <Text style={styles.inputLabel}>CLIENT SECRET</Text>
        <TextInput
          value={settings.clientSecret}
          onChangeText={(clientSecret) => updateSettings({ clientSecret })}
          placeholder="••••••••••••••••"
          placeholderTextColor={COLORS.ash}
          secureTextEntry
          style={styles.input}
        />

        <Text style={styles.redirectNote}>REDIRECT URI: ghostmap://strava-callback</Text>
      </ChamferCard>

      {/* Navigation & BLE Preferences */}
      <ChamferCard variant="carbon" dotColor={COLORS.paper}>
        <RegistrationMark label="TELEMETRY & UNITS" dark />

        <View style={styles.row}>
          <Text style={styles.rowLabel}>DISTANCE UNITS</Text>
          <View style={styles.segRow}>
            {(['km', 'mi'] as const).map((u) => (
              <Pressable
                key={u}
                style={[styles.segBtn, settings.units === u && styles.segBtnActive]}
                onPress={() => updateSettings({ units: u })}
              >
                <Text style={[styles.segText, settings.units === u && styles.segTextActive]}>
                  {u.toUpperCase()}
                </Text>
              </Pressable>
            ))}
          </View>
        </View>

        <DottedDivider dark />

        <View style={styles.row}>
          <Text style={styles.rowLabel}>BLE REFRESH RATE</Text>
          <View style={styles.segRow}>
            {([1, 0.5] as const).map((hz) => (
              <Pressable
                key={hz}
                style={[styles.segBtn, settings.refreshHz === hz && styles.segBtnActive]}
                onPress={() => updateSettings({ refreshHz: hz })}
              >
                <Text style={[styles.segText, settings.refreshHz === hz && styles.segTextActive]}>
                  {hz} HZ
                </Text>
              </Pressable>
            ))}
          </View>
        </View>
      </ChamferCard>

      {/* Aesthetic & Firmware Info */}
      <View style={styles.footerCard}>
        <GhostMascot size={32} inverted dotted />
        <View style={styles.footerTextWrap}>
          <Text style={styles.footerTitle}>GHOST MAP COMPANION v1.0</Text>
          <Text style={styles.footerSub}>NOTHING OS × MONOCHROME INK EDITION</Text>
        </View>
        <BarcodeStrip code="6000980911046" color={COLORS.ash} width={76} height={18} />
      </View>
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
  hint: {
    fontFamily: FONTS.mono,
    fontSize: 10,
    color: COLORS.ashDark,
    marginTop: 8,
    lineHeight: 15,
  },
  inputLabel: {
    fontFamily: FONTS.mono,
    fontSize: 9,
    fontWeight: '700',
    letterSpacing: 1.2,
    color: COLORS.inkText,
    marginTop: 12,
    marginBottom: 4,
  },
  input: {
    backgroundColor: COLORS.paperMuted,
    borderWidth: 1,
    borderColor: COLORS.ink,
    paddingHorizontal: 10,
    paddingVertical: 8,
    fontFamily: FONTS.mono,
    fontSize: 12,
    color: COLORS.inkText,
  },
  redirectNote: {
    fontFamily: FONTS.mono,
    fontSize: 9,
    color: COLORS.ashDark,
    marginTop: 10,
  },
  row: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginTop: 12,
  },
  rowLabel: {
    fontFamily: FONTS.mono,
    fontSize: 11,
    fontWeight: '700',
    color: COLORS.paperText,
    letterSpacing: 1,
  },
  segRow: {
    flexDirection: 'row',
    gap: 6,
  },
  segBtn: {
    borderWidth: 1,
    borderColor: COLORS.carbonBorder,
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 999,
  },
  segBtnActive: {
    backgroundColor: COLORS.paper,
    borderColor: COLORS.paper,
  },
  segText: {
    fontFamily: FONTS.mono,
    fontSize: 10,
    fontWeight: '700',
    color: COLORS.paperText,
  },
  segTextActive: {
    color: COLORS.inkText,
  },
  footerCard: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    padding: 14,
    borderWidth: 1,
    borderColor: COLORS.carbonBorder,
    backgroundColor: COLORS.carbon,
    gap: 10,
  },
  footerTextWrap: {
    flex: 1,
  },
  footerTitle: {
    fontFamily: FONTS.mono,
    fontSize: 11,
    fontWeight: '700',
    color: COLORS.paperText,
  },
  footerSub: {
    fontFamily: FONTS.mono,
    fontSize: 9,
    color: COLORS.ash,
    marginTop: 2,
  },
});
