import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { AppState } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import {
  GHOST_BLE,
  buildFrameStreamChunks,
  computeFrameStreamStats,
  renderNavTo1BitFrame,
  serializeNavPacket,
  type FrameStreamStats,
  type GlyphMode,
  type NavPacket,
} from '../services/bleProtocol';
import {
  bearingDeg,
  fetchCyclingRoutes,
  haversineM,
  projectPolylineToScreen,
  searchDestinations,
  type CyclingRoute,
  type GeocodedPlace,
  type LatLng,
  type RecordedTrackPoint,
} from '../services/routing';
import {
  DEMO_STRAVA_ACTIVITIES,
  DEMO_STRAVA_ATHLETE,
  DEMO_STRAVA_ROUTES,
  fetchStravaActivities,
  fetchStravaRoutes,
  stravaRouteToCyclingRoute,
  uploadRideToStrava,
  type StravaActivityItem,
  type StravaAthlete,
  type StravaRouteItem,
  type StravaTokens,
} from '../services/strava';

const STORAGE_KEY = 'ghostmap:settings:v1';

export type BleConnectionState = 'disconnected' | 'scanning' | 'connected' | 'simulated';

export interface PersistedSettings {
  clientId: string;
  clientSecret: string;
  units: 'km' | 'mi';
  invertDisplay: boolean;
  refreshHz: 1 | 0.5;
  autoSleepMin: number;
}

export interface GhostMapRouteState {
  activeRoute: CyclingRoute;
  routeAlternatives: CyclingRoute[];
}

export interface GhostMapNavState {
  riderIdx: number;
  isRiding: boolean;
  headingDeg: number;
  navPacket: NavPacket;
  streetName: string;
  recordedPoints: RecordedTrackPoint[];
}

export interface GhostMapBleState {
  bleState: BleConnectionState;
  invertDisplay: boolean;
  glyphOverride: GlyphMode | null;
  bleLogs: string[];
}

export interface GhostMapStravaState {
  stravaConnected: boolean;
  stravaDemoMode: boolean;
  athlete: StravaAthlete | null;
  stravaRoutes: StravaRouteItem[];
  stravaActivities: StravaActivityItem[];
}

export interface GhostMapActions {
  searchPlaces: (query: string, signal?: AbortSignal) => Promise<GeocodedPlace[]>;
  routeToPlace: (place: GeocodedPlace) => Promise<string>;
  searchAndRoute: (query: string) => Promise<string>;
  toggleRide: () => void;
  resetRide: () => void;
  cancelRoute: () => void;
  selectRoute: (route: CyclingRoute, alternatives?: CyclingRoute[]) => void;
  connectBle: (simulate?: boolean) => Promise<void>;
  disconnectBle: () => void;
  toggleInvertDisplay: () => void;
  triggerGlyphTest: (mode: GlyphMode | null) => void;
  streamCurrentFrame: () => Promise<void>;
  connectStravaDemo: () => void;
  disconnectStrava: () => void;
  loadStravaRoute: (item: StravaRouteItem) => void;
  syncRideToStrava: () => Promise<string>;
  refreshStravaData: () => Promise<void>;
  updateSettings: (patch: Partial<PersistedSettings>) => void;
}

const DEFAULT_SETTINGS: PersistedSettings = {
  clientId: '',
  clientSecret: '',
  units: 'km',
  invertDisplay: false,
  refreshHz: 1,
  autoSleepMin: 5,
};

const DEFAULT_POS: LatLng = { lat: -23.5874, lng: -46.6576 };

const RouteContext = createContext<GhostMapRouteState | null>(null);
const NavContext = createContext<GhostMapNavState | null>(null);
const BleContext = createContext<GhostMapBleState | null>(null);
const BleStatusContext = createContext<BleConnectionState | null>(null);
const StravaContext = createContext<GhostMapStravaState | null>(null);
const SettingsContext = createContext<PersistedSettings | null>(null);
const ActionsContext = createContext<GhostMapActions | null>(null);

