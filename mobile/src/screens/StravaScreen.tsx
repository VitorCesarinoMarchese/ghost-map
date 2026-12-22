import React, { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import {
  BarcodeStrip,
  ChamferCard,
  DottedDivider,
  RegistrationMark,
} from '../components/AlbumPrimitives';
import {
  useGhostMapActions,
  useGhostMapRoute,
  useGhostMapStrava,
} from '../context/GhostMapContext';
import { COLORS, FONTS } from '../theme/tokens';

interface StravaScreenProps {
  onNavigateToMap: () => void;
}

export const StravaScreen = React.memo(function StravaScreen({ onNavigateToMap }: StravaScreenProps) {
  const { stravaConnected, stravaDemoMode, athlete, stravaRoutes, stravaActivities } =
    useGhostMapStrava();
  const { activeRoute } = useGhostMapRoute();
  const { connectStravaDemo, disconnectStrava, loadStravaRoute, syncRideToStrava } =
    useGhostMapActions();

  const [statusMsg, setStatusMsg] = useState<string | null>(null);

  const handleUpload = async () => {
    const res = await syncRideToStrava();
    setStatusMsg(res);
  };

  return (
    <ScrollView
      style={styles.screen}
      contentContainerStyle={styles.content}
      showsVerticalScrollIndicator={false}
    >
      {/* Strava Athlete Masthead */}
      <ChamferCard variant="paper" dotColor={stravaConnected ? COLORS.stravaAccent : COLORS.ash}>
        <View style={styles.topRow}>
          <View>
            <RegistrationMark
              label={stravaConnected ? (stravaDemoMode ? 'STRAVA // DEMO' : 'STRAVA // LIVE') : 'STRAVA // OFFLINE'}
              active={stravaConnected}
            />
            <Text style={styles.title}>STRAVA{'\n'}LINK</Text>
          </View>
          <BarcodeStrip code="000384911046" width={88} height={22} />
        </View>

        <DottedDivider />

        {stravaConnected && athlete ? (
          <View style={styles.athleteRow}>
            <View>
              <Text style={styles.athleteName}>
                {athlete.firstname} {athlete.lastname}
              </Text>
              <Text style={styles.athleteMeta}>
                {athlete.city ?? 'SÃO PAULO'}, {athlete.country ?? 'BR'} · YTD {athlete.ytdRideKm ?? 0} KM
              </Text>
            </View>
            <Pressable style={styles.outlineBtn} onPress={disconnectStrava}>
              <Text style={styles.outlineBtnText}>UNLINK</Text>
            </Pressable>
          </View>
        ) : (
          <View style={styles.athleteRow}>
            <Text style={styles.athleteMeta}>CONNECT TO SYNC ROUTES &amp; UPLOAD RIDES</Text>
            <Pressable style={styles.solidBtn} onPress={connectStravaDemo}>
              <Text style={styles.solidBtnText}>CONNECT</Text>
            </Pressable>
          </View>
        )}

        {stravaConnected && (
          <Pressable style={styles.syncBanner} onPress={handleUpload}>
            <Text style={styles.syncBannerText}>↑ UPLOAD ACTIVE RIDE TO STRAVA (GPX)</Text>
          </Pressable>
        )}
        {statusMsg && <Text style={styles.statusText}>■ {statusMsg}</Text>}
      </ChamferCard>

      {/* Strava Saved Routes */}
      <View style={styles.sectionHeader}>
        <RegistrationMark label="STRAVA ROUTES → ESP32" dark active />
        <Text style={styles.countText}>{stravaRoutes.length} SAVED</Text>
      </View>

      {stravaRoutes.map((route) => {
        const isLoaded = activeRoute.id === `strava-${route.id}`;
        return (
          <ChamferCard
            key={route.id}
            variant="carbon"
            dotColor={isLoaded ? COLORS.nothingRed : COLORS.paper}
          >
            <View style={styles.routeHeader}>
              <Text style={styles.routeName}>{route.name}</Text>
              {route.starred && <Text style={styles.starTag}>★ STARRED</Text>}
            </View>
            <Text style={styles.routeMeta}>
              {(route.distanceM / 1000).toFixed(1)} KM · +{route.elevationGainM}M ELEV · ~
              {Math.round(route.estimatedTimeS / 60)} MIN
            </Text>

            <View style={styles.routeActions}>
              <Pressable
                style={[styles.loadBtn, isLoaded && styles.loadBtnActive]}
                onPress={() => {
                  loadStravaRoute(route);
                  onNavigateToMap();
                }}
              >
                <Text style={[styles.loadBtnText, isLoaded && styles.loadBtnTextActive]}>
                  {isLoaded ? '■ ACTIVE ON MAP' : '▶ SEND TO GHOST MAP'}
                </Text>
              </Pressable>
            </View>
          </ChamferCard>
        );
      })}

      {/* Recent Strava Activities */}
      <View style={styles.sectionHeader}>
        <RegistrationMark label="RECENT ACTIVITIES" dark />
        <Text style={styles.countText}>{stravaActivities.length} LOGGED</Text>
      </View>

      {stravaActivities.map((act) => (
        <View key={act.id} style={styles.activityRow}>
          <View style={styles.activityLeft}>
            <Text style={styles.activityName}>{act.name}</Text>
            <Text style={styles.activityMeta}>
              {(act.distanceM / 1000).toFixed(1)} KM · +{act.elevationGainM}M ·{' '}
              {(act.averageSpeedMs * 3.6).toFixed(1)} KM/H
            </Text>
          </View>
          <Text style={styles.activityDate}>{act.startDate.slice(0, 10)}</Text>
        </View>
      ))}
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
  topRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
  },
  title: {
    fontFamily: FONTS.display,
    fontSize: 28,
    fontWeight: '900',
    lineHeight: 30,
    letterSpacing: 2,
    color: COLORS.inkText,
    marginTop: 6,
  },
  athleteRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 10,
  },
  athleteName: {
    fontFamily: FONTS.mono,
    fontSize: 14,
    fontWeight: '700',
    color: COLORS.inkText,
    letterSpacing: 1,
  },
  athleteMeta: {
    fontFamily: FONTS.mono,
    fontSize: 10,
    color: COLORS.ashDark,
    marginTop: 2,
  },
  solidBtn: {
    backgroundColor: COLORS.ink,
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 999,
  },
  solidBtnText: {
    fontFamily: FONTS.mono,
    fontSize: 10,
    fontWeight: '700',
    color: COLORS.paper,
    letterSpacing: 1.2,
  },
  outlineBtn: {
    borderWidth: 1.2,
    borderColor: COLORS.ink,
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 999,
  },
  outlineBtnText: {
    fontFamily: FONTS.mono,
    fontSize: 10,
    fontWeight: '700',
    color: COLORS.inkText,
  },
  syncBanner: {
    marginTop: 12,
    backgroundColor: COLORS.ink,
    paddingVertical: 10,
    alignItems: 'center',
  },
  syncBannerText: {
    fontFamily: FONTS.mono,
    fontSize: 10,
    fontWeight: '700',
    letterSpacing: 1.2,
    color: COLORS.stravaAccent,
  },
  statusText: {
    marginTop: 8,
    fontFamily: FONTS.mono,
    fontSize: 10,
    color: COLORS.inkText,
  },
  sectionHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginTop: 4,
  },
  countText: {
    fontFamily: FONTS.mono,
    fontSize: 10,
    color: COLORS.ash,
  },
  routeHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  routeName: {
    fontFamily: FONTS.mono,
    fontSize: 13,
    fontWeight: '700',
    color: COLORS.paperText,
    letterSpacing: 0.8,
  },
  starTag: {
    fontFamily: FONTS.mono,
    fontSize: 9,
    color: COLORS.stravaAccent,
    fontWeight: '700',
  },
  routeMeta: {
    fontFamily: FONTS.mono,
    fontSize: 10,
    color: COLORS.ash,
    marginTop: 4,
  },
  routeActions: {
    marginTop: 12,
    flexDirection: 'row',
  },
  loadBtn: {
    borderWidth: 1,
    borderColor: COLORS.paper,
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 999,
  },
  loadBtnActive: {
    backgroundColor: COLORS.paper,
  },
  loadBtnText: {
    fontFamily: FONTS.mono,
    fontSize: 10,
    fontWeight: '700',
    letterSpacing: 1.2,
    color: COLORS.paperText,
  },
  loadBtnTextActive: {
    color: COLORS.inkText,
  },
  activityRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: 12,
    paddingHorizontal: 14,
    backgroundColor: COLORS.carbon,
    borderWidth: 1,
    borderColor: COLORS.carbonBorder,
  },
  activityLeft: {
    flex: 1,
    paddingRight: 8,
  },
  activityName: {
    fontFamily: FONTS.mono,
    fontSize: 12,
    fontWeight: '700',
    color: COLORS.paperText,
  },
  activityMeta: {
    fontFamily: FONTS.mono,
    fontSize: 10,
    color: COLORS.ash,
    marginTop: 3,
  },
  activityDate: {
    fontFamily: FONTS.mono,
    fontSize: 10,
    color: COLORS.ash,
  },
});
