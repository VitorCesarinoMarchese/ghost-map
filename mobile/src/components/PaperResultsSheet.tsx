import React, { useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Animated,
  Easing,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import * as Haptics from 'expo-haptics';
import Svg, { Defs, LinearGradient, Rect, Stop } from 'react-native-svg';
import type { GeocodedPlace } from '../services/routing';
import { COLORS, FONTS } from '../theme/tokens';

const P = 1100;
const ROWS = 5;
const ROW_H = 52;
const TOP_H = 10;
const FOOT_H = 24;
const PAGE_H = TOP_H + ROWS * ROW_H + FOOT_H;
const A_H = Math.ceil(PAGE_H / 2);
const B_H = PAGE_H - A_H;
const CLAMP = 'clamp' as const;
const COS_IN = [0, 15, 30, 45, 60, 75, 90];
const COS_OUT = [1, 0.966, 0.866, 0.707, 0.5, 0.259, 0.001];

type GradientStop = [offset: number, color: string, opacity: number];

interface PageData {
  items: GeocodedPlace[];
  n: number;
}

interface PaperResultsSheetProps {
  results: GeocodedPlace[];
  searchVersion: number;
  routingPlaceId: string | null;
  onPickPlace: (place: GeocodedPlace) => void;
  onClose: () => void;
}

function Shade({
  id,
  stops,
  style,
}: {
  id: string;
  stops: GradientStop[];
  style?: object;
}) {
  return (
    <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, style]}>
      <Svg width="100%" height="100%" preserveAspectRatio="none">
        <Defs>
          <LinearGradient id={id} x1="0" y1="0" x2="0" y2="1">
            {stops.map(([o, c, a]) => (
              <Stop key={o} offset={o} stopColor={c} stopOpacity={a} />
            ))}
          </LinearGradient>
        </Defs>
        <Rect width="100%" height="100%" fill={`url(#${id})`} />
      </Svg>
    </Animated.View>
  );
}

function BindingStrip() {
  return (
    <View pointerEvents="none" style={styles.bindingBar}>
      {Array.from({ length: 12 }).map((_, i) => (
        <View key={i} style={styles.punchDot} />
      ))}
    </View>
  );
}

function PageContent({
  page,
  routingPlaceId,
  onPickPlace,
  onClose,
  interactive = true,
}: {
  page: PageData;
  routingPlaceId: string | null;
  onPickPlace: (place: GeocodedPlace) => void;
  onClose: () => void;
  interactive?: boolean;
}) {
  const visibleItems = page.items.slice(0, ROWS);
  const emptyRows = Math.max(0, ROWS - visibleItems.length);

  return (
    <View style={styles.pageSurface} pointerEvents={interactive ? 'auto' : 'none'}>
      <View style={{ height: TOP_H }} />

      {visibleItems.map((place) => {
        const distLabel =
          place.distanceM === undefined
            ? ''
            : place.distanceM >= 1000
              ? `${(place.distanceM / 1000).toFixed(1)} KM`
              : `${place.distanceM} M`;
        const isLoading = routingPlaceId === place.id;

        return (
          <Pressable
            key={place.id}
            style={styles.resultRow}
            onPress={() => onPickPlace(place)}
            disabled={!interactive || routingPlaceId !== null}
          >
            <View style={styles.resultMain}>
              <View style={styles.resultTitleRow}>
                <Text style={styles.resultName} numberOfLines={1}>
                  {place.name}
                </Text>
                {place.category && (
                  <Text style={styles.resultCat} numberOfLines={1}>
                    {place.category}
                  </Text>
                )}
              </View>
              <Text style={styles.resultSub} numberOfLines={1}>
                {place.displayName}
              </Text>
            </View>
            <View style={styles.resultRight}>
              {distLabel ? <Text style={styles.resultDist}>{distLabel}</Text> : null}
              <View style={styles.goPill}>
                {isLoading ? (
                  <ActivityIndicator size="small" color={COLORS.paper} />
                ) : (
                  <Text style={styles.goPillText}>GO →</Text>
                )}
              </View>
            </View>
          </Pressable>
        );
      })}

      {/* Ruled notebook lines for short result lists so page height stays fixed */}
      {Array.from({ length: emptyRows }).map((_, idx) => (
        <View key={`empty-${idx}`} style={styles.emptyRow} />
      ))}

      {/* Subtle permanent horizontal fold crease */}
      <View pointerEvents="none" style={[styles.creaseLine, { top: A_H }]} />

      <View style={styles.pageFooter}>
        <Pressable onPress={onClose} hitSlop={8} disabled={!interactive}>
          <Text style={styles.closeText}>✕ CLOSE</Text>
        </Pressable>
        <Text style={styles.pageTag}>
          FIELD SHEET // PG. {String(page.n).padStart(2, '0')}
        </Text>
      </View>
    </View>
  );
}