export function GhostMapProvider({ children }: { children: React.ReactNode }) {
  const [settings, setSettings] = useState<PersistedSettings>(DEFAULT_SETTINGS);
  const [activeRoute, setActiveRoute] = useState<CyclingRoute>(() =>
    stravaRouteToCyclingRoute(DEMO_STRAVA_ROUTES[0])
  );
  const [routeAlternatives, setRouteAlternatives] = useState<CyclingRoute[]>([]);
  const [riderIdx, setRiderIdx] = useState(0);
  const [isRiding, setIsRiding] = useState(false);
  const [appActive, setAppActive] = useState(true);
  const recordedPointsRef = useRef<RecordedTrackPoint[]>([]);

  // BLE state
  const [bleState, setBleState] = useState<BleConnectionState>('simulated');
  const [glyphOverride, setGlyphOverride] = useState<GlyphMode | null>(null);
  const [bleLogs, setBleLogs] = useState<string[]>([
    'BLE READY // UUID 6e400001',
    'SIMULATOR LINKED (200x200 1-BIT RLE)',
  ]);

  // Strava state
  const [stravaConnected, setStravaConnected] = useState(true);
  const [stravaDemoMode, setStravaDemoMode] = useState(true);
  const [tokens, setTokens] = useState<StravaTokens | null>(null);
  const [athlete, setAthlete] = useState<StravaAthlete | null>(DEMO_STRAVA_ATHLETE);
  const [stravaRoutes, setStravaRoutes] = useState<StravaRouteItem[]>(DEMO_STRAVA_ROUTES);
  const [stravaActivities, setStravaActivities] = useState<StravaActivityItem[]>(DEMO_STRAVA_ACTIVITIES);

  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);

  // Pause active timers when app is backgrounded to conserve battery
  useEffect(() => {
    const sub = AppState.addEventListener('change', (state) => {
      setAppActive(state === 'active');
    });
    return () => sub.remove();
  }, []);

  const pushLog = useCallback((msg: string) => {
    const ts = new Date().toTimeString().slice(0, 8);
    setBleLogs((prev) => [`[${ts}] ${msg}`, ...prev].slice(0, 12));
  }, []);

  useEffect(() => {
    AsyncStorage.getItem(STORAGE_KEY)
      .then((raw) => {
        if (raw) {
          setSettings((prev) => ({ ...prev, ...(JSON.parse(raw) as Partial<PersistedSettings>) }));
        }
      })
      .catch(() => {});
  }, []);

  const updateSettings = useCallback((patch: Partial<PersistedSettings>) => {
    setSettings((prev) => {
      const next = { ...prev, ...patch };
      AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(next)).catch(() => {});
      return next;
    });
  }, []);

  const currentPos: LatLng =
    activeRoute.coords[Math.min(riderIdx, activeRoute.coords.length - 1)] ?? DEFAULT_POS;
  const nextPos: LatLng =
    activeRoute.coords[Math.min(riderIdx + 1, activeRoute.coords.length - 1)] ?? currentPos;

  const headingDeg = useMemo(() => {
    if (activeRoute.coords.length < 2) return 0;
    return Math.round(bearingDeg(currentPos, nextPos));
  }, [activeRoute.coords.length, currentPos, nextPos]);

  const { navPacket, streetName } = useMemo(() => {
    let nextStep = activeRoute.steps[activeRoute.steps.length - 1];
    let minStepDist = Infinity;
    for (const step of activeRoute.steps) {
      const dist = haversineM(currentPos, step.location);
      if (dist > 8 && dist < minStepDist) {
        minStepDist = dist;
        nextStep = step;
        break;
      }
    }
    const distToTurn = Number.isFinite(minStepDist) ? Math.round(minStepDist) : 0;
    const isFinished = riderIdx >= activeRoute.coords.length - 1;
    const maneuver = isFinished ? 'F' : (nextStep?.maneuver ?? 'S');
    const autoGlyph: GlyphMode =
      maneuver === 'F' ? 3 : distToTurn <= 35 ? 2 : distToTurn <= 90 ? 1 : 0;

    const startIndex = riderIdx > 0 ? riderIdx - 1 : 0;
    const pkt: NavPacket = {
      t: maneuver,
      d: distToTurn,
      s: isRiding ? 23 : 0,
      b: 88,
      g: glyphOverride ?? autoGlyph,
      p: projectPolylineToScreen(activeRoute.coords, currentPos, headingDeg, 2.4, startIndex),
    };

    return {
      navPacket: pkt,
      streetName: nextStep?.street ?? activeRoute.name,
    };
  }, [activeRoute, currentPos, glyphOverride, headingDeg, isRiding, riderIdx]);

  // Refs for volatile state so action callbacks keep stable identity across ticks
  const stateRef = useRef({
    currentPos,
    activeRoute,
    riderIdx,
    headingDeg,
    navPacket,
    invertDisplay: settings.invertDisplay,
    stravaConnected,
    stravaDemoMode,
    tokens,
    athlete,
  });
  stateRef.current = {
    currentPos,
    activeRoute,
    riderIdx,
    headingDeg,
    navPacket,
    invertDisplay: settings.invertDisplay,
    stravaConnected,
    stravaDemoMode,
    tokens,
    athlete,
  };

  const streamCurrentFrame = useCallback(async () => {
    const { navPacket: pkt, headingDeg: hdg, invertDisplay } = stateRef.current;
    const json = serializeNavPacket(pkt);
    const frame = renderNavTo1BitFrame(pkt, hdg);
    const { stats } = buildFrameStreamChunks(
      frame,
      GHOST_BLE.FRAME_WIDTH,
      GHOST_BLE.FRAME_HEIGHT,
      invertDisplay
    );
    pushLog(`TX JSON ${json.length}B + RLE ${stats.rleBytes}B (${stats.chunkCount} chunks)`);
  }, [pushLog]);

  // Ride simulation loop (automatically paused in background to save battery)
  useEffect(() => {
    if (!isRiding || !appActive) {
      if (timerRef.current) clearInterval(timerRef.current);
      timerRef.current = null;
      return;
    }

    const intervalMs = settings.refreshHz === 1 ? 1000 : 2000;
    timerRef.current = setInterval(() => {
      setRiderIdx((prev) => {
        if (prev >= activeRoute.coords.length - 1) {
          setIsRiding(false);
          pushLog('ARRIVED // GLYPH MODE 3');
          return prev;
        }
        const nextIdx = prev + 1;
        const pt = activeRoute.coords[nextIdx];
        if (pt) {
          recordedPointsRef.current.push({
            lat: pt.lat,
            lng: pt.lng,
            ele: 760 + (nextIdx % 7) * 2,
            time: new Date().toISOString(),
          });
        }
        return nextIdx;
      });
    }, intervalMs);

    return () => {
      if (timerRef.current) clearInterval(timerRef.current);
    };
  }, [activeRoute.coords, appActive, isRiding, pushLog, settings.refreshHz]);

  const toggleRide = useCallback(() => {
    setIsRiding((prev) => {
      const next = !prev;
      pushLog(next ? 'RIDE STARTED // 1HZ STREAM' : 'RIDE PAUSED');
      return next;
    });
  }, [pushLog]);

  const resetRide = useCallback(() => {
    setIsRiding(false);
    setRiderIdx(0);
    recordedPointsRef.current = [];
    pushLog('RIDE RESET TO ORIGIN');
  }, [pushLog]);

  const cancelRoute = useCallback(() => {
    setIsRiding(false);
    setRiderIdx(0);
    setRouteAlternatives([]);
    recordedPointsRef.current = [];
    setActiveRoute({
      id: 'idle',
      name: 'NO ACTIVE ROUTE',
      source: 'osrm',
      distanceM: 0,
      durationS: 0,
      coords: [],
      steps: [],
    });
    pushLog('ROUTE CANCELLED');
  }, [pushLog]);

  const selectRoute = useCallback(
    (route: CyclingRoute, alternatives?: CyclingRoute[]) => {
      setIsRiding(false);
      setActiveRoute(route);
      if (alternatives !== undefined) {
        setRouteAlternatives(alternatives);
      }
      setRiderIdx(0);
      recordedPointsRef.current = [];
      pushLog(`ROUTE LOADED: ${route.name.slice(0, 22)}`);
    },
    [pushLog]
  );

  const searchPlaces = useCallback(
    async (query: string, signal?: AbortSignal): Promise<GeocodedPlace[]> => {
      const trimmed = query.trim();
      if (!trimmed) return [];
      return searchDestinations(trimmed, stateRef.current.currentPos, 6, signal);
    },
    []
  );

  const routeToPlace = useCallback(
    async (place: GeocodedPlace): Promise<string> => {
      const routes = await fetchCyclingRoutes(
        stateRef.current.currentPos,
        place.location,
        place.name.toUpperCase()
      );
      if (!routes.length) return 'No cycling route available.';
      selectRoute(routes[0], routes);
      const altText = routes.length > 1 ? ` (${routes.length} options)` : '';
      return `Route ready: ${(routes[0].distanceM / 1000).toFixed(1)} km${altText}`;
    },
    [selectRoute]
  );

  const searchAndRoute = useCallback(
    async (query: string): Promise<string> => {
      const places = await searchPlaces(query);
      if (!places.length) return 'Destination not found.';
      return routeToPlace(places[0]);
    },
    [routeToPlace, searchPlaces]
  );

  const connectBle = useCallback(
    async (simulate = false) => {
      if (simulate) {
        setBleState('simulated');
        pushLog('SIMULATED ESP32 CONNECTED');
        return;
      }
      setBleState('scanning');
      pushLog('SCANNING FOR GhostMap...');
      try {
        const nav = globalThis.navigator as unknown as {
          bluetooth?: {
            requestDevice: (opts: unknown) => Promise<{ name?: string }>;
          };
        };
        if (nav?.bluetooth) {
          const device = await nav.bluetooth.requestDevice({
            filters: [{ name: GHOST_BLE.DEVICE_NAME }],
            optionalServices: [GHOST_BLE.SERVICE_UUID],
          });
          setBleState('connected');
          pushLog(`CONNECTED: ${device.name ?? 'GhostMap'}`);
        } else {
          setBleState('simulated');
          pushLog('BLE SIMULATOR ACTIVE (BUILD DEV CLIENT FOR NATIVE BLE)');
        }
      } catch (err) {
        setBleState('disconnected');
        pushLog(`BLE CANCELLED: ${err instanceof Error ? err.message : 'unknown'}`);
      }
    },
    [pushLog]
  );

  const disconnectBle = useCallback(() => {
    setBleState('disconnected');
    pushLog('DISCONNECTED // ESP32 STANDBY IN 5M');
  }, [pushLog]);

  const toggleInvertDisplay = useCallback(() => {
    const nextInvert = !stateRef.current.invertDisplay;
    updateSettings({ invertDisplay: nextInvert });
    pushLog(`DISPLAY: ${nextInvert ? 'DARK IPS' : 'LIGHT E-INK'}`);
  }, [pushLog, updateSettings]);

  const triggerGlyphTest = useCallback(
    (mode: GlyphMode | null) => {
      setGlyphOverride(mode);
      pushLog(mode === null ? 'GLYPH: AUTO' : `GLYPH TEST: MODE ${mode}`);
    },
    [pushLog]
  );

  const connectStravaDemo = useCallback(() => {
    setStravaConnected(true);
    setStravaDemoMode(true);
    setAthlete(DEMO_STRAVA_ATHLETE);
    setStravaRoutes(DEMO_STRAVA_ROUTES);
    setStravaActivities(DEMO_STRAVA_ACTIVITIES);
    pushLog('STRAVA CONNECTED (DEMO MODE)');
  }, [pushLog]);

  const disconnectStrava = useCallback(() => {
    setStravaConnected(false);
    setTokens(null);
    setAthlete(null);
    pushLog('STRAVA DISCONNECTED');
  }, [pushLog]);

  const loadStravaRoute = useCallback(
    (item: StravaRouteItem) => {
      const converted = stravaRouteToCyclingRoute(item);
      selectRoute(converted, []);
    },
    [selectRoute]
  );

  const refreshStravaData = useCallback(async () => {
    const { stravaConnected: connected, stravaDemoMode: demo, tokens: t, athlete: a } = stateRef.current;
    if (!connected) return;
    if (demo || !t || !a) {
      setStravaRoutes(DEMO_STRAVA_ROUTES);
      setStravaActivities(DEMO_STRAVA_ACTIVITIES);
      return;
    }
    const [routes, acts] = await Promise.all([
      fetchStravaRoutes(t.accessToken, a.id),
      fetchStravaActivities(t.accessToken),
    ]);
    setStravaRoutes(routes);
    setStravaActivities(acts);
  }, []);

  const syncRideToStrava = useCallback(async (): Promise<string> => {
    const {
      stravaConnected: connected,
      stravaDemoMode: demo,
      tokens: t,
      activeRoute: route,
      riderIdx: idx,
    } = stateRef.current;
    if (!connected) return 'Connect Strava first.';
    const recorded = recordedPointsRef.current;
    const pts: RecordedTrackPoint[] =
      recorded.length >= 2
        ? recorded
        : route.coords.slice(0, Math.max(2, idx + 1)).map((c, i) => ({
            lat: c.lat,
            lng: c.lng,
            ele: 760,
            time: new Date(Date.now() - (10 - i) * 15000).toISOString(),
          }));

    if (demo || !t) {
      const newActivity: StravaActivityItem = {
        id: `act-${Date.now()}`,
        name: `GHOST MAP // ${route.name}`,
        sportType: 'Ride',
        distanceM: route.distanceM,
        movingTimeS: Math.max(300, route.durationS),
        elevationGainM: route.elevationGainM ?? 85,
        averageSpeedMs: 6.1,
        startDate: new Date().toISOString(),
        summaryPolyline: DEMO_STRAVA_ROUTES[0].summaryPolyline,
      };
      setStravaActivities((prev) => [newActivity, ...prev]);
      pushLog(`STRAVA SYNCED: ${newActivity.name}`);
      return 'Ride synced to Strava (Demo Mode)';
    }

    const res = await uploadRideToStrava({
      accessToken: t.accessToken,
      name: `Ghost Map — ${route.name}`,
      description: 'Navigated & recorded with Ghost Map ESP32 + Companion App',
      points: pts,
    });
    pushLog(`STRAVA UPLOAD #${res.uploadId}`);
    return `Uploaded to Strava (#${res.uploadId})`;
  }, [pushLog]);

  const routeValue = useMemo<GhostMapRouteState>(
    () => ({ activeRoute, routeAlternatives }),
    [activeRoute, routeAlternatives]
  );

  const navValue = useMemo<GhostMapNavState>(
    () => ({
      riderIdx,
      isRiding,
      headingDeg,
      navPacket,
      streetName,
      recordedPoints: recordedPointsRef.current,
    }),
    [riderIdx, isRiding, headingDeg, navPacket, streetName]
  );

  const bleValue = useMemo<GhostMapBleState>(
    () => ({
      bleState,
      invertDisplay: settings.invertDisplay,
      glyphOverride,
      bleLogs,
    }),
    [bleState, settings.invertDisplay, glyphOverride, bleLogs]
  );

  const stravaValue = useMemo<GhostMapStravaState>(
    () => ({
      stravaConnected,
      stravaDemoMode,
      athlete,
      stravaRoutes,
      stravaActivities,
    }),
    [stravaConnected, stravaDemoMode, athlete, stravaRoutes, stravaActivities]
  );

  const actionsValue = useMemo<GhostMapActions>(
    () => ({
      searchPlaces,
      routeToPlace,
      searchAndRoute,
      toggleRide,
      resetRide,
      cancelRoute,
      selectRoute,
      connectBle,
      disconnectBle,
      toggleInvertDisplay,
      triggerGlyphTest,
      streamCurrentFrame,
      connectStravaDemo,
      disconnectStrava,
      loadStravaRoute,
      syncRideToStrava,
      refreshStravaData,
      updateSettings,
    }),
    [
      searchPlaces,
      routeToPlace,
      searchAndRoute,
      toggleRide,
      resetRide,
      cancelRoute,
      selectRoute,
      connectBle,
      disconnectBle,
      toggleInvertDisplay,
      triggerGlyphTest,
      streamCurrentFrame,
      connectStravaDemo,
      disconnectStrava,
      loadStravaRoute,
      syncRideToStrava,
      refreshStravaData,
      updateSettings,
    ]
  );

  return (
    <ActionsContext.Provider value={actionsValue}>
      <SettingsContext.Provider value={settings}>
        <BleStatusContext.Provider value={bleState}>
          <BleContext.Provider value={bleValue}>
            <StravaContext.Provider value={stravaValue}>
              <RouteContext.Provider value={routeValue}>
                <NavContext.Provider value={navValue}>{children}</NavContext.Provider>
              </RouteContext.Provider>
            </StravaContext.Provider>
          </BleContext.Provider>
        </BleStatusContext.Provider>
      </SettingsContext.Provider>
    </ActionsContext.Provider>
  );
}

