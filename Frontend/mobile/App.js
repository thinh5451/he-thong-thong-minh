import React, { useEffect, useState } from 'react';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import { StatusBar } from 'expo-status-bar';
import { ActivityIndicator, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { MobileGardenProvider, useMobileGarden } from './src/context/MobileGardenContext';
import { HeaderBar } from './src/components/HeaderBar';
import { BottomTabBar } from './src/components/BottomTabBar';
import { MonitorScreen } from './src/screens/MonitorScreen';
import { CameraAiScreen } from './src/screens/CameraAiScreen';
import { ControlScreen } from './src/screens/ControlScreen';
import { AlertsScreen } from './src/screens/AlertsScreen';

function MobileShell() {
  const [activeTab, setActiveTab] = useState('monitor');
  const [showSplash, setShowSplash] = useState(true);
  const { colors, themeMode, alerts, telemetry, thresholds } = useMobileGarden();
  const [pushBanner, setPushBanner] = useState(null);
  const lastOutSigRef = React.useRef('');

  useEffect(() => {
    const t = setTimeout(() => setShowSplash(false), 1500);
    return () => clearTimeout(t);
  }, []);

  const latestAlert = alerts?.[0];
  useEffect(() => {
    if (!latestAlert) return;
    setPushBanner(latestAlert);
    const timer = setTimeout(() => setPushBanner(null), 30000);
    return () => clearTimeout(timer);
  }, [latestAlert?.id]);

  useEffect(() => {
    if (!telemetry || !thresholds) return;
    const outOfRange = [];
    if (
      telemetry.temperature != null &&
      (telemetry.temperature < thresholds.temperature?.min ||
        telemetry.temperature > thresholds.temperature?.max)
    ) {
      outOfRange.push(`Nhiệt độ (${telemetry.temperature}°C)`);
    }
    if (
      telemetry.airHumidity != null &&
      (telemetry.airHumidity < thresholds.airHumidity?.min ||
        telemetry.airHumidity > thresholds.airHumidity?.max)
    ) {
      outOfRange.push(`Độ ẩm KK (${telemetry.airHumidity}%)`);
    }
    if (
      telemetry.soilMoisture != null &&
      (telemetry.soilMoisture < thresholds.soilMoisture?.min ||
        telemetry.soilMoisture > thresholds.soilMoisture?.max)
    ) {
      outOfRange.push(`Độ ẩm đất (${telemetry.soilMoisture}%)`);
    }
    if (
      telemetry.lightLux != null &&
      (telemetry.lightLux < thresholds.lightLux?.min ||
        telemetry.lightLux > thresholds.lightLux?.max)
    ) {
      outOfRange.push(`Ánh sáng (${telemetry.lightLux} lux)`);
    }
    if (outOfRange.length === 0) {
      lastOutSigRef.current = '';
      return;
    }
    const sig = outOfRange.map((s) => s.split(' ')[0]).join('|');
    if (lastOutSigRef.current === sig) return;
    lastOutSigRef.current = sig;

    setPushBanner({
      id: `mobile-telemetry-${Date.now()}`,
      title: 'Thông báo đẩy: Vườn cần kiểm tra ngay',
      message: `${outOfRange.join(', ')} vượt ngưỡng.`,
    });
    const timer = setTimeout(() => setPushBanner(null), 30000);
    return () => clearTimeout(timer);
  }, [
    telemetry?.temperature,
    telemetry?.airHumidity,
    telemetry?.soilMoisture,
    telemetry?.lightLux,
  ]);

  if (showSplash) {
    return (
      <SafeAreaView style={styles.splashContainer}>
        <StatusBar style="light" />
        <View style={styles.splashIconBox}>
          <Ionicons name="leaf" size={44} color="#10b981" />
        </View>
        <Text style={styles.splashTitle}>Hệ thống giám sát vườn</Text>
        <Text style={styles.splashSub}>Cải bẹ xanh · IoT &amp; AI</Text>
        <ActivityIndicator size="small" color="#3b82f6" style={{ marginTop: 24 }} />
        <View style={styles.splashBarTrack}>
          <View style={styles.splashBarFill} />
        </View>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: colors.bg }]}>
      <StatusBar style={themeMode === 'dark' ? 'light' : 'dark'} />
      <HeaderBar onOpenAlerts={() => setActiveTab('alerts')} />

      {pushBanner && (
        <TouchableOpacity
          activeOpacity={0.9}
          onPress={() => {
            setPushBanner(null);
            setActiveTab('alerts');
          }}
          style={[
            styles.pushBanner,
            { backgroundColor: colors.card, borderColor: '#f59e0b' },
          ]}
        >
          <View style={styles.pushHeader}>
            <Ionicons name="notifications" size={14} color="#f59e0b" />
            <Text style={[styles.pushTitle, { color: colors.text }]} numberOfLines={1}>
              {pushBanner.title || 'Thông báo cảnh báo'}
            </Text>
            <TouchableOpacity onPress={() => setPushBanner(null)}>
              <Ionicons name="close" size={16} color={colors.textMuted} />
            </TouchableOpacity>
          </View>
          {pushBanner.message ? (
            <Text style={[styles.pushMsg, { color: colors.textMuted }]} numberOfLines={2}>
              {pushBanner.message}
            </Text>
          ) : null}
          <Text style={[styles.pushMetrics, { color: colors.accent }]}>
            {telemetry?.temperature ?? '--'}°C · KK {telemetry?.airHumidity ?? '--'}% · Đất{' '}
            {telemetry?.soilMoisture ?? '--'}% · {telemetry?.lightLux ?? '--'} lux
          </Text>
        </TouchableOpacity>
      )}

      <View style={styles.content}>
        {activeTab === 'monitor' && <MonitorScreen />}
        {activeTab === 'camera' && <CameraAiScreen />}
        {activeTab === 'control' && <ControlScreen />}
        {activeTab === 'alerts' && <AlertsScreen />}
      </View>

      <BottomTabBar activeTab={activeTab} onChangeTab={setActiveTab} />
    </SafeAreaView>
  );
}

