import React, { useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Keyboard,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import {
  ChamferCard,
  DottedDivider,
  GhostMascot,
  RegistrationMark,
} from '../components/AlbumPrimitives';
import { EInkPreview } from '../components/EInkPreview';
import { MonochromeMap } from '../components/MonochromeMap';
import { PaperResultsSheet } from '../components/PaperResultsSheet';
import { useGhostMap } from '../context/GhostMapContext';
import type { GeocodedPlace } from '../services/routing';
import { COLORS, FONTS } from '../theme/tokens';

const QUICK_CATEGORIES = [
  { label: 'CAFE', query: 'cafe' },
  { label: 'PARK', query: 'parque' },
  { label: 'BIKE', query: 'bicicletaria' },
  { label: 'BAKERY', query: 'padaria' },
  { label: 'WATER', query: 'mercado' },
] as const;

export function MapScreen() {
  const {
    activeRoute,
    routeAlternatives,
    riderIdx,
    isRiding,
    headingDeg,
    navPacket,
    streetName,
    bleState,
    invertDisplay,
    searchPlaces,
    routeToPlace,
    selectRoute,
    toggleRide,
    resetRide,
    cancelRoute,
    syncRideToStrava,
  } = useGhostMap();

  const [query, setQuery] = useState('');
  const [searching, setSearching] = useState(false);
  const [routingPlaceId, setRoutingPlaceId] = useState<string | null>(null);
  const [candidates, setCandidates] = useState<GeocodedPlace[]>([]);
  const [searchVersion, setSearchVersion] = useState(0);
  const [statusText, setStatusText] = useState<string | null>(null);
  const [mapPanning, setMapPanning] = useState(false);
  const [activeChip, setActiveChip] = useState<string | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const skipNextAutoSearchRef = useRef(false);

  const closeResultsSheet = () => {
    setCandidates([]);
  };

  const runSearch = async (term: string, dismissKeyboard = true) => {
    const cleaned = term.trim();
    if (!cleaned) return;
    if (dismissKeyboard) Keyboard.dismiss();
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;

    setSearching(true);
    setStatusText(`Searching "${cleaned}" near you...`);
    try {
      const places = await searchPlaces(cleaned, controller.signal);
      if (controller.signal.aborted) return;
      if (!places.length) {
        closeResultsSheet();
        setStatusText(`No places found for "${cleaned}". Try another name.`);
      } else {
        setCandidates(places);
        setSearchVersion((v) => v + 1);
        setStatusText(`${places.length} places near you — tap one to route:`);
      }
    } catch (err) {
      if (err instanceof Error && err.name === 'AbortError') return;
      setStatusText('Network error while searching. Check connection.');
    } finally {
      if (!controller.signal.aborted) setSearching(false);
    }
  };

  // Debounced live autocomplete as the user types (300ms)
  useEffect(() => {
    if (skipNextAutoSearchRef.current) {
      skipNextAutoSearchRef.current = false;
      return;
    }
    const trimmed = query.trim();
    if (trimmed.length < 3) {
      abortRef.current?.abort();
      if (trimmed.length === 0) {
        closeResultsSheet();
        setStatusText(null);
      }
      return;
    }
    const timer = setTimeout(() => {
      runSearch(trimmed, false);
    }, 300);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [query]);

  const handlePickPlace = async (place: GeocodedPlace) => {
    abortRef.current?.abort();
    setRoutingPlaceId(place.id);
    setStatusText(`Calculating cycling route to ${place.name}...`);
    try {
      const msg = await routeToPlace(place);
      skipNextAutoSearchRef.current = true;
      closeResultsSheet();
      setQuery(place.name);
      setStatusText(msg);
    } catch {
      setStatusText('Network error while calculating route.');
    } finally {
      setRoutingPlaceId(null);
    }
  };

  const handleQuickChip = (label: string, term: string) => {
    skipNextAutoSearchRef.current = true;
    setActiveChip(label);
    setQuery(term);
    runSearch(term, true);
  };

  const handleClearSearch = () => {
    abortRef.current?.abort();
    setActiveChip(null);
    setQuery('');
    closeResultsSheet();
    setStatusText(null);
  };

  const handleCancelRoute = () => {
    cancelRoute();
    setActiveChip(null);
    setQuery('');
    closeResultsSheet();
    setStatusText('Route cleared. Search a destination to start.');
  };

  const handleSyncStrava = async () => {
    const msg = await syncRideToStrava();
    setStatusText(msg);
  };

  const hasRoute = activeRoute.coords.length > 0;
  const distText = navPacket.d >= 1000 ? `${(navPacket.d / 1000).toFixed(1)} KM` : `${navPacket.d} M`;

  return (
    <ScrollView
      style={styles.screen}
      contentContainerStyle={styles.content}
      showsVerticalScrollIndicator={false}
      scrollEnabled={!mapPanning}
      keyboardShouldPersistTaps="handled"
    >
      {/* Compact Top Bar */}
      <View style={styles.topBar}>
        <View style={styles.brandRow}>
          <GhostMascot size={22} />
          <Text style={styles.brandTitle}>GHOST MAP</Text>
        </View>
        <View style={styles.blePill}>
          <View
            style={[
              styles.bleDot,
              { backgroundColor: bleState === 'disconnected' ? COLORS.ash : COLORS.nothingRed },
            ]}
          />
          <Text style={styles.bleText}>BLE · {bleState.toUpperCase()}</Text>
        </View>
      </View>

      {/* Focused Location Search Card + Overlaid Field-Notebook Results Sheet */}
      <View style={styles.searchOverlayAnchor}>
        <ChamferCard variant="paper" dotColor={searching ? COLORS.nothingRed : COLORS.ink}>
          <Text style={styles.searchLabel}>WHERE TO?</Text>
          <View style={styles.searchRow}>
            <View style={styles.inputWrap}>
              <TextInput
                value={query}
                onChangeText={(text) => {
                  setActiveChip(null);
                  setQuery(text);
                }}
                placeholder="Cafe, park, address..."
                placeholderTextColor={COLORS.ashDark}
                style={styles.searchInput}
                onSubmitEditing={() => runSearch(query)}
                returnKeyType="search"
              />
              {query.length > 0 && (
                <Pressable style={styles.clearBtn} onPress={handleClearSearch} hitSlop={8}>
                  <Text style={styles.clearBtnText}>✕</Text>
                </Pressable>
              )}
            </View>
            <Pressable
              style={styles.searchBtn}
              onPress={() => runSearch(query)}
              disabled={searching}
            >
              {searching ? (
                <ActivityIndicator size="small" color={COLORS.paper} />
              ) : (
                <Text style={styles.searchBtnText}>SEARCH</Text>
              )}
            </Pressable>
          </View>

          {/* Quick Nearby Category Chips */}
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.chipsRow}
          >
            {QUICK_CATEGORIES.map((cat) => {
              const isSelected = activeChip === cat.label;
              return (
                <Pressable
                  key={cat.label}
                  style={({ pressed }) => [
                    styles.chip,
                    isSelected && styles.chipActive,
                    pressed && styles.chipPressed,
                  ]}
                  onPress={() => handleQuickChip(cat.label, cat.query)}
                  disabled={searching}
                >
                  {isSelected && <View style={styles.chipActiveDot} />}
                  <Text style={[styles.chipText, isSelected && styles.chipTextActive]}>
                    {cat.label}
                  </Text>
                </Pressable>
              );
            })}
          </ScrollView>

          {/* Clear Status Feedback */}
          {statusText && (
            <View style={styles.statusBanner}>
              <Text style={styles.statusBannerText}>■ {statusText}</Text>
            </View>
          )}
        </ChamferCard>

        <PaperResultsSheet
          results={candidates}
          searchVersion={searchVersion}
          routingPlaceId={routingPlaceId}
          onPickPlace={handlePickPlace}
          onClose={handleClearSearch}
        />
      </View>

      {/* Active Route Header + Cancel */}
      <View style={styles.sectionHeader}>
        <View style={styles.routeTitleWrap}>
          <RegistrationMark label={activeRoute.name} dark active={isRiding} />
        </View>
        <View style={styles.sectionRight}>
          {hasRoute ? (
            <>
              <Text style={styles.metaText}>
                {(activeRoute.distanceM / 1000).toFixed(1)} KM · {Math.max(1, Math.round(activeRoute.durationS / 60))}M
              </Text>
              <Pressable style={styles.cancelRouteBtn} onPress={handleCancelRoute}>
                <Text style={styles.cancelRouteText}>✕ CANCEL</Text>
              </Pressable>
            </>
          ) : (
            <Text style={styles.metaText}>FREE ROAM</Text>
          )}
        </View>
      </View>

      {/* Selectable Route Alternatives */}
      {routeAlternatives.length > 1 && (
        <View style={styles.altRow}>
          {routeAlternatives.map((alt, idx) => {
            const selected = alt.id === activeRoute.id;
            return (
              <Pressable
                key={alt.id}
                style={[styles.altPill, selected && styles.altPillActive]}
                onPress={() => selectRoute(alt)}
              >
                <Text style={[styles.altPillText, selected && styles.altPillTextActive]}>
                  OPT {idx + 1} · {(alt.distanceM / 1000).toFixed(1)} KM · {Math.max(1, Math.round(alt.durationS / 60))}M
                </Text>
              </Pressable>
            );
          })}
        </View>
      )}

      {/* Interactive Dark Street Map */}
      <MonochromeMap
        route={activeRoute}
        riderIdx={riderIdx}
        height={270}
        onPanActiveChange={setMapPanning}
      />

      {/* Turn-by-turn + Mini E-Ink Mirror */}
      <ChamferCard variant="carbon" dotColor={isRiding ? COLORS.nothingRed : COLORS.ash}>
        <View style={styles.hudRow}>
          <View style={styles.hudStats}>
            <Text style={styles.hudEyebrow}>
              {!hasRoute ? 'NO ROUTE ACTIVE' : isRiding ? 'NAVIGATING · NEXT TURN' : 'READY TO RIDE'}
            </Text>
            <Text style={styles.hudBig}>{hasRoute ? distText : '—'}</Text>
            <Text style={styles.hudStreet} numberOfLines={2}>
              {!hasRoute
                ? 'Search a place above or pick a Strava route'
                : navPacket.t === 'F'
                  ? 'ARRIVED AT DESTINATION'
                  : `${navPacket.t} — ${streetName}`}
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

          <EInkPreview pkt={navPacket} headingDeg={headingDeg} invert={invertDisplay} size={114} />
        </View>

        <DottedDivider dark />

        {/* Ride Controls */}
        <View style={styles.controlsRow}>
          <Pressable
            style={[
              styles.controlBtn,
              !hasRoute
                ? styles.controlBtnDisabled
                : isRiding
                  ? styles.controlBtnDanger
                  : styles.controlBtnPrimary,
            ]}
            onPress={toggleRide}
            disabled={!hasRoute}
          >
            <Text
              style={[
                styles.controlBtnText,
                !hasRoute || isRiding ? styles.controlBtnTextLight : styles.controlBtnTextDark,
              ]}
            >
              {isRiding ? '■ PAUSE RIDE' : '▶ START RIDE'}
            </Text>
          </Pressable>

          <Pressable style={styles.controlBtnGhost} onPress={resetRide} disabled={!hasRoute}>
            <Text style={styles.controlBtnTextLight}>RESET</Text>
          </Pressable>

          <Pressable style={styles.controlBtnGhost} onPress={handleSyncStrava} disabled={!hasRoute}>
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
    padding: 14,
    gap: 12,
    paddingBottom: 28,
  },
  topBar: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 2,
  },
  brandRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  brandTitle: {
    fontFamily: FONTS.display,
    fontSize: 16,
    fontWeight: '900',
    letterSpacing: 2,
    color: COLORS.paper,
  },
  blePill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: COLORS.carbon,
    borderWidth: 1,
    borderColor: COLORS.carbonBorder,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 999,
  },
  bleDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
  },
  bleText: {
    fontFamily: FONTS.mono,
    fontSize: 9,
    fontWeight: '700',
    letterSpacing: 1,
    color: COLORS.paperMuted,
  },
  searchOverlayAnchor: {
    position: 'relative',
    zIndex: 20,
    elevation: 12,
  },
  searchLabel: {
    fontFamily: FONTS.mono,
    fontSize: 9,
    fontWeight: '700',
    letterSpacing: 1.4,
    color: COLORS.ashDark,
    marginBottom: 6,
  },
  searchRow: {
    flexDirection: 'row',
    gap: 8,
  },
  inputWrap: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: COLORS.paperMuted,
    borderWidth: 1.2,
    borderColor: COLORS.ink,
    paddingHorizontal: 10,
  },
  searchInput: {
    flex: 1,
    paddingVertical: 9,
    fontFamily: FONTS.mono,
    fontSize: 12,
    color: COLORS.inkText,
  },
  clearBtn: {
    paddingLeft: 6,
    paddingVertical: 4,
  },
  clearBtnText: {
    fontFamily: FONTS.mono,
    fontSize: 12,
    fontWeight: '700',
    color: COLORS.ashDark,
  },
  searchBtn: {
    backgroundColor: COLORS.ink,
    paddingHorizontal: 14,
    justifyContent: 'center',
    alignItems: 'center',
  },
  searchBtnText: {
    fontFamily: FONTS.mono,
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: 1.2,
    color: COLORS.paper,
  },
  chipsRow: {
    flexDirection: 'row',
    gap: 6,
    marginTop: 9,
  },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    borderWidth: 1,
    borderColor: COLORS.ink,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 999,
    backgroundColor: COLORS.paper,
  },
  chipActive: {
    backgroundColor: COLORS.ink,
  },
  chipPressed: {
    opacity: 0.7,
    transform: [{ scale: 0.96 }],
  },
  chipActiveDot: {
    width: 5,
    height: 5,
    borderRadius: 2.5,
    backgroundColor: COLORS.nothingRed,
  },
  chipText: {
    fontFamily: FONTS.mono,
    fontSize: 9,
    fontWeight: '700',
    letterSpacing: 1,
    color: COLORS.inkText,
  },
  chipTextActive: {
    color: COLORS.paper,
  },
  statusBanner: {
    marginTop: 9,
    paddingVertical: 5,
    paddingHorizontal: 8,
    backgroundColor: 'rgba(10, 10, 11, 0.08)',
  },
  statusBannerText: {
    fontFamily: FONTS.mono,
    fontSize: 10,
    color: COLORS.inkText,
  },
  resultsSheet: {
    marginTop: 8,
    backgroundColor: '#FAF9F5',
    borderWidth: 1,
    borderColor: 'rgba(10, 10, 11, 0.22)',
    paddingHorizontal: 10,
    paddingBottom: 6,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 3 },
    shadowOpacity: 0.14,
    shadowRadius: 6,
    elevation: 3,
  },
  paperCrease: {
    height: 3,
    marginHorizontal: -10,
    marginBottom: 2,
    backgroundColor: 'rgba(10, 10, 11, 0.08)',
  },
  paperFooter: {
    alignItems: 'flex-end',
    paddingTop: 6,
  },
  paperPageTag: {
    fontFamily: FONTS.mono,
    fontSize: 8,
    color: COLORS.ashDark,
    letterSpacing: 1.2,
  },
  resultItem: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    paddingVertical: 9,
    borderBottomWidth: 1,
    borderBottomColor: 'rgba(10, 10, 11, 0.14)',
  },
  resultMain: {
    flex: 1,
  },
  resultTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  resultName: {
    fontFamily: FONTS.mono,
    fontSize: 11,
    fontWeight: '700',
    color: COLORS.inkText,
    flexShrink: 1,
  },
  resultCat: {
    fontFamily: FONTS.mono,
    fontSize: 8,
    fontWeight: '700',
    color: COLORS.ashDark,
    borderWidth: 1,
    borderColor: 'rgba(10, 10, 11, 0.25)',
    paddingHorizontal: 4,
    paddingVertical: 1,
  },
  resultSub: {
    fontFamily: FONTS.mono,
    fontSize: 9,
    color: COLORS.ashDark,
    marginTop: 2,
  },
  resultRight: {
    alignItems: 'flex-end',
    gap: 4,
  },
  resultDist: {
    fontFamily: FONTS.mono,
    fontSize: 10,
    fontWeight: '700',
    color: COLORS.nothingRed,
  },
  goPill: {
    backgroundColor: COLORS.ink,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 999,
  },
  goPillText: {
    fontFamily: FONTS.mono,
    fontSize: 9,
    fontWeight: '700',
    color: COLORS.paper,
    letterSpacing: 0.8,
  },
  sectionHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 8,
  },
  routeTitleWrap: {
    flex: 1,
  },
  sectionRight: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  cancelRouteBtn: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderWidth: 1,
    borderColor: COLORS.nothingRed,
    borderRadius: 999,
  },
  cancelRouteText: {
    fontFamily: FONTS.mono,
    fontSize: 9,
    fontWeight: '700',
    color: COLORS.nothingRed,
    letterSpacing: 0.8,
  },
  metaText: {
    fontFamily: FONTS.mono,
    fontSize: 10,
    color: COLORS.ash,
  },
  altRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
  },
  altPill: {
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderWidth: 1,
    borderColor: COLORS.carbonBorder,
    backgroundColor: COLORS.carbon,
    borderRadius: 999,
  },
  altPillActive: {
    backgroundColor: COLORS.paper,
    borderColor: COLORS.paper,
  },
  altPillText: {
    fontFamily: FONTS.mono,
    fontSize: 9,
    fontWeight: '700',
    color: COLORS.paperMuted,
    letterSpacing: 0.8,
  },
  altPillTextActive: {
    color: COLORS.inkText,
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
  controlBtnDisabled: {
    backgroundColor: COLORS.carbonElevated,
    opacity: 0.5,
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
