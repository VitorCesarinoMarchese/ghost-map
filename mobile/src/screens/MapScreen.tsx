import React, { useState } from 'react';
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import {
  BarcodeStrip,
  ChamferCard,
  DottedDivider,
  GhostMascot,
  RegistrationMark,
} from '../components/AlbumPrimitives';
import { EInkPreview } from '../components/EInkPreview';
import { MonochromeMap } from '../components/MonochromeMap';
import { useGhostMap } from '../context/GhostMapContext';
import { COLORS, FONTS } from '../theme/tokens';

export function MapScreen() {
  const {
    activeRoute,
    riderIdx,
    isRiding,
    headingDeg,
    navPacket,
    streetName,
    bleState,
    invertDisplay,
    searchAndRoute,
    toggleRide,
    resetRide,
    syncRideToStrava,
  } = useGhostMap();

  const [query, setQuery] = useState('');
  const [searching, setSearching] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);

  const handleSearch = async () => {
    if (!query.trim()) return;
    setSearching(true);
    setFeedback(null);
    try {
      const msg = await searchAndRoute(query);
      setFeedback(msg);
    } catch {
      setFeedback('Network error while routing.');
    } finally {
      setSearching(false);
    }
  };

  const handleSyncStrava = async () => {
    const msg = await syncRideToStrava();
    setFeedback(msg);
  };

  const distText = navPacket.d >= 1000 ? `${(navPacket.d / 1000).toFixed(1)} KM` : `${navPacket.d} M`;

  return (
    <ScrollView
      style={styles.screen}
      contentContainerStyle={styles.content}
      showsVerticalScrollIndicator={false}
    >
      {/* Album-cover inspired hero masthead */}
      <ChamferCard variant="paper" dotColor={isRiding ? COLORS.nothingRed : COLORS.paper}>
        <View style={styles.mastheadTop}>
          <View style={styles.titleBlock}>
            <RegistrationMark label={`BLE // ${bleState.toUpperCase()}`} active={bleState !== 'disconnected'} />
            <Text style={styles.heroTitle}>GHOST{'\n'}MAP</Text>
            <Text style={styles.heroSubtitle}>(IN LOVING MEMORY OF GETTING LOST)</Text>
          </View>
          <View style={styles.mastheadRight}>
            <BarcodeStrip code="6000980911046" width={92} height={22} />
            <View style={{ marginTop: 8 }}>
              <GhostMascot size={36} dotted />
            </View>
          </View>
        </View>

        <DottedDivider />

        {/* Destination Search */}
        <View style={styles.searchRow}>
          <TextInput
            value={query}
            onChangeText={setQuery}
            placeholder="SEARCH DESTINATION (OSRM)..."
            placeholderTextColor={COLORS.ash}
            style={styles.searchInput}
            onSubmitEditing={handleSearch}
            returnKeyType="search"
          />
          <Pressable style={styles.inkButton} onPress={handleSearch} disabled={searching}>
            {searching ? (
              <ActivityIndicator size="small" color={COLORS.paper} />
            ) : (
              <Text style={styles.inkButtonText}>ROUTE</Text>
            )}
          </Pressable>
        </View>
        {feedback && <Text style={styles.feedbackText}>■ {feedback}</Text>}
      </ChamferCard>

      {/* Monochrome Route Map */}
      <View style={styles.sectionHeader}>
        <RegistrationMark label={activeRoute.name} dark active={isRiding} />
        <Text style={styles.metaText}>
          {(activeRoute.distanceM / 1000).toFixed(1)} KM · {Math.max(1, Math.round(activeRoute.durationS / 60))} MIN
        </Text>
      </View>
      <MonochromeMap route={activeRoute} riderIdx={riderIdx} height={235} />

      {/* Turn-by-turn + Mini E-Ink Mirror */}
      <ChamferCard variant="carbon" dotColor={COLORS.nothingRed}>
        <View style={styles.hudRow}>
          <View style={styles.hudStats}>
            <Text style={styles.hudEyebrow}>NEXT MANEUVER</Text>
            <Text style={styles.hudBig}>{distText}</Text>
            <Text style={styles.hudStreet} numberOfLines={2}>
              {navPacket.t === 'F' ? 'ARRIVED AT DESTINATION' : `${navPacket.t} — ${streetName}`}
            </Text>

            <View style={styles.telemetryGrid}>
              <View style={styles.telemetryCell}>
                <Text style={styles.telemetryLabel}>SPEED</Text>
                <Text style={styles.telemetryVal}>{navPacket.s} KM/H</Text>
              </View>
              <View style={styles.telemetryCell}>
                <Text style={styles.telemetryLabel}>HDG</Text>
                <Text style={styles.telemetryVal}>{headingDeg}°</Text>
              </View>
            </View>
          </View>

          <EInkPreview pkt={navPacket} headingDeg={headingDeg} invert={invertDisplay} size={118} />
        </View>

        <DottedDivider dark />

        {/* Ride Controls */}
        <View style={styles.controlsRow}>
          <Pressable
            style={[styles.controlBtn, isRiding ? styles.controlBtnDanger : styles.controlBtnPrimary]}
            onPress={toggleRide}
          >
            <Text
              style={[
                styles.controlBtnText,
                isRiding ? styles.controlBtnTextLight : styles.controlBtnTextDark,
              ]}
            >
              {isRiding ? '■ PAUSE RIDE' : '▶ START RIDE'}
            </Text>
          </Pressable>

          <Pressable style={styles.controlBtnGhost} onPress={resetRide}>
            <Text style={styles.controlBtnTextLight}>RESET</Text>
          </Pressable>

          <Pressable style={styles.controlBtnGhost} onPress={handleSyncStrava}>
            <Text style={[styles.controlBtnTextLight, { color: COLORS.stravaAccent }]}>
              ↑ STRAVA
            </Text>
          </Pressable>
        </View>
      </ChamferCard>
    </ScrollView>
  );
}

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
  mastheadTop: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
  },
  titleBlock: {
    flex: 1,
    paddingRight: 8,
  },
  mastheadRight: {
    alignItems: 'flex-end',
  },
  heroTitle: {
    fontFamily: FONTS.display,
    fontSize: 32,
    fontWeight: '900',
    lineHeight: 33,
    letterSpacing: 2,
    color: COLORS.inkText,
    marginTop: 6,
  },
  heroSubtitle: {
    fontFamily: FONTS.mono,
    fontSize: 9,
    color: COLORS.ashDark,
    letterSpacing: 0.8,
    marginTop: 4,
  },
  searchRow: {
    flexDirection: 'row',
    gap: 8,
  },
  searchInput: {
    flex: 1,
    backgroundColor: COLORS.paperMuted,
    borderWidth: 1,
    borderColor: COLORS.ink,
    paddingHorizontal: 10,
    paddingVertical: 8,
    fontFamily: FONTS.mono,
    fontSize: 11,
    color: COLORS.inkText,
  },
  inkButton: {
    backgroundColor: COLORS.ink,
    paddingHorizontal: 14,
    justifyContent: 'center',
    alignItems: 'center',
  },
  inkButtonText: {
    fontFamily: FONTS.mono,
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: 1.4,
    color: COLORS.paper,
  },
  feedbackText: {
    marginTop: 8,
    fontFamily: FONTS.mono,
    fontSize: 10,
    color: COLORS.inkText,
  },
  sectionHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginTop: 2,
  },
  metaText: {
    fontFamily: FONTS.mono,
    fontSize: 10,
    color: COLORS.ash,
  },
  hudRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 12,
  },
  hudStats: {
    flex: 1,
  },
  hudEyebrow: {
    fontFamily: FONTS.mono,
    fontSize: 9,
    color: COLORS.ash,
    letterSpacing: 1.5,
  },
  hudBig: {
    fontFamily: FONTS.display,
    fontSize: 28,
    fontWeight: '900',
    color: COLORS.paperText,
    marginTop: 2,
  },
  hudStreet: {
    fontFamily: FONTS.mono,
    fontSize: 11,
    color: COLORS.paperMuted,
    marginTop: 4,
  },
  telemetryGrid: {
    flexDirection: 'row',
    gap: 12,
    marginTop: 12,
  },
  telemetryCell: {
    borderLeftWidth: 1.5,
    borderLeftColor: COLORS.carbonBorder,
    paddingLeft: 8,
  },
  telemetryLabel: {
    fontFamily: FONTS.mono,
    fontSize: 8,
    color: COLORS.ash,
    letterSpacing: 1.2,
  },
  telemetryVal: {
    fontFamily: FONTS.mono,
    fontSize: 12,
    fontWeight: '700',
    color: COLORS.paperText,
    marginTop: 2,
  },
  controlsRow: {
    flexDirection: 'row',
    gap: 8,
  },
  controlBtn: {
    flex: 1.4,
    paddingVertical: 11,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 999,
  },
  controlBtnPrimary: {
    backgroundColor: COLORS.paper,
  },
  controlBtnDanger: {
    backgroundColor: COLORS.nothingRed,
  },
  controlBtnGhost: {
    flex: 0.9,
    paddingVertical: 11,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 999,
    borderWidth: 1,
    borderColor: COLORS.carbonBorder,
    backgroundColor: COLORS.ink,
  },
  controlBtnText: {
    fontFamily: FONTS.mono,
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: 1.2,
  },
  controlBtnTextDark: {
    color: COLORS.inkText,
  },
  controlBtnTextLight: {
    fontFamily: FONTS.mono,
    fontSize: 10,
    fontWeight: '700',
    letterSpacing: 1,
    color: COLORS.paperText,
  },
});