export default function App() {
  return (
    <SafeAreaProvider>
      <MobileGardenProvider>
        <MobileShell />
      </MobileGardenProvider>
    </SafeAreaProvider>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1 },
  content: { flex: 1 },
  pushBanner: {
    marginHorizontal: 12,
    marginTop: 8,
    padding: 10,
    borderRadius: 12,
    borderWidth: 1,
    gap: 4,
  },
  pushHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  pushTitle: {
    flex: 1,
    fontSize: 12,
    fontWeight: '700',
  },
  pushMsg: {
    fontSize: 11,
    lineHeight: 15,
  },
  pushMetrics: {
    fontSize: 10,
    fontWeight: '600',
  },
  splashContainer: {
    flex: 1,
    backgroundColor: '#0f172a',
    alignItems: 'center',
    justifyContent: 'center',
    padding: 24,
  },
  splashIconBox: {
    width: 88,
    height: 88,
    borderRadius: 24,
    backgroundColor: '#10b98122',
    borderWidth: 1,
    borderColor: '#10b98155',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 18,
  },
  splashTitle: {
    color: '#f8fafc',
    fontSize: 22,
    fontWeight: '800',
    textAlign: 'center',
  },
  splashSub: {
    color: '#34d399',
    fontSize: 13,
    fontWeight: '600',
    marginTop: 6,
  },
  splashBarTrack: {
    width: 180,
    height: 6,
    borderRadius: 999,
    backgroundColor: '#1e293b',
    overflow: 'hidden',
    marginTop: 14,
  },
  splashBarFill: {
    width: '75%',
    height: '100%',
    borderRadius: 999,
    backgroundColor: '#3b82f6',
  },
});
