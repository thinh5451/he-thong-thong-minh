import React from 'react';
import {
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { useMobileGarden } from '../context/MobileGardenContext';
import { StatusBadge } from '../components/StatusBadge';
import { formatTime } from '../utils/formatters';

export function AlertsScreen() {
  const {
    colors,
    alerts,
    acknowledgeAlert,
    dataMode,
    setDataMode,
    apiBaseUrl,
    setApiBaseUrl,
    cameraStreamUrl,
    setCameraStreamUrl,
    themeMode,
    setThemeMode,
  } = useMobileGarden();

  return (
    <ScrollView contentContainerStyle={styles.container}>
      {/* Alerts Feed */}
      <Text style={[styles.sectionHeading, { color: colors.text }]}>
        Cảnh báo &amp; Thông báo thời gian thực
      </Text>

      {alerts.map((alt) => {
        const badgeColor =
          alt.level === 'critical'
            ? '#f43f5e'
            : alt.level === 'warning'
            ? '#f59e0b'
            : '#38bdf8';

        return (
          <View
            key={alt.id}
            style={[
              styles.card,
              { backgroundColor: colors.card, borderColor: colors.border },
            ]}
          >
            <View style={styles.rowBetween}>
              <StatusBadge label={alt.source} color={badgeColor} />
              <Text style={[styles.time, { color: colors.textMuted }]}>
                {formatTime(alt.timestamp)}
              </Text>
            </View>
            <Text style={[styles.msg, { color: colors.text }]}>{alt.message}</Text>

            {!alt.acknowledged && (
              <TouchableOpacity
                onPress={() => acknowledgeAlert(alt.id)}
                style={[styles.ackBtn, { borderColor: colors.accent }]}
              >
                <Text style={{ fontSize: 11, fontWeight: '700', color: colors.accent }}>
                  Đánh dấu đã xem
                </Text>
              </TouchableOpacity>
            )}
          </View>
        );
      })}

      {/* Mobile Settings (Moon/Light + API Config) */}
      <Text style={[styles.sectionHeading, { color: colors.text, marginTop: 8 }]}>
        Cấu hình Mobile &amp; Kết nối
      </Text>

      <View
        style={[
          styles.card,
          { backgroundColor: colors.card, borderColor: colors.border },
        ]}
      >
        <Text style={[styles.label, { color: colors.text }]}>Chế độ giao diện</Text>
        <View style={styles.rowGap}>
          <TouchableOpacity
            onPress={() => setThemeMode('dark')}
            style={[
              styles.choiceBtn,
              {
                borderColor: themeMode === 'dark' ? colors.aiAccent : colors.border,
                backgroundColor: colors.cardAlt,
              },
            ]}
          >
            <Text style={{ fontSize: 12, fontWeight: '700', color: colors.text }}>
              Moon (Tối)
            </Text>
          </TouchableOpacity>
          <TouchableOpacity
            onPress={() => setThemeMode('light')}
            style={[
              styles.choiceBtn,
              {
                borderColor: themeMode === 'light' ? colors.warning : colors.border,
                backgroundColor: colors.cardAlt,
              },
            ]}
          >
            <Text style={{ fontSize: 12, fontWeight: '700', color: colors.text }}>
              Light (Sáng)
            </Text>
          </TouchableOpacity>
        </View>
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { padding: 14, paddingBottom: 28, gap: 10 },
  sectionHeading: { fontSize: 15, fontWeight: '700' },
  card: { borderRadius: 16, borderWidth: 1, padding: 14, gap: 8 },
  rowBetween: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  rowGap: { flexDirection: 'row', gap: 8 },
  time: { fontSize: 11 },
  msg: { fontSize: 12, lineHeight: 18 },
  ackBtn: {
    alignSelf: 'flex-start',
    borderWidth: 1,
    borderRadius: 8,
    paddingHorizontal: 10,
    paddingVertical: 5,
  },
  label: { fontSize: 12, fontWeight: '600' },
  choiceBtn: {
    flex: 1,
    alignItems: 'center',
    borderWidth: 1.5,
    borderRadius: 10,
    paddingVertical: 9,
  },
  input: {
    borderWidth: 1,
    borderRadius: 10,
    paddingHorizontal: 10,
    paddingVertical: 8,
    fontSize: 12,
  },
});
