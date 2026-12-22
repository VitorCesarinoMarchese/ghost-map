import React, { useCallback, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import { Activity, Cpu, Map, SlidersHorizontal } from 'lucide-react-native';
import { GhostMapProvider } from './src/context/GhostMapContext';
import { DeviceScreen } from './src/screens/DeviceScreen';
import { MapScreen } from './src/screens/MapScreen';
import { SettingsScreen } from './src/screens/SettingsScreen';
import { StravaScreen } from './src/screens/StravaScreen';
import { COLORS, FONTS } from './src/theme/tokens';

type TabKey = 'map' | 'strava' | 'device' | 'settings';

const TABS: Array<{ key: TabKey; label: string; Icon: typeof Map }> = [
  { key: 'map', label: 'MAP', Icon: Map },
  { key: 'strava', label: 'STRAVA', Icon: Activity },
  { key: 'device', label: 'ESP32', Icon: Cpu },
  { key: 'settings', label: 'CONFIG', Icon: SlidersHorizontal },
];

function MainShell() {
  const [tab, setTab] = useState<TabKey>('map');

  const navigateToMap = useCallback(() => {
    setTab('map');
  }, []);

  return (
    <SafeAreaView style={styles.safe} edges={['top', 'bottom']}>
      <StatusBar style="light" />
      <View style={styles.body}>
        {/* Keep MapScreen mounted to preserve map tiles & search state; mount lighter tabs on demand */}
        <View style={[styles.tabPane, tab !== 'map' && styles.tabPaneHidden]}>
          <MapScreen isActive={tab === 'map'} />
        </View>
        {tab === 'strava' && <StravaScreen onNavigateToMap={navigateToMap} />}
        {tab === 'device' && <DeviceScreen />}
        {tab === 'settings' && <SettingsScreen />}
      </View>

      {/* Nothing OS monochrome bottom dock */}
      <View style={styles.tabBar}>
        {TABS.map(({ key, label, Icon }) => {
          const active = tab === key;
          const color = active ? COLORS.paper : COLORS.ash;
          return (
            <Pressable key={key} style={styles.tabBtn} onPress={() => setTab(key)}>
              <View style={styles.iconWrap}>
                <Icon size={18} color={color} strokeWidth={active ? 2.4 : 1.7} />
                {active && <View style={styles.activeDot} />}
              </View>
              <Text style={[styles.tabLabel, { color }]}>{label}</Text>
            </Pressable>
          );
        })}
      </View>
    </SafeAreaView>
  );
}

export default function App() {
  return (
    <SafeAreaProvider>
      <GhostMapProvider>
        <MainShell />
      </GhostMapProvider>
    </SafeAreaProvider>
  );
}

const styles = StyleSheet.create({
  safe: {
    flex: 1,
    backgroundColor: COLORS.ink,
  },
  body: {
    flex: 1,
  },
  tabPane: {
    flex: 1,
  },
  tabPaneHidden: {
    display: 'none',
  },
  tabBar: {
    flexDirection: 'row',
    backgroundColor: COLORS.carbon,
    borderTopWidth: 1.5,
    borderTopColor: COLORS.carbonBorder,
    paddingTop: 10,
    paddingBottom: 10,
  },
  tabBtn: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
  },
  iconWrap: {
    position: 'relative',
    alignItems: 'center',
    justifyContent: 'center',
  },
  activeDot: {
    position: 'absolute',
    top: -3,
    right: -7,
    width: 5,
    height: 5,
    borderRadius: 2.5,
    backgroundColor: COLORS.nothingRed,
  },
  tabLabel: {
    fontFamily: FONTS.mono,
    fontSize: 9,
    fontWeight: '700',
    letterSpacing: 1.4,
  },
});