export function useGhostMapRoute(): GhostMapRouteState {
  const ctx = useContext(RouteContext);
  if (!ctx) throw new Error('useGhostMapRoute must be used within GhostMapProvider');
  return ctx;
}

export function useGhostMapNav(): GhostMapNavState {
  const ctx = useContext(NavContext);
  if (!ctx) throw new Error('useGhostMapNav must be used within GhostMapProvider');
  return ctx;
}

export function useGhostMapBle(): GhostMapBleState {
  const ctx = useContext(BleContext);
  if (!ctx) throw new Error('useGhostMapBle must be used within GhostMapProvider');
  return ctx;
}

export function useGhostMapBleStatus(): BleConnectionState {
  const ctx = useContext(BleStatusContext);
  if (ctx === null) throw new Error('useGhostMapBleStatus must be used within GhostMapProvider');
  return ctx;
}

export function useGhostMapStrava(): GhostMapStravaState {
  const ctx = useContext(StravaContext);
  if (!ctx) throw new Error('useGhostMapStrava must be used within GhostMapProvider');
  return ctx;
}

export function useGhostMapSettings(): PersistedSettings {
  const ctx = useContext(SettingsContext);
  if (!ctx) throw new Error('useGhostMapSettings must be used within GhostMapProvider');
  return ctx;
}

export function useGhostMapActions(): GhostMapActions {
  const ctx = useContext(ActionsContext);
  if (!ctx) throw new Error('useGhostMapActions must be used within GhostMapProvider');
  return ctx;
}

/**
 * Lazily computes 200x200 1-bit framebuffer RLE stats only for consumers that display them.
 */
export function useFrameStreamStats(): FrameStreamStats {
  const { navPacket, headingDeg } = useGhostMapNav();
  return useMemo(() => {
    const frame = renderNavTo1BitFrame(navPacket, headingDeg);
    return computeFrameStreamStats(frame);
  }, [navPacket, headingDeg]);
}
