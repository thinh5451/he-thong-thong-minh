import React, { useState } from 'react';
import { ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { GARDEN_INFO, HISTORY_CONFIG, SENSOR_CONFIG } from '../config/gardenDefaults';
import { useMobileGarden } from '../context/MobileGardenContext';
import { SensorCard } from '../components/SensorCard';
import { StatusBadge } from '../components/StatusBadge';
import { formatTime } from '../utils/formatters';

export function MonitorScreen() {
  const {
    colors,
    telemetry,
    monitoringHistory,
    recordHistoryNow,
    clearMonitoringHistory,
    fuzzyResult,
    devices,
    latestScan,
    dataMode,
    alerts,
    unreadAlertsCount,
    acknowledgeAlert,
  } = useMobileGarden();

  const [viewSection, setViewSection] = useState('live'); // 'live' | 'history'
  const [historySubTab, setHistorySubTab] = useState('sensors'); // 'sensors' | 'alerts'

  return (
    <ScrollView contentContainerStyle={styles.container}>
      {/* Crop status banner */}
      <View
        style={[
          styles.banner,
          { backgroundColor: colors.card, borderColor: colors.border },
        ]}
      >
        <View style={styles.bannerTop}>
          <Text style={[styles.sectionTitle, { color: colors.text }]}>
            {GARDEN_INFO.cropType}
          </Text>
          <StatusBadge
            label={dataMode === 'mock' ? 'Simulator Live' : 'API Live'}
            color={colors.info}
          />
        </View>
        <Text style={[styles.metaText, { color: colors.textMuted }]}>
          Cập nhật gần nhất: {formatTime(telemetry.timestamp)} · Diện tích {GARDEN_INFO.areaM2} m²
        </Text>
      </View>

      {/* Top Section Switcher inside Giám sát: Live vs Lịch sử */}
      <View
        style={[
          styles.mainToggleBar,
          { backgroundColor: colors.card, borderColor: colors.border },
        ]}
      >
        <TouchableOpacity
          onPress={() => setViewSection('live')}
          style={[
            styles.mainToggleBtn,
            viewSection === 'live' && { backgroundColor: colors.accent },
          ]}
        >
          <Ionicons
            name="pulse-outline"
            size={15}
            color={viewSection === 'live' ? '#ffffff' : colors.textMuted}
          />
          <Text
            style={{
              fontSize: 12,
              fontWeight: '700',
              color: viewSection === 'live' ? '#ffffff' : colors.textMuted,
            }}
          >
            Trực tiếp
          </Text>
        </TouchableOpacity>

        <TouchableOpacity
          onPress={() => setViewSection('history')}
          style={[
            styles.mainToggleBtn,
            viewSection === 'history' && { backgroundColor: colors.aiAccent },
          ]}
        >
          <Ionicons
            name="time-outline"
            size={15}
            color={viewSection === 'history' ? '#ffffff' : colors.textMuted}
          />
          <Text
            style={{
              fontSize: 12,
              fontWeight: '700',
              color: viewSection === 'history' ? '#ffffff' : colors.textMuted,
            }}
          >
            Lịch sử ({monitoringHistory.length}/{HISTORY_CONFIG.MAX_ENTRIES})
            {unreadAlertsCount > 0 ? ` · ${unreadAlertsCount} CB` : ''}
          </Text>
        </TouchableOpacity>
      </View>

      {viewSection === 'live' ? (
        <>
          {/* 4 Sensor cards (2x2 grid) */}
          <View style={styles.grid}>
            {SENSOR_CONFIG.map((sensor) => (
              <SensorCard
                key={sensor.key}
                sensor={sensor}
                value={telemetry[sensor.key]}
              />
            ))}
          </View>

          {/* AI Fuzzy Brain Summary */}
          <View
            style={[
              styles.card,
              { backgroundColor: colors.card, borderColor: colors.border },
            ]}
          >
            <View style={styles.cardHeader}>
              <Ionicons name="hardware-chip-outline" size={18} color={colors.aiAccent} />
              <Text style={[styles.cardTitle, { color: colors.text }]}>
                Bộ não AI Fuzzy đang vận hành
              </Text>
            </View>
            <Text style={[styles.bodyText, { color: colors.textMuted }]}>
              {fuzzyResult.summary}
            </Text>

            <View style={styles.deviceChips}>
              {devices.map((dev) => (
                <View
                  key={dev.id}
                  style={[
                    styles.chip,
                    { backgroundColor: colors.cardAlt, borderColor: colors.border },
                  ]}
                >
                  <Text style={[styles.chipName, { color: colors.text }]}>{dev.name}</Text>
                  <Text
                    style={{
                      fontSize: 11,
                      fontWeight: '700',
                      color: dev.isOn ? colors.accent : colors.textMuted,
                    }}
                  >
                    {dev.isOn ? `CHẠY (${dev.powerPercent}%)` : 'DỪNG'} · {dev.mode.toUpperCase()}
                  </Text>
                </View>
              ))}
            </View>
          </View>

          {/* Latest Pest Scan Quick Card */}
          {latestScan && (
            <View
              style={[
                styles.card,
                { backgroundColor: colors.card, borderColor: colors.border },
              ]}
            >
              <View style={styles.bannerTop}>
                <Text style={[styles.cardTitle, { color: colors.text }]}>
                  Sức khỏe lá Cải bẹ xanh (AI)
                </Text>
                <StatusBadge
                  label={`${latestScan.confidence}%`}
                  color={latestScan.pest.id === 'healthy' ? '#10b981' : '#f43f5e'}
                />
              </View>
              <Text style={[styles.pestName, { color: colors.text }]}>
                {latestScan.pest.name}
              </Text>
              <Text style={[styles.bodyText, { color: colors.textMuted }]}>
                {latestScan.pest.treatment}
              </Text>
            </View>
          )}
        </>
      ) : (
        /* History & Alerts View inside Giám sát */
        <View
          style={[
            styles.card,
            { backgroundColor: colors.card, borderColor: colors.border },
          ]}
        >
          <View style={styles.bannerTop}>
            <View style={styles.cardHeaderInline}>
              <Ionicons name="time-outline" size={18} color={colors.accent} />
              <Text style={[styles.cardTitle, { color: colors.text }]}>
                Lịch sử Giám sát (5 phút/lần)
              </Text>
            </View>
            <StatusBadge
              label={`${
                historySubTab === 'sensors' ? monitoringHistory.length : alerts.length
              }/${HISTORY_CONFIG.MAX_ENTRIES}`}
              color={colors.accent}
            />
          </View>

          <Text style={[styles.metaText, { color: colors.textMuted, marginBottom: 10 }]}>
            Tự động cập nhật mỗi 5 phút · Đạt {HISTORY_CONFIG.MAX_ENTRIES} lần tự động xóa lịch sử cũ.
          </Text>

          {/* Sub-tab switcher: Thông số đo vs Cảnh báo */}
          <View
            style={[
              styles.subTabBar,
              { backgroundColor: colors.cardAlt, borderColor: colors.border },
            ]}
          >
            <TouchableOpacity
              onPress={() => setHistorySubTab('sensors')}
              style={[
                styles.subTabBtn,
                historySubTab === 'sensors' && { backgroundColor: colors.accent },
              ]}
            >
              <Text
                style={{
                  fontSize: 11,
                  fontWeight: '700',
                  color: historySubTab === 'sensors' ? '#ffffff' : colors.textMuted,
                }}
              >
                Thông số đo ({monitoringHistory.length})
              </Text>
            </TouchableOpacity>
            <TouchableOpacity
              onPress={() => setHistorySubTab('alerts')}
              style={[
                styles.subTabBtn,
                historySubTab === 'alerts' && { backgroundColor: colors.danger },
              ]}
            >
              <Text
                style={{
                  fontSize: 11,
                  fontWeight: '700',
                  color: historySubTab === 'alerts' ? '#ffffff' : colors.textMuted,
                }}
              >
                Cảnh báo ({alerts.length})
              </Text>
            </TouchableOpacity>
          </View>

          {historySubTab === 'sensors' ? (
            <View style={{ gap: 8, marginTop: 10 }}>
              <View style={styles.actionRow}>
                <TouchableOpacity
                  onPress={recordHistoryNow}
                  style={[styles.smallBtn, { borderColor: colors.accent }]}
                >
                  <Text style={{ fontSize: 11, fontWeight: '700', color: colors.accent }}>
                    + Ghi mẫu ngay
                  </Text>
                </TouchableOpacity>
                <TouchableOpacity
                  onPress={clearMonitoringHistory}
                  style={[styles.smallBtn, { borderColor: colors.border }]}
                >
                  <Text style={{ fontSize: 11, fontWeight: '600', color: colors.textMuted }}>
                    Xóa lịch sử
                  </Text>
                </TouchableOpacity>
              </View>

              {monitoringHistory.length === 0 ? (
                <Text style={[styles.bodyText, { color: colors.textMuted }]}>
                  Lịch sử trống — sẽ tự động ghi sau tối đa 5 phút.
                </Text>
              ) : (
                [...monitoringHistory].reverse().map((item, idx) => (
                  <View
                    key={`${item.timestamp}-${idx}`}
                    style={[
                      styles.historyRow,
                      { backgroundColor: colors.cardAlt, borderColor: colors.border },
                    ]}
                  >
                    <Text style={[styles.historyTime, { color: colors.textMuted }]}>
                      #{monitoringHistory.length - idx} · {formatTime(item.timestamp)}
                    </Text>
                    <Text style={[styles.historyVals, { color: colors.text }]}>
                      {item.temperature}°C · {item.airHumidity}% KK · {item.soilMoisture}% Đất ·{' '}
                      {Math.round(item.lightLux)} lux
                    </Text>
                  </View>
                ))
              )}
            </View>
          ) : (
            <View style={{ gap: 8, marginTop: 10 }}>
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
                      styles.historyRow,
                      { backgroundColor: colors.cardAlt, borderColor: colors.border },
                    ]}
                  >
                    <View style={styles.bannerTop}>
                      <StatusBadge label={alt.source} color={badgeColor} />
                      <Text style={[styles.historyTime, { color: colors.textMuted }]}>
                        {formatTime(alt.timestamp)}
                      </Text>
                    </View>
                    <Text style={[styles.bodyText, { color: colors.text, marginTop: 4 }]}>
                      {alt.message}
                    </Text>
                    {!alt.acknowledged && (
                      <TouchableOpacity
                        onPress={() => acknowledgeAlert(alt.id)}
                        style={[styles.ackBtn, { borderColor: colors.accent }]}
                      >
                        <Text style={{ fontSize: 10, fontWeight: '700', color: colors.accent }}>
                          Đánh dấu đã xem
                        </Text>
                      </TouchableOpacity>
                    )}
                  </View>
                );
              })}
            </View>
          )}
        </View>
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: {
    padding: 14,
    paddingBottom: 28,
  },
  banner: {
    borderRadius: 16,
    borderWidth: 1,
    padding: 14,
    marginBottom: 10,
  },
  mainToggleBar: {
    flexDirection: 'row',
    borderRadius: 14,
    borderWidth: 1,
    padding: 4,
    gap: 6,
    marginBottom: 12,
  },
  mainToggleBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 9,
    borderRadius: 10,
  },
  bannerTop: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  sectionTitle: {
    fontSize: 15,
    fontWeight: '700',
    flex: 1,
  },
  metaText: {
    fontSize: 11,
    marginTop: 5,
  },
  grid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'space-between',
  },
  card: {
    borderRadius: 16,
    borderWidth: 1,
    padding: 14,
    marginTop: 4,
    marginBottom: 12,
  },
  cardHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginBottom: 8,
  },
  cardHeaderInline: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  cardTitle: {
    fontSize: 14,
    fontWeight: '700',
  },
  subTabBar: {
    flexDirection: 'row',
    borderRadius: 10,
    borderWidth: 1,
    padding: 3,
    gap: 4,
  },
  subTabBtn: {
    flex: 1,
    alignItems: 'center',
    paddingVertical: 7,
    borderRadius: 8,
  },
  actionRow: {
    flexDirection: 'row',
    gap: 8,
  },
  smallBtn: {
    borderWidth: 1,
    borderRadius: 8,
    paddingHorizontal: 10,
    paddingVertical: 5,
  },
  historyRow: {
    borderRadius: 10,
    borderWidth: 1,
    padding: 10,
  },
  historyTime: {
    fontSize: 10,
    fontWeight: '600',
  },
  historyVals: {
    fontSize: 12,
    fontWeight: '600',
    marginTop: 2,
  },
  ackBtn: {
    alignSelf: 'flex-start',
    borderWidth: 1,
    borderRadius: 7,
    paddingHorizontal: 8,
    paddingVertical: 4,
    marginTop: 6,
  },
  bodyText: {
    fontSize: 12,
    lineHeight: 18,
  },
  pestName: {
    fontSize: 14,
    fontWeight: '700',
    marginTop: 8,
    marginBottom: 4,
  },
  deviceChips: {
    marginTop: 10,
    gap: 6,
  },
  chip: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 10,
    paddingVertical: 8,
    borderRadius: 10,
    borderWidth: 1,
  },
  chipName: {
    fontSize: 12,
    fontWeight: '600',
  },
});
