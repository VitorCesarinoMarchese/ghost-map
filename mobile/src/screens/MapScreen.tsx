import React, {
  forwardRef,
  useCallback,
  useEffect,
  useImperativeHandle,
  useRef,
  useState,
} from 'react';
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
import {
  useGhostMapActions,
  useGhostMapBleStatus,
  useGhostMapNav,
  useGhostMapRoute,
  useGhostMapSettings,
} from '../context/GhostMapContext';
import type { GeocodedPlace } from '../services/routing';
import { COLORS, FONTS } from '../theme/tokens';

const QUICK_CATEGORIES = [
  { label: 'CAFE', query: 'cafe' },
  { label: 'PARK', query: 'parque' },
  { label: 'BIKE', query: 'bicicletaria' },
  { label: 'BAKERY', query: 'padaria' },
  { label: 'WATER', query: 'mercado' },
] as const;

interface SearchPanelHandle {
  resetWithMessage: (msg: string) => void;
  setStatus: (msg: string) => void;
}

const MapTopBar = React.memo(function MapTopBar() {
  const bleState = useGhostMapBleStatus();
  return (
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
  );
});

const SearchPanel = React.memo(
  forwardRef<SearchPanelHandle, { isActive: boolean }>(function SearchPanel({ isActive }, ref) {
    const { searchPlaces, routeToPlace } = useGhostMapActions();

    const [query, setQuery] = useState('');
    const [searching, setSearching] = useState(false);
    const [routingPlaceId, setRoutingPlaceId] = useState<string | null>(null);
    const [candidates, setCandidates] = useState<GeocodedPlace[]>([]);
    const [searchVersion, setSearchVersion] = useState(0);
    const [statusText, setStatusText] = useState<string | null>(null);
    const [activeChip, setActiveChip] = useState<string | null>(null);
    const abortRef = useRef<AbortController | null>(null);
    const skipAutoSearchTermRef = useRef<string | null>(null);

    const closeResultsSheet = useCallback(() => {
      setCandidates([]);
    }, []);

    const cancelInFlightSearch = useCallback(() => {
      abortRef.current?.abort();
      abortRef.current = null;
      setSearching(false);
    }, []);

    useImperativeHandle(
      ref,
      () => ({
        resetWithMessage(msg: string) {
          skipAutoSearchTermRef.current = null;
          cancelInFlightSearch();
          setActiveChip(null);
          setQuery('');
          setCandidates([]);
          setStatusText(msg);
        },
        setStatus(msg: string) {
          setStatusText(msg);
        },
      }),
      [cancelInFlightSearch]
    );

    const runSearch = useCallback(
      async (term: string, dismissKeyboard = true) => {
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
          if (controller.signal.aborted || abortRef.current !== controller) return;
          if (!places.length) {
            closeResultsSheet();
            setStatusText(`No places found for "${cleaned}". Try another name.`);
          } else {
            setCandidates(places);
            setSearchVersion((v) => v + 1);
            setStatusText(`${places.length} places near you — tap one to route:`);
          }
        } catch (err) {
          if ((err instanceof Error && err.name === 'AbortError') || abortRef.current !== controller) return;
          setStatusText('Network error while searching. Check connection.');
        } finally {
          if (abortRef.current === controller) {
            abortRef.current = null;
            setSearching(false);
          }
        }
      },
      [closeResultsSheet, searchPlaces]
    );

    // Debounced live autocomplete as the user types (300ms)
    useEffect(() => {
      const trimmed = query.trim();
      if (skipAutoSearchTermRef.current !== null && trimmed === skipAutoSearchTermRef.current) {
        skipAutoSearchTermRef.current = null;
        return;
      }
      skipAutoSearchTermRef.current = null;
      if (trimmed.length < 3) {
        cancelInFlightSearch();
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
    }, [cancelInFlightSearch, closeResultsSheet, query, runSearch]);

    const handlePickPlace = useCallback(
      async (place: GeocodedPlace) => {
        cancelInFlightSearch();
        setRoutingPlaceId(place.id);
        setStatusText(`Calculating cycling route to ${place.name}...`);
        try {
          const msg = await routeToPlace(place);
          skipAutoSearchTermRef.current = place.name.trim();
          closeResultsSheet();
          setQuery(place.name);
          setStatusText(msg);
        } catch {
          setStatusText('Network error while calculating route.');
        } finally {
          setRoutingPlaceId(null);
        }
      },
      [cancelInFlightSearch, closeResultsSheet, routeToPlace]
    );

    const handleQuickChip = useCallback(
      (label: string, term: string) => {
        skipAutoSearchTermRef.current = term.trim();
        setActiveChip(label);
        setQuery(term);
        runSearch(term, true);
      },
      [runSearch]
    );

    const handleClearSearch = useCallback(() => {
      skipAutoSearchTermRef.current = null;
      cancelInFlightSearch();
      setActiveChip(null);
      setQuery('');
      closeResultsSheet();
      setStatusText(null);
    }, [cancelInFlightSearch, closeResultsSheet]);

    return (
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
          isActive={isActive}
          onPickPlace={handlePickPlace}
          onClose={handleClearSearch}
        />
      </View>
    );
  })
);