function Slice({
  page,
  offset,
  h,
  routingPlaceId,
  onPickPlace,
  onClose,
}: {
  page: PageData;
  offset: number;
  h: number;
  routingPlaceId: string | null;
  onPickPlace: (place: GeocodedPlace) => void;
  onClose: () => void;
}) {
  return (
    <View style={{ height: h, overflow: 'hidden' }}>
      <View style={{ height: PAGE_H, transform: [{ translateY: -offset }] }}>
        <PageContent
          page={page}
          routingPlaceId={routingPlaceId}
          onPickPlace={onPickPlace}
          onClose={onClose}
          interactive={false}
        />
      </View>
    </View>
  );
}

/**
 * Tactile field-notebook overlay:
 * - Unfolds from a horizontal mid-crease when opening from closed.
 * - Turns the previous physical page up and over the top binding on subsequent searches.
 */
export function PaperResultsSheet({
  results,
  searchVersion,
  routingPlaceId,
  onPickPlace,
  onClose,
}: PaperResultsSheetProps) {
  const [phase, setPhase] = useState<'closed' | 'unfolding' | 'open' | 'turning' | 'closing'>('closed');
  const [page, setPage] = useState<PageData>({ items: [], n: 1 });
  const [outgoing, setOutgoing] = useState<PageData | null>(null);

  const pageRef = useRef<PageData>({ items: [], n: 1 });
  const phaseRef = useRef<'closed' | 'unfolding' | 'open' | 'turning' | 'closing'>('closed');
  const genRef = useRef(0);
  const hapticTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const placeAnim = useRef(new Animated.Value(0)).current;
  const flapAnim = useRef(new Animated.Value(180)).current;
  const turnAnim = useRef(new Animated.Value(0)).current;

  const setPhaseSync = (next: 'closed' | 'unfolding' | 'open' | 'turning' | 'closing') => {
    phaseRef.current = next;
    setPhase(next);
  };

  useEffect(() => {
    return () => {
      if (hapticTimerRef.current) clearTimeout(hapticTimerRef.current);
    };
  }, []);

  useEffect(() => {
    if (hapticTimerRef.current) {
      clearTimeout(hapticTimerRef.current);
      hapticTimerRef.current = null;
    }

    if (results.length === 0) {
      if (phaseRef.current === 'closed' || phaseRef.current === 'closing') return;
      const gen = ++genRef.current;
      turnAnim.stopAnimation();
      flapAnim.stopAnimation();
      placeAnim.stopAnimation();
      setOutgoing(null);
      flapAnim.setValue(0);
      placeAnim.setValue(1);
      setPhaseSync('closing');

      Haptics.selectionAsync().catch(() => {});

      Animated.sequence([
        Animated.timing(flapAnim, {
          toValue: 180,
          duration: 280,
          easing: Easing.inOut(Easing.cubic),
          useNativeDriver: true,
        }),
        Animated.timing(placeAnim, {
          toValue: 0,
          duration: 120,
          easing: Easing.in(Easing.quad),
          useNativeDriver: true,
        }),
      ]).start(({ finished }) => {
        if (finished && genRef.current === gen) {
          setPhaseSync('closed');
        }
      });
      return;
    }

    const gen = ++genRef.current;

    if (phaseRef.current === 'closed' || phaseRef.current === 'closing') {
      // 1. Unfold from closed
      const nextPage: PageData = { items: results, n: 1 };
      pageRef.current = nextPage;
      setPage(nextPage);
      setOutgoing(null);
      placeAnim.setValue(0);
      flapAnim.setValue(180);
      setPhaseSync('unfolding');

      Animated.sequence([
        Animated.timing(placeAnim, {
          toValue: 1,
          duration: 150,
          easing: Easing.out(Easing.quad),
          useNativeDriver: true,
        }),
        Animated.spring(flapAnim, {
          toValue: 0,
          stiffness: 135,
          damping: 17,
          mass: 1,
          restDisplacementThreshold: 0.2,
          restSpeedThreshold: 0.5,
          useNativeDriver: true,
        }),
      ]).start(({ finished }) => {
        if (finished && genRef.current === gen) {
          setPhaseSync('open');
        }
      });

      hapticTimerRef.current = setTimeout(() => {
        Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
      }, 420);
    } else {
      // 2. Already open: turn the previous page up and over the top binding
      turnAnim.stopAnimation();
      flapAnim.stopAnimation(() => flapAnim.setValue(0));

      const old = pageRef.current;
      const nextPage: PageData = { items: results, n: old.n + 1 };
      pageRef.current = nextPage;
      setOutgoing(old);
      setPage(nextPage);
      turnAnim.setValue(0);
      setPhaseSync('turning');

      Haptics.selectionAsync().catch(() => {});

      Animated.sequence([
        Animated.timing(turnAnim, {
          toValue: 16,
          duration: 130,
          easing: Easing.out(Easing.quad),
          useNativeDriver: true,
        }),
        Animated.timing(turnAnim, {
          toValue: 90,
          duration: 340,
          easing: Easing.bezier(0.48, 0, 0.72, 0.38),
          useNativeDriver: true,
        }),
      ]).start(({ finished }) => {
        if (finished && genRef.current === gen) {
          setOutgoing(null);
          setPhaseSync('open');
        }
      });
    }
  }, [results, searchVersion, flapAnim, placeAnim, turnAnim]);

  if (phase === 'closed') return null;

  return (
    <View style={styles.overlayWrap} pointerEvents={phase === 'closing' ? 'none' : 'auto'}>
      {phase === 'unfolding' || phase === 'closing' ? (
        <Animated.View
          style={{
            height: PAGE_H,
            opacity: placeAnim,
            transform: [
              {
                translateY: placeAnim.interpolate({
                  inputRange: [0, 1],
                  outputRange: [-6, 0],
                }),
              },
            ],
          }}
        >
          {/* Top stationary half (A) */}
          <View style={{ height: A_H }}>
            <Slice
              page={page}
              offset={0}
              h={A_H}
              routingPlaceId={routingPlaceId}
              onPickPlace={onPickPlace}
              onClose={onClose}
            />
            <Shade
              id="aCast"
              stops={[
                [0, '#000', 0],
                [0.55, '#000', 0.05],
                [1, '#000', 0.3],
              ]}
              style={{
                opacity: flapAnim.interpolate({
                  inputRange: [0, 45, 90, 130, 180],
                  outputRange: [0, 0.2, 0.5, 0.65, 0],
                  extrapolate: CLAMP,
                }),
              }}
            />
          </View>

          {/* Bottom unfolding flap (B) hinged at the mid-crease */}
          <Animated.View
            renderToHardwareTextureAndroid
            shouldRasterizeIOS
            style={{
              position: 'absolute',
              top: A_H,
              left: 0,
              right: 0,
              height: B_H,
              transformOrigin: 'top',
              transform: [
                { perspective: P },
                {
                  rotateX: flapAnim.interpolate({
                    inputRange: [-30, 180],
                    outputRange: ['-30deg', '180deg'],
                  }),
                },
              ],
            }}
          >
            {/* Front face (visible from 90° down to 0°) */}
            <Animated.View
              style={{
                opacity: flapAnim.interpolate({
                  inputRange: [89.5, 90.5],
                  outputRange: [1, 0],
                  extrapolate: CLAMP,
                }),
              }}
            >
              <Slice
                page={page}
                offset={A_H}
                h={B_H}
                routingPlaceId={routingPlaceId}
                onPickPlace={onPickPlace}
                onClose={onClose}
              />
              <Shade
                id="bFront"
                stops={[
                  [0, '#000', 0.35],
                  [1, '#000', 0.12],
                ]}
                style={{
                  opacity: flapAnim.interpolate({
                    inputRange: [-8, 0, 45, 90],
                    outputRange: [0.12, 0, 0.35, 1],
                    extrapolate: CLAMP,
                  }),
                }}
              />
            </Animated.View>

            {/* Back face (visible from 180° down to 90°) */}
            <Animated.View
              style={[
                StyleSheet.absoluteFill,
                styles.paperBack,
                {
                  opacity: flapAnim.interpolate({
                    inputRange: [89.5, 90.5],
                    outputRange: [0, 1],
                    extrapolate: CLAMP,
                  }),
                },
              ]}
            >
              <View style={styles.backStampWrap}>
                <Text style={styles.backStamp}>
                  {page.items.length} PLACES · FIELD SHEET ▼
                </Text>
              </View>
              <Shade
                id="bBack"
                stops={[
                  [0, '#000', 0.38],
                  [1, '#000', 0.1],
                ]}
                style={{
                  opacity: flapAnim.interpolate({
                    inputRange: [90, 130, 180],
                    outputRange: [1, 0.4, 0],
                    extrapolate: CLAMP,
                  }),
                }}
              />
            </Animated.View>
          </Animated.View>

          <BindingStrip />
        </Animated.View>
      ) : (
        <View style={{ height: PAGE_H }}>
          {/* Stacked pad edges peeking out bottom-right */}
          <View style={[styles.stackEdge, { top: 6, left: 6, right: -6, bottom: -6 }]} />
          <View style={[styles.stackEdge, { top: 3, left: 3, right: -3, bottom: -3 }]} />

          {/* New / active page flat underneath */}
          <PageContent
            page={page}
            routingPlaceId={routingPlaceId}
            onPickPlace={onPickPlace}
            onClose={onClose}
            interactive={!outgoing}
          />

          {/* Outgoing page turning up and over the top binding */}
          {outgoing && (
            <>
              <Animated.View
                pointerEvents="none"
                style={[
                  StyleSheet.absoluteFill,
                  {
                    backgroundColor: '#000',
                    opacity: turnAnim.interpolate({
                      inputRange: [0, 16, 60, 90],
                      outputRange: [0.14, 0.14, 0.04, 0],
                      extrapolate: CLAMP,
                    }),
                  },
                ]}
              />

              <Shade
                id="castFringe"
                stops={[
                  [0, '#000', 0],
                  [0.82, '#000', 0.06],
                  [0.96, '#000', 0.26],
                  [1, '#000', 0],
                ]}
                style={{
                  transformOrigin: 'top',
                  transform: [
                    {
                      scaleY: turnAnim.interpolate({
                        inputRange: COS_IN,
                        outputRange: COS_OUT,
                        extrapolate: CLAMP,
                      }),
                    },
                  ],
                  opacity: turnAnim.interpolate({
                    inputRange: [0, 16, 48, 90],
                    outputRange: [0, 0.9, 0.7, 0],
                    extrapolate: CLAMP,
                  }),
                }}
              />

              <Animated.View
                pointerEvents="none"
                renderToHardwareTextureAndroid
                shouldRasterizeIOS
                style={[
                  StyleSheet.absoluteFill,
                  {
                    transformOrigin: 'top',
                    transform: [
                      { perspective: P },
                      {
                        rotateX: turnAnim.interpolate({
                          inputRange: [0, 90],
                          outputRange: ['0deg', '90deg'],
                        }),
                      },
                    ],
                  },
                ]}
              >
                <PageContent
                  page={outgoing}
                  routingPlaceId={null}
                  onPickPlace={onPickPlace}
                  onClose={onClose}
                  interactive={false}
                />
                <Shade
                  id="turnSheen"
                  stops={[
                    [0, '#fff', 0.45],
                    [0.35, '#fff', 0],
                    [1, '#fff', 0],
                  ]}
                  style={{
                    opacity: turnAnim.interpolate({
                      inputRange: [0, 16, 45, 90],
                      outputRange: [0, 0.8, 0.3, 0],
                      extrapolate: CLAMP,
                    }),
                  }}
                />
                <Shade
                  id="turnTilt"
                  stops={[
                    [0, '#000', 0.1],
                    [1, '#000', 0.45],
                  ]}
                  style={{
                    opacity: turnAnim.interpolate({
                      inputRange: [0, 16, 52, 90],
                      outputRange: [0, 0.1, 0.5, 1],
                      extrapolate: CLAMP,
                    }),
                  }}
                />
              </Animated.View>
            </>
          )}

          <BindingStrip />
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  overlayWrap: {
    position: 'absolute',
    top: '100%',
    left: 0,
    right: 6,
    marginTop: 4,
    zIndex: 30,
    elevation: 16,
  },
  stackEdge: {
    position: 'absolute',
    backgroundColor: '#ECE9E0',
    borderWidth: 1,
    borderColor: 'rgba(10, 10, 11, 0.22)',
  },
  pageSurface: {
    height: PAGE_H,
    backgroundColor: '#FAF9F4',
    borderWidth: 1,
    borderColor: 'rgba(10, 10, 11, 0.28)',
    paddingHorizontal: 12,
    position: 'relative',
  },
  bindingBar: {
    position: 'absolute',
    top: -4,
    left: 0,
    right: 0,
    height: 9,
    backgroundColor: COLORS.ink,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-evenly',
    zIndex: 10,
  },
  punchDot: {
    width: 3,
    height: 3,
    borderRadius: 1.5,
    backgroundColor: COLORS.paper,
  },
  creaseLine: {
    position: 'absolute',
    left: 0,
    right: 0,
    height: 2,
    borderTopWidth: 1,
    borderTopColor: 'rgba(10, 10, 11, 0.08)',
    borderBottomWidth: 1,
    borderBottomColor: 'rgba(255, 255, 255, 0.7)',
  },
  paperBack: {
    backgroundColor: '#EEEBE3',
    borderWidth: 1,
    borderColor: 'rgba(10, 10, 11, 0.24)',
  },
  backStampWrap: {
    flex: 1,
    transform: [{ scaleY: -1 }],
    alignItems: 'center',
    justifyContent: 'center',
  },
  backStamp: {
    fontFamily: FONTS.mono,
    fontSize: 10,
    fontWeight: '700',
    letterSpacing: 1.6,
    color: COLORS.ashDark,
  },
  resultRow: {
    height: ROW_H,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    borderBottomWidth: 1,
    borderBottomColor: 'rgba(10, 10, 11, 0.12)',
  },
  emptyRow: {
    height: ROW_H,
    borderBottomWidth: 1,
    borderStyle: 'dashed',
    borderBottomColor: 'rgba(10, 10, 11, 0.1)',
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
    gap: 3,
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
    paddingVertical: 2,
    borderRadius: 999,
  },
  goPillText: {
    fontFamily: FONTS.mono,
    fontSize: 9,
    fontWeight: '700',
    color: COLORS.paper,
    letterSpacing: 0.8,
  },
  pageFooter: {
    height: FOOT_H,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  closeText: {
    fontFamily: FONTS.mono,
    fontSize: 8,
    fontWeight: '700',
    color: COLORS.nothingRed,
    letterSpacing: 1,
  },
  pageTag: {
    fontFamily: FONTS.mono,
    fontSize: 8,
    color: COLORS.ashDark,
    letterSpacing: 1.2,
  },
});