const RouteTitleMark = React.memo(function RouteTitleMark({ label }: { label: string }) {
  const { isRiding } = useGhostMapNav();
  return <RegistrationMark label={label} dark active={isRiding} />;
});

const ActiveRouteSection = React.memo(function ActiveRouteSection({
  isActive,
  onCancelRoute,
  onPanActiveChange,
}: {
  isActive: boolean;
  onCancelRoute: () => void;
  onPanActiveChange: (active: boolean) => void;
}) {
  const { activeRoute, routeAlternatives } = useGhostMapRoute();
  const { selectRoute } = useGhostMapActions();

  const hasRoute = activeRoute.coords.length > 0;

  return (
    <>
      {/* Active Route Header + Cancel */}
      <View style={styles.sectionHeader}>
        <View style={styles.routeTitleWrap}>
          {isActive ? (
            <RouteTitleMark label={activeRoute.name} />
          ) : (
            <RegistrationMark label={activeRoute.name} dark />
          )}
        </View>
        <View style={styles.sectionRight}>
          {hasRoute ? (
            <>
              <Text style={styles.metaText}>
                {(activeRoute.distanceM / 1000).toFixed(1)} KM ·{' '}
                {Math.max(1, Math.round(activeRoute.durationS / 60))}M
              </Text>
              <Pressable style={styles.cancelRouteBtn} onPress={onCancelRoute}>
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
                  OPT {idx + 1} · {(alt.distanceM / 1000).toFixed(1)} KM ·{' '}
                  {Math.max(1, Math.round(alt.durationS / 60))}M
                </Text>
              </Pressable>
            );
          })}
        </View>
      )}

      {/* Interactive Dark Street Map */}
      <MonochromeMap
        route={activeRoute}
        isActive={isActive}
        height={270}
        onPanActiveChange={onPanActiveChange}
      />
    </>
  );
});

const RideHudCard = React.memo(function RideHudCard({
  onSyncStrava,
}: {
  onSyncStrava: () => void;
}) {
  const { activeRoute } = useGhostMapRoute();
  const { isRiding, headingDeg, navPacket, streetName } = useGhostMapNav();
  const { invertDisplay } = useGhostMapSettings();
  const { toggleRide, resetRide } = useGhostMapActions();

  const hasRoute = activeRoute.coords.length > 0;
  const distText = navPacket.d >= 1000 ? `${(navPacket.d / 1000).toFixed(1)} KM` : `${navPacket.d} M`;

  return (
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

        <Pressable style={styles.controlBtnGhost} onPress={onSyncStrava} disabled={!hasRoute}>
          <Text style={[styles.controlBtnTextLight, { color: COLORS.stravaAccent }]}>
            ↑ STRAVA
          </Text>
        </Pressable>
      </View>
    </ChamferCard>
  );
});

export const MapScreen = React.memo(function MapScreen({ isActive = true }: { isActive?: boolean }) {
  const { cancelRoute, syncRideToStrava } = useGhostMapActions();
  const [mapPanning, setMapPanning] = useState(false);
  const searchRef = useRef<SearchPanelHandle | null>(null);

  // All 4 child sections are React.memo with stable callbacks, so toggling scrollEnabled
  // updates only ScrollView without re-rendering the map, search panel, or HUD.
  const handlePanActiveChange = useCallback((active: boolean) => {
    setMapPanning(active);
  }, []);

  const handleCancelRoute = useCallback(() => {
    cancelRoute();
    searchRef.current?.resetWithMessage('Route cleared. Search a destination to start.');
  }, [cancelRoute]);

  const handleSyncStrava = useCallback(async () => {
    const msg = await syncRideToStrava();
    searchRef.current?.setStatus(msg);
  }, [syncRideToStrava]);

  return (
    <ScrollView
      style={styles.screen}
      contentContainerStyle={styles.content}
      showsVerticalScrollIndicator={false}
      scrollEnabled={!mapPanning}
      keyboardShouldPersistTaps="handled"
    >
      <MapTopBar />
      <SearchPanel ref={searchRef} isActive={isActive} />
      <ActiveRouteSection
        isActive={isActive}
        onCancelRoute={handleCancelRoute}
        onPanActiveChange={handlePanActiveChange}
      />
      {isActive && <RideHudCard onSyncStrava={handleSyncStrava} />}
    </ScrollView>
  );
});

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
